// src/components/ProtectedRoute.jsx
// ─────────────────────────────────────────────────────────────
// Redirects unauthenticated users to /auth.
// Ensures newly created users complete OnboardingWizard + launch film
// before entering the workspace.
// ─────────────────────────────────────────────────────────────
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import PageLoader from './PageLoader'
import DiamondBackground from './DiamondBackground'
import OnboardingWizard from './OnboardingWizard'

export default function ProtectedRoute({ children }) {
  const { user, profile, loading } = useAuth()
  const [, setDoneTick] = useState(0)

  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/auth" replace />

  const flagKey = `taskflow_needs_onboarding_${user.uid}`
  const needsOnboarding =
    typeof window !== 'undefined' &&
    localStorage.getItem(flagKey) === '1' &&
    !profile?.onboardedAt

  if (needsOnboarding) {
    return (
      <div className="min-h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] relative overflow-x-hidden bg-[#F1F5F2] dark:bg-[#102B24] text-[#141917] dark:text-[#F1F5F2] flex items-center justify-center p-4 sm:p-6">
        <DiamondBackground />
        <div className="relative z-10 w-full flex justify-center">
          <OnboardingWizard
            user={user}
            initialName={user.displayName || user.email?.split('@')[0] || ''}
            onComplete={() => {
              localStorage.removeItem(flagKey)
              setDoneTick((t) => t + 1)
            }}
          />
        </div>
      </div>
    )
  }

  return children
}
