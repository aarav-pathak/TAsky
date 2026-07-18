// src/App.jsx
// ─────────────────────────────────────────────────────────────────
// Root router. Two primary routes: /auth and /dashboard.
// The dashboard is wrapped in <ProtectedRoute> so unauthenticated
// visitors are always redirected to /auth.
// ─────────────────────────────────────────────────────────────────
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider }        from './contexts/AuthContext'
import { ThemeProvider }       from './contexts/ThemeContext'
import ProtectedRoute          from './components/ProtectedRoute'
import SetupScreen             from './components/SetupScreen'
import AuthPage                from './pages/AuthPage'
import DashboardPage           from './pages/DashboardPage'
import CalendarPage            from './pages/CalendarPage'
import NotesPage               from './pages/NotesPage'
import TeamPage                from './pages/TeamPage'
import MeetingsPage            from './pages/MeetingsPage'
import JoinPage                from './pages/JoinPage'
import Layout                  from './components/Layout'
import { isFirebaseConfigured } from './lib/firebase'

export default function App() {
  // Setup logic removed because env variables were verified

  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
          {/* Public */}
          <Route path="/auth"      element={<AuthPage />} />

          {/* Protected */}
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/meetings" element={<MeetingsPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
    </ThemeProvider>
  )
}
