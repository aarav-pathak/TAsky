import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  or,
  queryEqual,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
  where,
} from 'firebase/firestore'
import { useCallback, useEffect, useState } from 'react'

const chunks = (items, size = 30) => {
  const result = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}
const membershipMigrations = new Map()
const completedMembershipMigrations = new Set()
const projectSubscriptions = new Map()
const querySubscriptions = []

export function useUserScopedList(userId) {
  const [state, setState] = useState({ userId: null, value: [] })
  const value = state.userId === userId ? state.value : []
  const setValue = useCallback((next) => setState((current) => ({
    userId,
    value: typeof next === 'function' ? next(current.userId === userId ? current.value : []) : next,
  })), [userId])
  return [value, setValue]
}

function normalizeProject(project) {
  const members = []
  const indexes = new Map()
  for (const member of project.members || []) {
    const key = member.email?.toLowerCase() || member.uid
    if (!key) continue
    const previousIndex = indexes.get(key)
    if (previousIndex === undefined) {
      indexes.set(key, members.length)
      members.push(member)
    } else if (members[previousIndex].uid?.startsWith('pending_') && !member.uid?.startsWith('pending_')) {
      members[previousIndex] = member
    }
  }
  return { ...project, members }
}

export function projectAccessQuery(db, userId) {
  return query(
    collection(db, 'projects'),
    or(where('leaderId', '==', userId), where('memberIds', 'array-contains', userId))
  )
}

function subscribeToAccessibleProjects(db, userId, onData) {
  let entry = projectSubscriptions.get(userId)
  if (!entry) {
    entry = { listeners: new Set(), unsubscribe: null, retryTimer: null, attempts: 0, stopped: false }
    const listen = () => {
      if (entry.stopped || !entry.listeners.size) return
      entry.retryTimer = null
      entry.unsubscribe = onSnapshot(
        projectAccessQuery(db, userId),
        (snapshot) => {
          entry.attempts = 0
          const projects = snapshot.docs.map((project) => normalizeProject({ id: project.id, ...project.data() }))
          entry.listeners.forEach((listener) => listener(projects))
        },
        (error) => {
          console.error('Project sync failed; retrying:', error)
          entry.unsubscribe = null
          const delay = Math.min(30_000, 1_000 * 2 ** Math.min(entry.attempts++, 5))
          entry.retryTimer = setTimeout(listen, delay)
        }
      )
    }
    entry.listen = listen
    projectSubscriptions.set(userId, entry)
  }
  entry.listeners.add(onData)
  if (!entry.unsubscribe && !entry.retryTimer) entry.listen()
  return () => {
    entry.listeners.delete(onData)
    if (entry.listeners.size === 0) {
      entry.stopped = true
      clearTimeout(entry.retryTimer)
      entry.unsubscribe?.()
      projectSubscriptions.delete(userId)
    }
  }
}

export const createJoinCode = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()

export async function saveProjectJoinCode(db, projectId, joinCode, previousCode = null) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'projects', projectId), { joinCode })
  const projectSnapshot = await getDoc(doc(db, 'projects', projectId))
  if (!projectSnapshot.exists()) throw new Error('Project not found')
  batch.set(doc(db, 'project_invites', joinCode), { projectId, workspaceId: projectSnapshot.data().leaderId, createdAt: serverTimestamp() })
  if (previousCode && previousCode !== joinCode) batch.delete(doc(db, 'project_invites', previousCode))
  await batch.commit()
}

function backfillProjectMemberIds(db, userId) {
  const migrationKey = `taskflow_member_ids_v2_${userId}`
  if (completedMembershipMigrations.has(userId)) return Promise.resolve()
  try {
    if (localStorage.getItem(migrationKey) === 'done') return Promise.resolve()
  } catch {
    // Migration still runs when browser storage is unavailable.
  }
  if (membershipMigrations.has(userId)) return membershipMigrations.get(userId)

  const migration = (async () => {
    const snapshot = await getDocs(query(collection(db, 'projects'), where('leaderId', '==', userId)))
    for (const project of snapshot.docs) {
      await runTransaction(db, async (transaction) => {
        const currentSnapshot = await transaction.get(project.ref)
        if (!currentSnapshot.exists()) return
        const data = currentSnapshot.data()
        const memberIds = [...new Set([
          data.leaderId,
          ...(data.members || []).map((member) => member.uid),
        ].filter((uid) => uid && !uid.startsWith('pending_')))]
        const currentIds = [...new Set(data.memberIds || [])].sort()
        if (JSON.stringify([...memberIds].sort()) !== JSON.stringify(currentIds)) transaction.update(project.ref, { memberIds })
      })
    }
    try {
      localStorage.setItem(migrationKey, 'done')
    } catch {
      // The project membership index is already backfilled in Firestore.
    }
    completedMembershipMigrations.add(userId)
  })()
  membershipMigrations.set(userId, migration)
  migration.then(
    () => membershipMigrations.delete(userId),
    () => membershipMigrations.delete(userId)
  )
  return migration
}

export function useAccessibleProjects(db, user) {
  const [projectState, setProjectState] = useState({ userId: null, projects: [] })
  const userId = user?.uid

  useEffect(() => {
    if (!userId) return

    const unsubscribe = subscribeToAccessibleProjects(db, userId, (projects) => setProjectState({
      userId,
      projects,
    }))
    backfillProjectMemberIds(db, userId)
      .catch((error) => {
        if (error.code !== 'permission-denied') console.warn('Project membership index migration skipped:', error)
      })

    return () => {
      unsubscribe()
    }
  }, [db, userId])

  return projectState.userId === userId ? projectState.projects : []
}

export function scopedQueries(db, collectionName, userId, projectIds, { ownerField = 'userId', kind = 'owned-project', workspaceIds = [] } = {}) {
  const source = collection(db, collectionName)
  const queries = []

  if (kind === 'owned-project') {
    queries.push(query(source, where(ownerField, '==', userId)))
    chunks(projectIds).forEach((ids) => {
      if (ids.length) queries.push(query(source, where('projectId', 'in', ids)))
    })
  } else if (kind === 'notes') {
    // Fetch all notes owned by this user (any visibility) — no composite index needed.
    // Team/project shared notes are fetched via workspace/project membership.
    queries.push(query(source, where(ownerField, '==', userId)))
    chunks(workspaceIds).forEach((ids) => {
      if (ids.length) queries.push(query(source, where('visibility', '==', 'team'), where('workspaceId', 'in', ids)))
    })
    chunks(projectIds).forEach((ids) => {
      if (ids.length) queries.push(query(source, where('visibility', '==', 'project'), where('projectId', 'in', ids)))
    })
  } else if (kind === 'meetings') {
    queries.push(query(source, where(ownerField, '==', userId)))
    chunks(projectIds).forEach((ids) => {
      if (ids.length) queries.push(query(source, where('projectId', 'in', ids), where('visibility', '==', 'project')))
    })
  } else if (kind === 'activity') {
    queries.push(query(source, where(ownerField, '==', userId)))
    chunks(projectIds).forEach((ids) => {
      if (ids.length) queries.push(query(source, where('visibility', '==', 'project'), where('projectId', 'in', ids)))
    })
  }

  return queries
}

export function subscribeToQueries(queries, onData, onError = (error) => console.error('Scoped Firestore sync failed:', error)) {
  const results = new Map()
  if (!queries.length) {
    onData([])
    return () => {}
  }

  const publish = () => {
    if (results.size !== queries.length) return
    const documents = new Map()
    results.forEach((docs) => docs.forEach((document) => documents.set(document.id, document)))
    onData([...documents.values()])
  }
  const unsubscribes = queries.map((source, index) => {
    let entry = querySubscriptions.find((candidate) => queryEqual(candidate.source, source))
    if (!entry) {
      entry = { source, docs: null, listeners: new Set(), unsubscribe: null, retryTimer: null, attempts: 0, stopped: false }
      querySubscriptions.push(entry)
      entry.listen = () => {
        if (entry.stopped || !entry.listeners.size) return
        entry.retryTimer = null
        entry.unsubscribe = onSnapshot(
          source,
          (snapshot) => {
            entry.attempts = 0
            entry.docs = snapshot.docs
            entry.listeners.forEach((listener) => listener(entry.docs))
          },
          (error) => {
            entry.unsubscribe = null
            const delay = Math.min(30_000, 1_000 * 2 ** Math.min(entry.attempts++, 5))
            entry.retryTimer = setTimeout(entry.listen, delay)
            entry.listeners.forEach((listener) => listener(null, error))
          }
        )
      }
    }
    const listener = (docs, error) => {
      if (error) {
        onError(error)
        // A failed scoped query should not block notes from the other scopes.
        results.set(index, [])
        publish()
        return
      }
      results.set(index, docs)
      publish()
    }
    entry.listeners.add(listener)
    if (!entry.unsubscribe && !entry.retryTimer) entry.listen()
    if (entry.docs) listener(entry.docs)

    return () => {
      entry.listeners.delete(listener)
      if (entry.listeners.size) return
      entry.unsubscribe?.()
      entry.stopped = true
      clearTimeout(entry.retryTimer)
      const at = querySubscriptions.indexOf(entry)
      if (at !== -1) querySubscriptions.splice(at, 1)
    }
  })

  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}
