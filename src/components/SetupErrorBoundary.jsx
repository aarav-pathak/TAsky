// src/components/SetupErrorBoundary.jsx
// ─────────────────────────────────────────────────────────────────
// Catches the Firebase "not configured" error and shows a clear
// setup screen instead of a blank page.
// ─────────────────────────────────────────────────────────────────
import { Component } from 'react'

export default class SetupErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error.message }
  }

  render() {
    if (!this.state.hasError) return this.props.children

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
          maxWidth: 440,
          width: '100%',
        }}>
          {/* Icon */}
          <div style={{
            width: 40, height: 40,
            background: '#fef9ee',
            border: '1px solid #fde68a',
            borderRadius: 10,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '1.25rem',
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
              stroke="#d97706" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>

          <h1 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#09090b', margin: '0 0 0.5rem', letterSpacing: '-0.02em' }}>
            Firebase Setup Required
          </h1>
          <p style={{ fontSize: '0.875rem', color: '#71717a', margin: '0 0 1.5rem', lineHeight: 1.6 }}>
            This app needs a Firebase project to work. Follow the steps below to connect it.
          </p>

          {/* Steps */}
          {[
            ['1', 'Go to ', 'https://console.firebase.google.com', 'firebase.google.com', ' and create / open your project.'],
            ['2', 'Enable ', null, null, 'Authentication → Sign-in methods: Email/Password and Google.'],
            ['3', 'Open ', null, null, 'Project Settings → Your apps → Web → Copy the config object.'],
            ['4', 'In this project, run: ', null, null, null],
          ].map(([n, pre, href, linkText, post]) => (
            <div key={n} style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.875rem' }}>
              <div style={{
                width: 22, height: 22, borderRadius: '50%',
                background: '#09090b', color: '#fff',
                fontSize: '0.6875rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, marginTop: 1,
              }}>{n}</div>
              <p style={{ fontSize: '0.8125rem', color: '#3f3f46', margin: 0, lineHeight: 1.6 }}>
                {pre}
                {href && <a href={href} target="_blank" rel="noreferrer"
                  style={{ color: '#09090b', fontWeight: 600 }}>{linkText}</a>}
                {post}
              </p>
            </div>
          ))}

          {/* Code block */}
          <pre style={{
            background: '#f4f4f5',
            border: '1px solid #e4e4e7',
            borderRadius: '0.5rem',
            padding: '0.875rem 1rem',
            fontSize: '0.78125rem',
            color: '#09090b',
            overflowX: 'auto',
            margin: '0 0 1.25rem',
            lineHeight: 1.7,
          }}>{`cp .env.example .env
# then edit .env with your Firebase values`}</pre>

          <p style={{ fontSize: '0.75rem', color: '#a1a1aa', margin: 0 }}>
            After saving <code style={{ fontFamily: 'monospace' }}>.env</code>, restart the dev server with{' '}
            <code style={{ fontFamily: 'monospace' }}>npm run dev</code>.
          </p>
        </div>
      </div>
    )
  }
}
