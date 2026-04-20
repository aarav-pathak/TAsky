// src/components/SetupScreen.jsx
// ─────────────────────────────────────────────────────────────────
// Shown when Firebase environment variables are not configured.
// Guides the developer through the setup steps.
// ─────────────────────────────────────────────────────────────────

function Step({ number, children }) {
  return (
    <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.875rem', alignItems: 'flex-start' }}>
      <div style={{
        width: 22, height: 22, borderRadius: '50%',
        background: '#09090b', color: '#fff',
        fontSize: '0.6875rem', fontWeight: 700,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0, marginTop: 2,
      }}>{number}</div>
      <p style={{ fontSize: '0.8125rem', color: '#3f3f46', margin: 0, lineHeight: 1.65 }}>
        {children}
      </p>
    </div>
  )
}

export default function SetupScreen() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#fafafa',
      fontFamily: "'Inter', system-ui, sans-serif",
      padding: '1.5rem',
    }}>
      <div style={{
        background: '#fff',
        border: '1px solid #e4e4e7',
        borderRadius: '1rem',
        padding: '2.5rem 2rem',
        maxWidth: 460,
        width: '100%',
        animation: 'fadeIn 0.3s ease forwards',
      }}>

        {/* Warning icon */}
        <div style={{
          width: 42, height: 42,
          background: '#fefce8',
          border: '1px solid #fde68a',
          borderRadius: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginBottom: '1.375rem',
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="#ca8a04" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </div>

        <h1 style={{
          fontSize: '1.125rem', fontWeight: 700,
          color: '#09090b', margin: '0 0 0.5rem',
          letterSpacing: '-0.02em',
        }}>
          Firebase Setup Required
        </h1>
        <p style={{
          fontSize: '0.875rem', color: '#71717a',
          margin: '0 0 1.75rem', lineHeight: 1.6,
        }}>
          Connect your Firebase project to start using TaskFlow.
        </p>

        <Step number="1">
          Go to{' '}
          <a href="https://console.firebase.google.com" target="_blank" rel="noreferrer"
            style={{ color: '#09090b', fontWeight: 600, textDecoration: 'underline' }}>
            console.firebase.google.com
          </a>
          {' '}and create or open your project.
        </Step>

        <Step number="2">
          Enable <strong>Authentication</strong> → Sign-in methods:{' '}
          turn on <strong>Email/Password</strong> and <strong>Google</strong>.
        </Step>

        <Step number="3">
          Open <strong>Project Settings → Your apps → Web app</strong>,
          then copy the Firebase config object.
        </Step>

        <Step number="4">
          In the project root, run:
        </Step>

        {/* Code block */}
        <pre style={{
          background: '#f4f4f5',
          border: '1px solid #e4e4e7',
          borderRadius: '0.5rem',
          padding: '0.875rem 1rem',
          fontSize: '0.78125rem',
          color: '#09090b',
          overflowX: 'auto',
          margin: '0.25rem 0 1.5rem',
          lineHeight: 1.75,
          fontFamily: "'SF Mono', 'Fira Code', monospace",
        }}>
{`cp .env.example .env
# Open .env and paste your Firebase values`}
        </pre>

        <Step number="5">
          Restart the dev server with{' '}
          <code style={{ fontFamily: 'monospace', background: '#f4f4f5', padding: '1px 5px', borderRadius: 4 }}>
            npm run dev
          </code>
          {' '}and this screen will disappear.
        </Step>

        {/* Divider */}
        <div style={{ height: 1, background: '#e4e4e7', margin: '1.5rem 0 1.25rem' }} />

        <p style={{ fontSize: '0.75rem', color: '#a1a1aa', margin: 0, lineHeight: 1.6 }}>
          Never commit your <code style={{ fontFamily: 'monospace' }}>.env</code> file to version control.
          The <code style={{ fontFamily: 'monospace' }}>.gitignore</code> already excludes it.
        </p>
      </div>
    </div>
  )
}
