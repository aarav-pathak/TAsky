// src/components/SetupScreen.jsx
// ─────────────────────────────────────────────────────────────────
// Shown when Firebase environment variables are not configured.
// Guides the developer through the setup steps.
// ─────────────────────────────────────────────────────────────────

export default function SetupScreen() {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center">
      <h1 className="text-4xl font-bold bg-red-500 text-white p-4">
        YOU ARE VIEWING A CACHED OR OLD DEPLOYMENT!
      </h1>
      <p className="mt-4 text-xl">
        The setup screen was completely deleted from the codebase.
        If you are seeing this, Vercel is currently showing an old deployment preview URL.
      </p>
      <p className="mt-4 font-bold">
        Please go to your Vercel Dashboard, click on your most recent "green" deployment, and use THAT new URL.
      </p>
    </div>
  )
}
