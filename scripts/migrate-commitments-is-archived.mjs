#!/usr/bin/env node
import { execSync } from 'node:child_process'
import { planCommitmentArchiveMigration } from '../src/lib/commitments.js'

function parseArgs(argv) {
  const args = { dryRun: true, emulator: null, project: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--apply') args.dryRun = false
    else if (arg === '--dry-run') args.dryRun = true
    else if (arg === '--project') args.project = argv[++i]
    else if (arg === '--emulator') {
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        args.emulator = next
        i++
      } else {
        args.emulator = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
      }
    }
  }
  if (!args.emulator && process.env.FIRESTORE_EMULATOR_HOST) {
    args.emulator = process.env.FIRESTORE_EMULATOR_HOST
  }
  return args
}

function getAccessToken(isEmulator) {
  if (isEmulator) return 'owner'
  if (process.env.ACCESS_TOKEN) return process.env.ACCESS_TOKEN.trim()
  try {
    return execSync('gcloud auth print-access-token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch {
    throw new Error('Missing ACCESS_TOKEN env var and gcloud auth print-access-token failed.')
  }
}

async function listAllDocuments(baseUrl, collectionPath, headers) {
  const docs = []
  let pageToken = ''
  do {
    const url = new URL(`${baseUrl}/${collectionPath}`)
    url.searchParams.set('pageSize', '200')
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(`GET ${collectionPath} failed (${res.status}): ${await res.text()}`)
    const body = await res.json()
    if (Array.isArray(body.documents)) docs.push(...body.documents)
    pageToken = body.nextPageToken || ''
  } while (pageToken)
  return docs
}

function decodeCommitmentFields(fields = {}) {
  const deletedAt = fields.deletedAt && !('nullValue' in fields.deletedAt) ? fields.deletedAt.timestampValue || true : null
  const isArchived = fields.isArchived && 'booleanValue' in fields.isArchived ? fields.isArchived.booleanValue : undefined
  return { deletedAt, isArchived }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.project) {
    console.error('Usage: node scripts/migrate-commitments-is-archived.mjs --project <projectId> [--dry-run|--apply] [--emulator [host:port]]')
    process.exit(1)
  }

  const token = getAccessToken(Boolean(args.emulator))
  const origin = args.emulator ? `http://${args.emulator}` : 'https://firestore.googleapis.com'
  const baseUrl = `${origin}/v1/projects/${args.project}/databases/(default)/documents`
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const stats = {
    mode: args.dryRun ? 'dry-run' : 'apply',
    target: args.emulator ? `emulator:${args.emulator}` : `live:${args.project}`,
    scanned: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
  }

  const projects = await listAllDocuments(baseUrl, 'projects', headers)
  for (const projectDoc of projects) {
    const projectId = projectDoc.name.split('/').pop()
    const commitments = await listAllDocuments(baseUrl, `projects/${projectId}/commitments`, headers)
    for (const doc of commitments) {
      stats.scanned++
      try {
        const plan = planCommitmentArchiveMigration(decodeCommitmentFields(doc.fields))
        if (plan.action === 'skip') {
          stats.skipped++
          continue
        }
        if (!args.dryRun) {
          const patchUrl = `${origin}/v1/${doc.name}?updateMask.fieldPaths=isArchived`
          const res = await fetch(patchUrl, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ fields: { isArchived: { booleanValue: plan.isArchived } } }),
          })
          if (!res.ok) throw new Error(`PATCH ${doc.name} failed (${res.status}): ${await res.text()}`)
        }
        stats.updated++
      } catch (err) {
        stats.failed++
        console.error(`Failed migrating ${doc.name}:`, err.message)
      }
    }
  }

  console.log(JSON.stringify(stats, null, 2))
  if (stats.failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error('Migration aborted:', err.message)
  process.exit(1)
})
