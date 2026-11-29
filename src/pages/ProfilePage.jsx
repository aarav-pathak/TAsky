import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { updateProfile, sendPasswordResetEmail, signOut, deleteUser } from 'firebase/auth'
import { collection, query, onSnapshot, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { AVATARS, getAvatarById, UserAvatar, NotchCard } from '../design'
import { Button } from '../components/ui/button'
import ConfirmModal from '../components/ui/ConfirmModal'
import { cn } from '../lib/utils'
import { ArrowLeft, Sun, Moon, LogOut, KeyRound, Check, ChevronRight, Trash2 } from 'lucide-react'

export default function ProfilePage() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [displayName, setDisplayName] = useState(user?.displayName || '')
  const [selectedAvatar, setSelectedAvatar] = useState(() => {
    const fromUser = getAvatarById(user?.photoURL)?.id
    if (fromUser) return fromUser
    const fromStorage = user?.uid ? localStorage.getItem(`taskflow_avatar_${user.uid}`) : null
    return getAvatarById(fromStorage)?.id || 'orbit'
  })

  const [projectCount, setProjectCount] = useState(0)
  const [taskCount, setTaskCount] = useState(0)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [statusMessage, setStatusMessage] = useState(null)

  useEffect(() => {
    if (!user) return
    const userEmail = user.email?.toLowerCase()

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      let count = 0
      snapshot.forEach((d) => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(
          (m) => m.uid === user.uid || (userEmail && m.email?.toLowerCase() === userEmail)
        )
        if (isLeader || isMember) count++
      })
      setProjectCount(count)
    })

    const unsubTasks = onSnapshot(query(collection(db, 'tasks')), (snapshot) => {
      let count = 0
      snapshot.forEach((d) => {
        if (d.data().userId === user.uid) count++
      })
      setTaskCount(count)
    })

    return () => {
      unsubProjects()
      unsubTasks()
    }
  }, [user])

  const handleSelectAvatar = async (avatarId) => {
    if (!user) return
    setSelectedAvatar(avatarId)
    const value = `avatar:${avatarId}`
    localStorage.setItem(`taskflow_avatar_${user.uid}`, value)
    try {
      await Promise.all([
        updateProfile(user, { photoURL: value }),
        setDoc(
          doc(db, 'users', user.uid),
          {
            uid: user.uid,
            email: user.email || '',
            displayName: displayName.trim() || user.displayName || user.email?.split('@')[0] || '',
            photoURL: value,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ),
      ])
      setStatusMessage({ type: 'success', text: 'Avatar updated and synced.' })
    } catch (err) {
      console.error(err)
      setStatusMessage({ type: 'error', text: 'Could not save avatar.' })
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    setStatusMessage(null)
    const cleanName = displayName.trim() || null
    try {
      await Promise.all([
        updateProfile(user, { displayName: cleanName }),
        setDoc(
          doc(db, 'users', user.uid),
          {
            uid: user.uid,
            email: user.email || '',
            displayName: cleanName || '',
            photoURL: `avatar:${selectedAvatar}`,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ),
      ])
      setStatusMessage({ type: 'success', text: 'Profile saved.' })
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Could not update profile.' })
    } finally {
      setSaving(false)
    }
  }

  const handlePasswordReset = async () => {
    if (!user?.email) return
    setStatusMessage(null)
    try {
      await sendPasswordResetEmail(auth, user.email)
      setStatusMessage({ type: 'success', text: `Password reset email sent to ${user.email}.` })
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || 'Could not send reset email.' })
    }
  }

  const handleSignOut = async () => {
    await signOut(auth)
    navigate('/auth')
  }

  const handleDeleteAccount = async () => {
    const current = auth.currentUser || user
    if (!current || deleting) return
    setDeleting(true)
    setStatusMessage(null)
    try {
      await deleteDoc(doc(db, 'users', current.uid)).catch(() => {})
      localStorage.removeItem(`taskflow_avatar_${current.uid}`)
      localStorage.removeItem(`taskflow_notif_seen_${current.uid}`)
      localStorage.removeItem(`taskflow_notif_pinned_${current.uid}`)
      localStorage.removeItem(`taskflow_needs_onboarding_${current.uid}`)
      await deleteUser(current)
      navigate('/auth', { replace: true })
    } catch (err) {
      if (err?.code === 'auth/requires-recent-login') {
        setStatusMessage({
          type: 'error',
          text: 'For security, please sign out and sign back in before deleting your account.',
        })
      } else {
        setStatusMessage({
          type: 'error',
          text: err?.message || 'Could not delete account.',
        })
      }
    } finally {
      setDeleting(false)
    }
  }

  const currentAvatarObj = AVATARS.find((a) => a.id === selectedAvatar)

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-4 pb-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed] cursor-pointer"
          aria-label="Back to projects"
        >
          <ArrowLeft size={16} strokeWidth={1.5} />
        </button>
        <h1 className="text-[16px] font-medium text-[#171717] dark:text-[#ededed]">
          Profile & settings
        </h1>
        <div className="w-9" />
      </div>

      {/* Monochrome Profile Header Card */}
      <div className="cut-box rounded-[24px] p-6 flex flex-col items-center text-center gap-4">
        <div className="w-full flex items-center justify-around gap-4">
          <div className="flex flex-col items-center min-w-[72px]">
            <span className="text-[20px] font-medium font-mono-tabular text-[#171717] dark:text-[#ededed]">
              {projectCount}
            </span>
            <span className="text-[12px] text-[#737373] dark:text-[#85858b]">Projects</span>
          </div>

          <div className="p-1 rounded-full border border-black/[0.1] dark:border-white/[0.12]">
            {currentAvatarObj ? (
              <span
                className={cn(
                  'w-16 h-16 rounded-full flex items-center justify-center',
                  currentAvatarObj.bg
                )}
              >
                {currentAvatarObj.render(44)}
              </span>
            ) : (
              <UserAvatar user={user} size={64} />
            )}
          </div>

          <div className="flex flex-col items-center min-w-[72px]">
            <span className="text-[20px] font-medium font-mono-tabular text-[#171717] dark:text-[#ededed]">
              {taskCount}
            </span>
            <span className="text-[12px] text-[#737373] dark:text-[#85858b]">Tasks</span>
          </div>
        </div>

        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-[#171717] dark:text-[#ededed]">
            {displayName || user?.email?.split('@')[0] || 'Account'}
          </h2>
          <p className="text-[13px] text-[#737373] dark:text-[#85858b] mt-0.5">
            {user?.email}
          </p>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className={cn(
            'px-4 py-2.5 rounded-xl text-[13px] border',
            statusMessage.type === 'error'
              ? 'bg-[#dc2626]/10 border-[#dc2626]/20 text-[#dc2626] dark:text-[#e5484d]'
              : 'bg-[#16a34a]/10 border-[#16a34a]/20 text-[#16a34a] dark:text-[#4cc38a]'
          )}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Avatar Picker (8 minimal avatars, no image upload) */}
      <NotchCard
        notchWidth={54}
        notchHeight={46}
        notch={
          <span
            className={cn(
              'w-9 h-9 rounded-full flex items-center justify-center border border-black/[0.08] dark:border-white/[0.12]',
              currentAvatarObj?.bg || 'cut-box'
            )}
            aria-hidden="true"
          >
            {currentAvatarObj?.render(22)}
          </span>
        }
        contentClassName="p-5 flex flex-col gap-4"
      >
        <div className="flex items-center gap-2 pr-14">
          <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed]">
            Avatar
          </span>
          <span className="text-[12px] text-[#737373] dark:text-[#85858b]">
            · {currentAvatarObj?.label}
          </span>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
          {AVATARS.map((av) => {
            const isSelected = selectedAvatar === av.id
            return (
              <button
                key={av.id}
                type="button"
                onClick={() => handleSelectAvatar(av.id)}
                aria-label={`Select ${av.label} avatar`}
                aria-pressed={isSelected}
                className={cn(
                  'aspect-square rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer relative',
                  av.bg,
                  isSelected
                    ? 'ring-2 ring-[#171717] dark:ring-[#ededed] scale-[1.03]'
                    : 'opacity-75 hover:opacity-100'
                )}
              >
                {av.render(28)}
              </button>
            )
          })}
        </div>
      </NotchCard>

      {/* Account Settings */}
      <NotchCard
        notchWidth={54}
        notchHeight={46}
        notch={
          <span
            className="w-9 h-9 rounded-full cut-box flex items-center justify-center text-[#737373] dark:text-[#85858b]"
            aria-hidden="true"
          >
            <KeyRound size={15} strokeWidth={1.5} />
          </span>
        }
        contentClassName="p-5"
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
          <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed] pr-14">
            Account
          </span>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-name" className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="h-10 px-3 rounded-lg text-[14px] bg-[#fafafa] dark:bg-[#141415]/80 border border-black/[0.08] dark:border-white/[0.08] text-[#171717] dark:text-[#ededed] focus:outline-none focus:border-[#235347]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-email" className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">
              Email
            </label>
            <input
              id="profile-email"
              type="email"
              disabled
              value={user?.email || ''}
              className="h-10 px-3 rounded-lg text-[14px] bg-[#f4f4f5] dark:bg-[#141415]/40 border border-black/[0.06] dark:border-white/[0.06] text-[#737373] dark:text-[#85858b] cursor-not-allowed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={handlePasswordReset}>
              <KeyRound size={14} strokeWidth={1.5} />
              <span>Reset password</span>
            </Button>

            <Button type="submit" variant="accent" size="sm" disabled={saving}>
              <Check size={14} strokeWidth={1.5} />
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </Button>
          </div>
        </form>
      </NotchCard>

      {/* Preferences & Session */}
      <div className="cut-box rounded-[22px] p-5 flex flex-col gap-3">
        <span className="text-[14px] font-medium text-[#171717] dark:text-[#ededed]">
          Preferences
        </span>

        <div className="flex items-center justify-between py-2 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex flex-col">
            <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
              Appearance
            </span>
            <span className="text-[12px] text-[#737373] dark:text-[#85858b]">
              {theme === 'dark' ? 'Dark graphite' : 'Light paper'}
            </span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={14} strokeWidth={1.5} /> : <Moon size={14} strokeWidth={1.5} />}
            <span>{theme === 'dark' ? 'Switch to light' : 'Switch to dark'}</span>
          </Button>
        </div>

        <button
          type="button"
          onClick={() => navigate('/about')}
          className="flex items-center justify-between py-2 border-b border-black/[0.06] dark:border-white/[0.06] text-left hover:opacity-80 transition-opacity cursor-pointer"
        >
          <div className="flex flex-col">
            <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed]">
              About, credits &amp; policies
            </span>
            <span className="text-[12px] text-[#737373] dark:text-[#85858b]">
              Founder, terms, privacy &amp; cookies
            </span>
          </div>
          <ChevronRight size={15} strokeWidth={1.5} className="text-[#737373] dark:text-[#85858b]" />
        </button>

        <div className="flex items-center justify-between py-2 border-b border-black/[0.06] dark:border-white/[0.06]">
          <span className="text-[13px] text-[#525252] dark:text-[#a1a1a6]">
            Session
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSignOut}
          >
            <LogOut size={14} strokeWidth={1.5} />
            <span>Sign out</span>
          </Button>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex flex-col">
            <span className="text-[13px] font-medium text-[#dc2626] dark:text-[#e5484d]">
              Delete account
            </span>
            <span className="text-[12px] text-[#737373] dark:text-[#85858b]">
              Permanently remove your profile and sign-in access
            </span>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={deleting}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            <Trash2 size={14} strokeWidth={1.5} />
            <span>{deleting ? 'Deleting…' : 'Delete'}</span>
          </Button>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Delete account"
        message="This permanently deletes your TaskFlow account and profile. You cannot undo this."
        confirmLabel="Delete account"
        destructive
        onConfirm={handleDeleteAccount}
      />
    </div>
  )
}
