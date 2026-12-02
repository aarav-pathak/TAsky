import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import worker from './src/index.js'
import { createMemoryKv } from './src/googleOAuth.js'

async function loadDevVars(path) {
  try {
    const raw = await readFile(path, 'utf8')
    const vars = {}
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      let val = trimmed.slice(eq + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      vars[key] = val
    }
    return vars
  } catch {
    return {}
  }
}

const fileVars = await loadDevVars(new URL('./.dev.vars', import.meta.url))
const devKv = createMemoryKv()
const env = {
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || fileVars.FIREBASE_PROJECT_ID || 'taskmanager-1f579',
  GEMINI_MODEL: process.env.GEMINI_MODEL || fileVars.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || fileVars.GEMINI_API_KEY || '',
  GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID || fileVars.GOOGLE_OAUTH_CLIENT_ID || '',
  GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET || fileVars.GOOGLE_OAUTH_CLIENT_SECRET || '',
  GOOGLE_OAUTH_REDIRECT_URI: process.env.GOOGLE_OAUTH_REDIRECT_URI || fileVars.GOOGLE_OAUTH_REDIRECT_URI || '',
  OAUTH_TOKEN_ENCRYPTION_KEY: process.env.OAUTH_TOKEN_ENCRYPTION_KEY || fileVars.OAUTH_TOKEN_ENCRYPTION_KEY || '',
  GOOGLE_OAUTH_KV: devKv,
  ALLOW_DEV_ORIGINS: process.env.ALLOW_DEV_ORIGINS || fileVars.ALLOW_DEV_ORIGINS || 'true',
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || fileVars.ALLOWED_ORIGINS || '',
  ALLOW_FIREBASE_EMULATOR: process.env.ALLOW_FIREBASE_EMULATOR || fileVars.ALLOW_FIREBASE_EMULATOR || 'false',
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST || fileVars.FIRESTORE_EMULATOR_HOST || '',
  ENVIRONMENT: process.env.ENVIRONMENT || fileVars.ENVIRONMENT || 'development',
}

const REQUIRED_DEV_VARS = [
  'GEMINI_API_KEY',
  'GOOGLE_OAUTH_CLIENT_ID',
  'GOOGLE_OAUTH_CLIENT_SECRET',
  'OAUTH_TOKEN_ENCRYPTION_KEY',
]
const missingDevVars = REQUIRED_DEV_VARS.filter((key) => !env[key])
if (missingDevVars.length > 0) {
  console.warn(
    `[evolvm-worker] Missing local config in worker/.dev.vars: ${missingDevVars.join(', ')}. ` +
    'Affected endpoints will return SERVER_CONFIG_ERROR until configured.'
  )
}

const port = Number(process.env.PORT || 8787)
const host = process.env.HOST || '127.0.0.1'

const server = createServer(async (req, res) => {
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined
    const requestUrl = `http://${req.headers.host || `${host}:${port}`}${req.url || '/'}`
    const headers = new Headers()
    for (const [key, val] of Object.entries(req.headers)) {
      if (Array.isArray(val)) val.forEach((v) => headers.append(key, v))
      else if (val !== undefined) headers.set(key, val)
    }

    const request = new Request(requestUrl, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    })

    const response = await worker.fetch(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()))
    const buf = Buffer.from(await response.arrayBuffer())
    res.end(buf)
  } catch {
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Dev server error.' } }))
  }
})

server.listen(port, host, () => {
  console.log(`Evolvm extraction worker dev server listening on http://${host}:${port}/api/extract-meeting-outcomes`)
})
