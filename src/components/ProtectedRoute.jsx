// src/components/ProtectedRoute.jsx
// ─────────────────────────────────────────────────────────────
// Redirects unauthenticated users to /auth.
// Shows a full-page loader while Firebase resolves the auth state.
// ─────────────────────────────────────────────────────────────
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import PageLoader from './PageLoader'

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) return <PageLoader />
  if (!user)   return <Navigate to="/auth" replace />

  return children
}
