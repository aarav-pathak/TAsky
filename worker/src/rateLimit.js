export function createSlidingWindowRateLimiter({
  userLimit = 12,
  ipLimit = 30,
  windowMs = 60_000,
  now = Date.now,
} = {}) {
  const buckets = new Map()

  function checkBucket(key, limit) {
    const current = now()
    const cutoff = current - windowMs
    const existing = buckets.get(key) || []
    const active = existing.filter((ts) => ts > cutoff)

    if (active.length >= limit) {
      const oldest = active[0]
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - current) / 1000))
      buckets.set(key, active)
      return { allowed: false, retryAfterSeconds }
    }

    active.push(current)
    buckets.set(key, active)
    return { allowed: true, retryAfterSeconds: 0 }
  }

  function pruneIfLarge() {
    if (buckets.size <= 500) return
    const cutoff = now() - windowMs
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff)
      if (fresh.length === 0) buckets.delete(key)
      else buckets.set(key, fresh)
    }
  }

  return {
    check({ uid, ip }) {
      pruneIfLarge()
      if (uid) {
        const userResult = checkBucket(`u:${uid}`, userLimit)
        if (!userResult.allowed) return userResult
      }
      if (ip) {
        const ipResult = checkBucket(`ip:${ip}`, ipLimit)
        if (!ipResult.allowed) return ipResult
      }
      return { allowed: true, retryAfterSeconds: 0 }
    },
  }
}
