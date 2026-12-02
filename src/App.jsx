import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ThemeProvider } from './contexts/ThemeContext'
import ProtectedRoute from './components/ProtectedRoute'
import PageLoader from './components/PageLoader'
import Layout from './components/Layout'
import { ErrorFallback } from './components/SetupErrorBoundary'

const AuthPage = lazy(() => import('./pages/AuthPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const NotesPage = lazy(() => import('./pages/NotesPage'))
const TeamPage = lazy(() => import('./pages/TeamPage'))
const MeetingsPage = lazy(() => import('./pages/MeetingsPage'))
const GoogleMeetImportPage = lazy(() => import('./pages/GoogleMeetImportPage'))
const CommitmentsPage = lazy(() => import('./pages/CommitmentsPage'))
const JoinPage = lazy(() => import('./pages/JoinPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/about" element={<AboutPage key="about" />} />
              <Route path="/privacy" element={<AboutPage key="privacy" initialTab="privacy" />} />
              <Route path="/error" element={<ErrorFallback />} />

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
                <Route path="/meetings/import" element={<GoogleMeetImportPage />} />
                <Route path="/commitments" element={<CommitmentsPage />} />
                <Route path="/join/:code" element={<JoinPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}
