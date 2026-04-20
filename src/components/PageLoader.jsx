// src/components/PageLoader.jsx
// ────────────────────────────────────────────────
// Full-page spinner shown while auth state is resolving.
// ────────────────────────────────────────────────
export default function PageLoader() {
  return (
    <div className="page-loader">
      <div className="page-loader-inner">
        <div className="page-loader-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        </div>
        <div className="page-loader-spinner" />
        <p className="page-loader-text">Loading…</p>
      </div>
    </div>
  )
}
