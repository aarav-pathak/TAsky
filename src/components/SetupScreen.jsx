// src/components/SetupScreen.jsx
// ─────────────────────────────────────────────────────────────────
// Shown when Firebase environment variables are not configured.
// Guides the developer through the setup steps.
// ─────────────────────────────────────────────────────────────────

function Step({ number, children }) {
  return (
    <div className="flex items-start gap-3 mb-3.5">
      <div className="w-[22px] h-[22px] rounded-full bg-steel-900 dark:bg-steel-100 text-white dark:text-steel-900 text-[11px] font-bold flex items-center justify-center shrink-0 mt-[2px]">
        {number}
      </div>
      <p className="text-[13px] text-steel-700 dark:text-steel-300 m-0 leading-relaxed">
        {children}
      </p>
    </div>
  )
}

export default function SetupScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-steel-50 dark:bg-steel-900 p-6 font-sans transition-colors">
      <div className="bg-white dark:bg-steel-800 border border-steel-200 dark:border-steel-700 rounded-2xl p-8 md:p-10 w-full max-w-[460px] animate-in fade-in zoom-in duration-300 shadow-xl transition-colors">

        {/* Warning icon */}
        <div className="w-[42px] h-[42px] bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl flex items-center justify-center mb-5.5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            className="text-amber-500 dark:text-amber-400">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </div>

        <h1 className="text-lg font-bold text-steel-900 dark:text-white mb-2 tracking-tight transition-colors">
          Firebase Setup Required
        </h1>
        <p className="text-sm text-steel-500 dark:text-steel-400 mb-7 leading-relaxed transition-colors">
          Connect your Firebase project to start using TaskFlow.
        </p>

        <Step number="1">
          Go to{' '}
          <a href="https://console.firebase.google.com" target="_blank" rel="noreferrer"
            className="text-steel-900 dark:text-white font-semibold underline underline-offset-2">
            console.firebase.google.com
          </a>
          {' '}and create or open your project.
        </Step>

        <Step number="2">
          Enable <strong className="text-steel-900 dark:text-white">Authentication</strong> → Sign-in methods:{' '}
          turn on <strong className="text-steel-900 dark:text-white">Email/Password</strong> and <strong className="text-steel-900 dark:text-white">Google</strong>.
        </Step>

        <Step number="3">
          Open <strong className="text-steel-900 dark:text-white">Project Settings → Your apps → Web app</strong>,
          then copy the Firebase config object.
        </Step>

        <Step number="4">
          In the project root, run:
        </Step>

        {/* Code block */}
        <pre className="bg-steel-50 dark:bg-steel-900 border border-steel-200 dark:border-steel-700 rounded-lg py-3.5 px-4 text-[12.5px] text-steel-800 dark:text-steel-200 overflow-x-auto my-6 font-mono leading-relaxed transition-colors">
{`cp .env.example .env
# Open .env and paste your Firebase values`}
        </pre>

        <Step number="5">
          Restart the dev server with{' '}
          <code className="font-mono bg-steel-100 dark:bg-steel-700 text-steel-900 dark:text-steel-100 px-1.5 py-0.5 rounded transition-colors">
            npm run dev
          </code>
          {' '}and this screen will disappear.
        </Step>

        {/* Divider */}
        <div className="h-px bg-steel-200 dark:bg-steel-700 my-6 transition-colors" />

        <p className="text-xs text-steel-400 dark:text-steel-500 m-0 leading-relaxed transition-colors">
          Never commit your <code className="font-mono">.env</code> file to version control.
          The <code className="font-mono">.gitignore</code> already excludes it.
        </p>
      </div>
    </div>
  )
}
