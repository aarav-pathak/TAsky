/* eslint-disable react-refresh/only-export-components */
const URL_SPLIT_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi
const TRAILING_PUNCT_RE = /[.,);:!?]+$/

function toHref(raw) {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

export function extractLinks(text) {
  if (!text) return []
  const matches = text.match(URL_SPLIT_RE) || []
  const seen = new Set()
  const links = []
  for (const raw of matches) {
    const clean = raw.replace(TRAILING_PUNCT_RE, '')
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      links.push({ label: clean, href: toHref(clean) })
    }
  }
  return links
}

export default function LinkedText({ text }) {
  if (!text) return null
  const parts = String(text).split(URL_SPLIT_RE)

  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const clean = part.replace(TRAILING_PUNCT_RE, '')
      const trailing = part.slice(clean.length)
      return (
        <span key={idx}>
          <a
            href={toHref(clean)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="underline decoration-[#5E3A5C]/60 dark:decoration-[#A1A19A]/60 text-[#5E3A5C] dark:text-[#A1A19A] hover:text-[#30242F] dark:hover:text-[#F3F3EE] font-medium break-all"
          >
            {clean}
          </a>
          {trailing}
        </span>
      )
    }
    return part
  })
}
