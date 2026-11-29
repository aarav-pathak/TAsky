import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  queryEqual,
  query,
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

export function subscribeToAccessibleProjects(db, userId, onData) {
  let entry = projectSubscriptions.get(userId)
  if (!entry) {
    entry = {
      projects: null,
      listeners: new Set(),
      unsubLeader: null,
      unsubMember: null,
      teardownTimer: null,
      leaderProjects: new Map(),
      memberProjects: new Map(),
    }

    const emit = () => {
      const merged = new Map()
      entry.leaderProjects.forEach((p, id) => merged.set(id, p))
      entry.memberProjects.forEach((p, id) => merged.set(id, p))
      const list = [...merged.values()]
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      entry.projects = list
      entry.listeners.forEach((listener) => listener(list))
    }

    // 1. Projects where user is the project leader
    entry.unsubLeader = onSnapshot(
      query(collection(db, 'projects'), where('leaderId', '==', userId)),
      (snapshot) => {
        entry.leaderProjects.clear()
        snapshot.docs.forEach((doc) => {
          entry.leaderProjects.set(doc.id, normalizeProject({ id: doc.id, ...doc.data() }))
        })
        emit()
      },
      (err) => console.error('Leader projects sync error:', err)
    )

    // 2. Projects where user is an invited member
    entry.unsubMember = onSnapshot(
      query(collection(db, 'projects'), where('memberIds', 'array-contains', userId)),
      (snapshot) => {
        entry.memberProjects.clear()
        snapshot.docs.forEach((doc) => {
          entry.memberProjects.set(doc.id, normalizeProject({ id: doc.id, ...doc.data() }))
        })
        emit()
      },
      (err) => console.error('Member projects sync error:', err)
    )

    projectSubscriptions.set(userId, entry)
  }

  if (entry.teardownTimer) {
    clearTimeout(entry.teardownTimer)
    entry.teardownTimer = null
  }

  entry.listeners.add(onData)

  // Immediately notify if projects already available
  if (entry.projects) {
    onData(entry.projects)
  }

  return () => {
    entry.listeners.delete(onData)
    if (entry.listeners.size === 0) {
      entry.teardownTimer = setTimeout(() => {
        if (entry.listeners.size === 0) {
          entry.unsubLeader?.()
          entry.unsubMember?.()
          projectSubscriptions.delete(userId)
        }
      }, 8000)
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

export function useAccessibleProjects(db, user) {
  const userId = user?.uid
  const cachedProjects = userId ? projectSubscriptions.get(userId)?.projects || [] : []
  const [projectState, setProjectState] = useState({ userId, projects: cachedProjects })

  useEffect(() => {
    if (!userId) return

    const unsubscribe = subscribeToAccessibleProjects(db, userId, (projects) => setProjectState({
      userId,
      projects,
    }))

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
    if (results.size === 0) return
    const documents = new Map()
    results.forEach((docs) => docs?.forEach((document) => documents.set(document.id, document)))
    onData([...documents.values()])
  }
  const unsubscribes = queries.map((source, index) => {
    let entry = querySubscriptions.find((candidate) => queryEqual(candidate.source, source))
    if (!entry) {
      entry = { source, docs: null, listeners: new Set(), unsubscribe: null, retryTimer: null, teardownTimer: null, attempts: 0, stopped: false }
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
    if (entry.teardownTimer) {
      clearTimeout(entry.teardownTimer)
      entry.teardownTimer = null
    }
    const listener = (docs, error) => {
      if (error) {
        onError(error)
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
      if (entry.listeners.size === 0) {
        entry.teardownTimer = setTimeout(() => {
          if (entry.listeners.size === 0) {
            entry.unsubscribe?.()
            entry.stopped = true
            clearTimeout(entry.retryTimer)
            const at = querySubscriptions.indexOf(entry)
            if (at !== -1) querySubscriptions.splice(at, 1)
          }
        }, 5000)
      }
    }
  })

  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}
