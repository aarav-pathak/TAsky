import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db } from '../lib/firebase'
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { Plus, Maximize2, Minimize2, Trash2, Lock, Globe, PenTool, FileText, ArrowLeft } from 'lucide-react'
import { cn } from '../lib/utils'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import ConfirmModal from '../components/ui/ConfirmModal'
import LinkedText from '../components/LinkedText'
import { NotchCard } from '../design'
const LazyTldraw = lazy(() =>
  import('@tldraw/tldraw').then(async (m) => {
    await import('@tldraw/tldraw/tldraw.css')
    return { default: m.Tldraw }
  })
)

export default function NotesPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'
  const { theme } = useTheme()

  const canvasWrapperRef = useRef(null)
  const noteBackdropRef = useRef(null)
  const initializedRef = useRef(false)
  const [notes, setNotes] = useState([])
  const [activeNoteId, setActiveNoteId] = useState(null)
  const activeNote = notes.find((n) => n.id === activeNoteId) || null

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [viewMode, setViewMode] = useState('text')
  const [filterTab, setFilterTab] = useState('my')
  const [projects, setProjects] = useState([])

  const [editor, setEditor] = useState(null)
  const [isSavingCanvas, setIsSavingCanvas] = useState(false)
  const [isSavingText, setIsSavingText] = useState(false)
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true)
  const typingTimeoutRef = useRef(null)
  const canvasAutoSaveTimeoutRef = useRef(null)
  const [searchParams] = useSearchParams()
  const requestedNoteId = searchParams.get('note')
  const lastNoteLogRef = useRef({})

  const logNoteActivity = async (action, noteTitle, noteId, projectId = null) => {
    if (!user) return
    try {
      await addDoc(collection(db, 'activity_logs'), {
        userId: user.uid,
        userName,
        type: 'note',
        entityId: noteId || null,
        action,
        target: noteTitle?.trim() || 'Untitled note',
        projectId: projectId || null,
        timestamp: serverTimestamp(),
      })
    } catch (err) {
      console.error('Note activity logging failed:', err)
    }
  }

  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMobileListView, setIsMobileListView] = useState(true)
  const [confirmAction, setConfirmAction] = useState(null)

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await canvasWrapperRef.current?.requestFullscreen?.()
    } else {
      await document.exitFullscreen?.()
    }
  }

  useEffect(() => {
    if (!user) return

    const unsubNotes = onSnapshot(query(collection(db, 'notes')), (snapshot) => {
      const fetched = []
      snapshot.forEach((d) => {
        const data = d.data()
        const isAuthor = data.authorId === user.uid || data.userId === user.uid
        if (isAuthor || data.visibility === 'team') {
          fetched.push({ id: d.id, ...data })
        }
      })

      fetched.sort((a, b) => {
        const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0
        const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0
        return timeB - timeA
      })

      setNotes(fetched)

      if (requestedNoteId) {
        const target = fetched.find((n) => n.id === requestedNoteId)
        if (target) {
          initializedRef.current = true
          setActiveNoteId(target.id)
          setTitle(target.title || '')
          setContent(target.content || '')
          if (target.visibility === 'team' && target.authorId !== user.uid && target.userId !== user.uid) {
            setFilterTab('team')
          }
          return
        }
      }

      if (!initializedRef.current && fetched.length > 0) {
        initializedRef.current = true
        const first = fetched[0]
        setActiveNoteId(first.id)
        setTitle(first.title || '')
        setContent(first.content || '')
      }
    })

    const unsubProjects = onSnapshot(query(collection(db, 'projects')), (snapshot) => {
      const projData = []
      const userEmail = user.email?.toLowerCase()
      snapshot.forEach((d) => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(
          (m) => m.uid === user.uid || (userEmail && m.email?.toLowerCase() === userEmail)
        )
        if (isLeader || isMember) projData.push({ id: d.id, ...data })
      })
      setProjects(projData)
    })

    return () => {
      unsubNotes()
      unsubProjects()
    }
  }, [user, requestedNoteId])

  useEffect(() => {
    if (!editor) return
    editor.user.updateUserPreferences({ colorScheme: theme })
  }, [editor, theme])

  const isReadonly = Boolean(
    activeNote && filterTab === 'team' && activeNote.authorId !== user?.uid && activeNote.userId !== user?.uid
  )

  useEffect(() => {
    if (!editor || !activeNoteId || !autoSaveEnabled || isReadonly) return

    const unsubscribe = editor.store.listen(
      () => {
        if (canvasAutoSaveTimeoutRef.current) clearTimeout(canvasAutoSaveTimeoutRef.current)
        setIsSavingCanvas(true)
        canvasAutoSaveTimeoutRef.current = setTimeout(async () => {
          canvasAutoSaveTimeoutRef.current = null
          try {
            const snapshot = editor.store.getSnapshot()
            await updateDoc(doc(db, 'notes', activeNoteId), {
              canvasData: JSON.stringify(snapshot),
              lastEditedBy: userName,
              updatedAt: serverTimestamp(),
              lastEditedAt: serverTimestamp(),
            })
          } catch (error) {
            console.error('Canvas autosave failed:', error)
          } finally {
            setIsSavingCanvas(false)
          }
        }, 800)
      },
      { source: 'user', scope: 'document' }
    )

    return () => {
      unsubscribe()
      if (canvasAutoSaveTimeoutRef.current) clearTimeout(canvasAutoSaveTimeoutRef.current)
    }
  }, [editor, activeNoteId, autoSaveEnabled, isReadonly, userName])

  const forceSave = async (ignoreAutoSaveFlag = false) => {
    if (!activeNoteId || isReadonly) return
    if (!ignoreAutoSaveFlag && !autoSaveEnabled) return

    if (typingTimeoutRef.current || ignoreAutoSaveFlag) {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
        typingTimeoutRef.current = null
      }
      try {
        setIsSavingText(true)
        await updateDoc(doc(db, 'notes', activeNoteId), {
          title,
          content,
          lastEditedBy: userName,
          updatedAt: serverTimestamp(),
          lastEditedAt: serverTimestamp(),
        })
      } catch (e) {
        console.error(e)
      } finally {
        setIsSavingText(false)
      }
    }

    if ((canvasAutoSaveTimeoutRef.current || ignoreAutoSaveFlag) && editor) {
      if (canvasAutoSaveTimeoutRef.current) {
        clearTimeout(canvasAutoSaveTimeoutRef.current)
        canvasAutoSaveTimeoutRef.current = null
      }
      try {
        setIsSavingCanvas(true)
        const snapshot = editor.store.getSnapshot()
        await updateDoc(doc(db, 'notes', activeNoteId), {
          canvasData: JSON.stringify(snapshot),
          lastEditedBy: userName,
          updatedAt: serverTimestamp(),
          lastEditedAt: serverTimestamp(),
        })
      } catch (e) {
        console.error(e)
      } finally {
        setIsSavingCanvas(false)
      }
    }
  }

  const handleToggleViewMode = async () => {
    await forceSave(true)
    setViewMode((prev) => (prev === 'text' ? 'canvas' : 'text'))
  }

  const handleSelectNote = async (note) => {
    if (activeNoteId === note.id) {
      if (window.innerWidth < 768) setIsMobileListView(false)
      return
    }
    await forceSave()
    setActiveNoteId(note.id)
    setTitle(note.title || '')
    setContent(note.content || '')
    if (window.innerWidth < 768) setIsMobileListView(false)
  }

  const handleNewNote = async () => {
    await forceSave()
    try {
      const visibility = filterTab === 'team' ? 'team' : 'private'
      const docRef = await addDoc(collection(db, 'notes'), {
        title: '',
        content: '',
        userId: user.uid,
        authorId: user.uid,
        projectId: null,
        visibility,
        lastEditedBy: userName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastEditedAt: serverTimestamp(),
      })
      if (visibility === 'team') {
        await logNoteActivity('created a team note', 'Untitled note', docRef.id, null)
      }
      setActiveNoteId(docRef.id)
      setTitle('')
      setContent('')
      setViewMode('text')
      if (window.innerWidth < 768) setIsMobileListView(false)
    } catch (error) {
      console.error('Error creating new note:', error)
    }
  }

  const handleDeleteNote = () => {
    if (!activeNoteId) return
    setConfirmAction({
      title: 'Delete note',
      message: 'Delete this note permanently?',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'notes', activeNoteId))
          setActiveNoteId(null)
          setTitle('')
          setContent('')
        } catch (error) {
          console.error('Error deleting note:', error)
        }
      },
    })
  }

  const handleUpdateMeta = async (fieldsToUpdate) => {
    if (!activeNoteId) return
    try {
      await updateDoc(doc(db, 'notes', activeNoteId), {
        ...fieldsToUpdate,
        lastEditedBy: userName,
        updatedAt: serverTimestamp(),
        lastEditedAt: serverTimestamp(),
      })
      const nextVisibility = fieldsToUpdate.visibility ?? activeNote?.visibility
      const nextProjectId = fieldsToUpdate.projectId !== undefined ? fieldsToUpdate.projectId : activeNote?.projectId
      if (nextVisibility === 'team' || nextProjectId) {
        await logNoteActivity('updated note settings in', title || activeNote?.title, activeNoteId, nextProjectId)
      }
    } catch (error) {
      console.error('Error updating note meta:', error)
    }
  }

  const triggerAutoSave = (newTitle, newContent) => {
    setTitle(newTitle)
    setContent(newContent)
    if (!activeNoteId || !autoSaveEnabled || isReadonly) return

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    setIsSavingText(true)

    typingTimeoutRef.current = setTimeout(async () => {
      try {
        await updateDoc(doc(db, 'notes', activeNoteId), {
          title: newTitle,
          content: newContent,
          lastEditedBy: userName,
          updatedAt: serverTimestamp(),
          lastEditedAt: serverTimestamp(),
        })
        if (activeNote?.visibility === 'team' || activeNote?.projectId) {
          const now = Date.now()
          const lastLogged = lastNoteLogRef.current[activeNoteId] || 0
          if (now - lastLogged > 60_000) {
            lastNoteLogRef.current[activeNoteId] = now
            await logNoteActivity('updated note/agenda', newTitle, activeNoteId, activeNote?.projectId)
          }
        }
      } catch (error) {
        console.error('Error auto-saving text:', error)
      } finally {
        setIsSavingText(false)
      }
    }, 800)
  }

  const myProjectIds = new Set(projects.map((p) => p.id))
  const filteredNotes = notes.filter((n) => {
    const isAuthor = n.authorId === user?.uid || n.userId === user?.uid
    if (filterTab === 'my') return isAuthor
    return n.visibility === 'team' && (isAuthor || (n.projectId && myProjectIds.has(n.projectId)))
  })

  const formatLastEdited = (timestamp) => {
    if (!timestamp?.toDate) return 'Just now'
    return timestamp.toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const isOwner = activeNote && (activeNote.authorId === user?.uid || activeNote.userId === user?.uid)

  return (
    <NotchCard
      corner="tr"
      notchWidth={54}
      notchHeight={46}
      notch={
        <button
          type="button"
          onClick={handleNewNote}
          aria-label="New note"
          className="w-9 h-9 rounded-full bg-[#5E3A5C] text-[#F3E9EC] flex items-center justify-center hover:bg-[#2C1B2F] transition-colors cursor-pointer"
        >
          <Plus size={16} strokeWidth={1.75} />
        </button>
      }
      contentClassName="flex flex-col md:flex-row h-[calc(100dvh-11.5rem)] md:h-[calc(100vh-4.5rem)] overflow-hidden"
    >
      {/* Notes Sidebar */}
      <div
        className={cn(
          'w-full md:w-[280px] shrink-0 flex flex-col border-r border-black/[0.08] dark:border-white/[0.08] bg-[#fafafa] dark:bg-[#141415]',
          !isMobileListView && 'hidden md:flex'
        )}
      >
        <div className="p-4 pr-14 md:pr-4 border-b border-black/[0.08] dark:border-white/[0.08] flex flex-col gap-3">
          <Button type="button" variant="accent" onClick={handleNewNote} className="hidden md:flex w-full h-9">
            <Plus size={16} strokeWidth={1.5} />
            <span>New note</span>
          </Button>

          <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#f4f4f5] dark:bg-[#232325] rounded-lg">
            {[
              { id: 'my', label: 'My notes' },
              { id: 'team', label: 'Team notes' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={cn(
                  'h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer',
                  filterTab === tab.id
                    ? 'bg-white dark:bg-[#19191b] text-[#171717] dark:text-[#ededed] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-[#525252] dark:text-[#a1a1a6] hover:text-[#171717] dark:hover:text-[#ededed]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
          {filteredNotes.length === 0 ? (
            <div className="text-center p-6 text-[13px] text-[#737373] dark:text-[#85858b]">
              No notes yet.
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isSelected = activeNoteId === note.id
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => handleSelectNote(note)}
                  className={cn(
                    'w-full px-3 py-2.5 rounded-lg text-left transition-colors flex flex-col gap-1 cursor-pointer border',
                    isSelected
                      ? 'bg-white dark:bg-[#19191b] border-black/[0.08] dark:border-white/[0.08]'
                      : 'border-transparent hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#171717] dark:text-[#ededed] truncate">
                      {note.title || 'Untitled note'}
                    </span>
                    {note.visibility === 'team' && (
                      <span className="text-[11px] text-[#737373] dark:text-[#85858b] shrink-0">
                        Team
                      </span>
                    )}
                  </div>
                  <span className="text-[12px] text-[#737373] dark:text-[#85858b] truncate">
                    {note.content || 'Empty note'}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* Editor */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 bg-white dark:bg-[#19191b]',
          isMobileListView && 'hidden md:flex'
        )}
      >
        {!activeNote ? (
          <div className="flex-1 flex items-center justify-center text-[14px] text-[#737373] dark:text-[#85858b]">
            Select a note or create a new one.
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 sm:pb-4 border-b border-black/[0.08] dark:border-white/[0.08] flex flex-col gap-2.5 sm:gap-3 shrink-0">
              <div className="md:hidden">
                <button
                  type="button"
                  onClick={() => setIsMobileListView(true)}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6] cursor-pointer"
                >
                  <ArrowLeft size={15} strokeWidth={1.5} />
                  <span>All notes</span>
                </button>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => triggerAutoSave(e.target.value, content)}
                placeholder="Note title"
                disabled={isReadonly}
                className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] pr-14 bg-transparent outline-none text-[#171717] dark:text-[#ededed] placeholder:text-[#a1a1aa] dark:placeholder:text-[#525252] disabled:opacity-70"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={activeNote.projectId || ''}
                    onChange={(val) => handleUpdateMeta({ projectId: val || null })}
                    disabled={isReadonly}
                    ariaLabel="Project"
                    className="h-8 min-w-[128px] text-[12px]"
                    options={[
                      { value: '', label: 'No project' },
                      ...projects.map((p) => ({ value: p.id, label: p.title })),
                    ]}
                  />

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isReadonly}
                    onClick={() =>
                      handleUpdateMeta({
                        visibility: activeNote.visibility === 'private' ? 'team' : 'private',
                      })
                    }
                    className="h-8 text-[12px]"
                  >
                    {activeNote.visibility === 'private' ? (
                      <>
                        <Lock size={14} strokeWidth={1.5} />
                        <span>Private</span>
                      </>
                    ) : (
                      <>
                        <Globe size={14} strokeWidth={1.5} />
                        <span>Team</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleToggleViewMode}
                    className="h-8 text-[12px]"
                  >
                    {viewMode === 'text' ? (
                      <>
                        <PenTool size={14} strokeWidth={1.5} />
                        <span>Canvas</span>
                      </>
                    ) : (
                      <>
                        <FileText size={14} strokeWidth={1.5} />
                        <span>Text</span>
                      </>
                    )}
                  </Button>

                  {viewMode === 'canvas' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={toggleFullscreen}
                      aria-label="Toggle fullscreen"
                      className="h-8 w-8"
                    >
                      <Maximize2 size={14} strokeWidth={1.5} />
                    </Button>
                  )}

                  {isOwner && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handleDeleteNote}
                      aria-label="Delete note"
                      className="h-8 w-8 text-[#737373] hover:text-[#dc2626] dark:hover:text-[#e5484d]"
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[12px] text-[#737373] dark:text-[#85858b]">
                  {isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !autoSaveEnabled
                          setAutoSaveEnabled(next)
                          if (next) forceSave(true)
                        }}
                        className="hover:text-[#171717] dark:hover:text-[#ededed] transition-colors cursor-pointer"
                      >
                        Autosave: {autoSaveEnabled ? 'On' : 'Off'}
                      </button>
                      {!autoSaveEnabled && (
                        <button
                          type="button"
                          onClick={() => forceSave(true)}
                          className="px-2 py-0.5 rounded-md bg-[#5E3A5C] text-[#F3E9EC] text-[11px] font-medium cursor-pointer"
                        >
                          Save
                        </button>
                      )}
                      <span
                        className={cn(
                          'font-mono-tabular',
                          isSavingCanvas || isSavingText
                            ? 'text-[#d97706] dark:text-[#f59e0b]'
                            : 'text-[#16a34a] dark:text-[#4cc38a]'
                        )}
                      >
                        {isSavingCanvas || isSavingText ? 'Saving…' : 'Saved'}
                      </span>
                    </>
                  )}
                  <span className="hidden sm:inline font-mono-tabular">
                    {activeNote.lastEditedBy?.split(' ')[0] || 'Unknown'} ·{' '}
                    {formatLastEdited(activeNote.lastEditedAt)}
                  </span>
                </div>
              </div>
            </div>

            {viewMode === 'text' ? (
              isReadonly ? (
                <div className="flex-1 w-full p-4 sm:p-6 overflow-y-auto whitespace-pre-wrap break-words text-[14px] text-[#171717] dark:text-[#ededed] leading-relaxed">
                  <LinkedText text={content || 'Empty note'} />
                </div>
              ) : (
                <div className="relative flex-1 min-h-0 overflow-hidden">
                  <div
                    ref={noteBackdropRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-y-auto p-4 sm:p-6 whitespace-pre-wrap break-words text-[14px] text-[#171717] dark:text-[#ededed] leading-relaxed"
                  >
                    {content ? <LinkedText text={content} /> : null}
                  </div>
                  <textarea
                    value={content}
                    onChange={(e) => triggerAutoSave(title, e.target.value)}
                    onBlur={() => forceSave()}
                    onScroll={(e) => {
                      if (noteBackdropRef.current) {
                        noteBackdropRef.current.scrollTop = e.currentTarget.scrollTop
                      }
                    }}
                    onClick={(e) => {
                      const el = e.currentTarget
                      if (el.selectionStart !== el.selectionEnd) return
                      const pos = el.selectionStart
                      const re = /(?:https?:\/\/|www\.)[^\s<>"']+/gi
                      let m
                      while ((m = re.exec(content)) !== null) {
                        const raw = m[0].replace(/[.,);:!?]+$/, '')
                        if (pos >= m.index && pos <= m.index + raw.length) {
                          const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
                          window.open(href, '_blank', 'noopener,noreferrer')
                          break
                        }
                      }
                    }}
                    placeholder="Write your note"
                    className="relative z-10 w-full h-full p-4 sm:p-6 bg-transparent text-transparent caret-[#171717] dark:caret-[#ededed] outline-none resize-none whitespace-pre-wrap break-words text-[14px] placeholder:text-[#a1a1aa] dark:placeholder:text-[#525252] leading-relaxed selection:bg-[#5E3A5C]/25"
                  />
                </div>
              )
            ) : (
              <div
                ref={canvasWrapperRef}
                className="flex-1 relative w-full bg-white dark:bg-[#141415] touch-none overflow-hidden"
              >
                <Suspense
                  fallback={
                    <div className="h-full w-full flex items-center justify-center text-[13px] font-mono-tabular text-[#737373] dark:text-[#85858b]">
                      Loading canvas…
                    </div>
                  }
                >
                  <LazyTldraw
                    key={`tldraw-${activeNoteId}`}
                    onMount={(editorInstance) => {
                      setEditor(editorInstance)
                      if (activeNote.canvasData) {
                        try {
                          editorInstance.store.loadSnapshot(JSON.parse(activeNote.canvasData))
                        } catch (err) {
                          console.error('Failed to load canvas snapshot:', err)
                        }
                      }
                    }}
                    isReadonly={isReadonly}
                    inferDarkMode
                  />
                </Suspense>

                {isFullscreen && (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label="Exit fullscreen"
                    className="absolute top-4 right-4 z-[9999] bg-[#171717] text-white p-2 rounded-lg"
                  >
                    <Minimize2 size={16} strokeWidth={1.5} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        onConfirm={confirmAction?.onConfirm}
        destructive={confirmAction?.destructive}
      />
    </NotchCard>
  )
}
