// src/pages/NotesPage.jsx [Modified: 2026-04-20_11:19:20]
import { useState, useEffect, useRef } from 'react'
import { db } from '../lib/firebase'
import { collection, query, onSnapshot, addDoc, doc, updateDoc, serverTimestamp, getDoc, deleteDoc } from 'firebase/firestore'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { Plus, Settings, Maximize2, Minimize2, Trash2 } from 'lucide-react'
import { cn } from '../lib/utils'
import FloatingActionMenu from '../components/ui/floating-action-menu'
import { LiquidButton } from '../components/ui/liquid-glass-button'
import ConfirmModal from '../components/ui/ConfirmModal'

import { Tldraw } from '@tldraw/tldraw'
import '@tldraw/tldraw/tldraw.css'

export default function NotesPage() {
  const { user } = useAuth()
  const userName = user?.displayName || user?.email?.split('@')[0] || 'Unknown'
  const { theme } = useTheme()
  
  const [notes, setNotes] = useState([])
  const [activeNoteId, setActiveNoteId] = useState(null)
  const activeNote = notes.find(n => n.id === activeNoteId) || null
  
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [viewMode, setViewMode] = useState('text') // 'text' | 'canvas'
  const [filterTab, setFilterTab] = useState('my') // 'my' | 'team'
  const [initialData, setInitialData] = useState(null)
  const [projects, setProjects] = useState([])

  const [editor, setEditor] = useState(null)
  const [isSavingCanvas, setIsSavingCanvas] = useState(false)
  const [isSavingText, setIsSavingText] = useState(false)
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true)
  const typingTimeoutRef = useRef(null)
  
  const canvasWrapperRef = useRef(null)
  const canvasAutoSaveTimeoutRef = useRef(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMobileListView, setIsMobileListView] = useState(true)
  const [confirmAction, setConfirmAction] = useState(null)

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      if (canvasWrapperRef.current?.requestFullscreen) {
        await canvasWrapperRef.current.requestFullscreen()
      }
    } else {
      if (document.exitFullscreen) {
        await document.exitFullscreen()
      }
    }
  }

  // Fetch notes
  useEffect(() => {
    if (!user) return

    const q = query(collection(db, 'notes'))
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedNotes = []
      snapshot.forEach((doc) => {
        // Handle backwards compatibility (userId vs authorId)
        const data = doc.data()
        const isAuthor = data.authorId === user.uid || data.userId === user.uid
        const isTeam = data.visibility === 'team'
        
        if (isAuthor || isTeam) {
          fetchedNotes.push({ id: doc.id, ...data })
        }
      })
      
      fetchedNotes.sort((a, b) => {
        const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0
        const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0
        return timeB - timeA
      })
      
      setNotes(fetchedNotes)

      if (!activeNoteId && fetchedNotes.length > 0) {
        const first = fetchedNotes[0]
        setActiveNoteId(first.id)
        setTitle(first.title || '')
        setContent(first.content || '')
      }
    })

    return () => unsubscribe()
  }, [user, activeNoteId])

  // Fetch projects for dropdown
  useEffect(() => {
    if (!user) return
    const q = query(collection(db, 'projects'))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const projData = []
      snapshot.forEach(d => {
        const data = d.data()
        const isLeader = data.leaderId === user.uid
        const isMember = data.members?.some(m => m.uid === user.uid || m.email === user.email)
        if (isLeader || isMember) {
          projData.push({ id: d.id, ...data })
        }
      })
      setProjects(projData)
    })
    return () => unsubscribe()
  }, [user])

  // Sync Tldraw editor theme
  useEffect(() => {
    if (!editor) return
    editor.user.updateUserPreferences({ colorScheme: theme })
  }, [editor, theme])

  // Canvas Autosave Logic
  useEffect(() => {
    if (!editor || !activeNoteId || !autoSaveEnabled || (filterTab === 'team' && activeNote?.authorId !== user.uid)) return

    const unsubscribe = editor.store.listen(() => {
      if (canvasAutoSaveTimeoutRef.current) {
        clearTimeout(canvasAutoSaveTimeoutRef.current)
      }

      canvasAutoSaveTimeoutRef.current = setTimeout(async () => {
        try {
          setIsSavingCanvas(true)
          const snapshot = editor.store.getSnapshot()
          const noteRef = doc(db, 'notes', activeNoteId)
          await updateDoc(noteRef, {
            canvasData: JSON.stringify(snapshot),
            lastEditedBy: userName,
            updatedAt: serverTimestamp(),
            lastEditedAt: serverTimestamp()
          })
        } catch (error) {
          console.error("Canvas autosave failed:", error)
        } finally {
          setIsSavingCanvas(false)
        }
      }, 3000) // 3s throttle
    }, { source: 'user', scope: 'document' })

    return () => {
      unsubscribe()
      if (canvasAutoSaveTimeoutRef.current) clearTimeout(canvasAutoSaveTimeoutRef.current)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
  }, [editor, activeNoteId, user.uid, activeNote?.authorId, filterTab, userName])

  const forceSave = async () => {
    if (!activeNoteId || !autoSaveEnabled) return
    
    // If there's a pending text save, save it now
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
      try {
        setIsSavingText(true)
        const noteRef = doc(db, 'notes', activeNoteId)
        await updateDoc(noteRef, {
          title: title,
          content: content,
          lastEditedBy: userName,
          updatedAt: serverTimestamp(),
          lastEditedAt: serverTimestamp()
        })
      } catch (e) { console.error(e) } finally { setIsSavingText(false) }
      typingTimeoutRef.current = null
    }

    // If there's a pending canvas save, save it now
    if (canvasAutoSaveTimeoutRef.current && editor) {
      clearTimeout(canvasAutoSaveTimeoutRef.current)
      handleSaveCanvas()
      canvasAutoSaveTimeoutRef.current = null
    }
  }

  const handleSelectNote = async (note) => {
    if (activeNoteId === note.id) {
      if (window.innerWidth < 768) setIsMobileListView(false)
      return
    }
    
    // Critical: Force save current note before switching
    await forceSave()

    setActiveNoteId(note.id)
    setTitle(note.title || '')
    setContent(note.content || '')
    
    if (note.canvasData) {
      setInitialData(JSON.parse(note.canvasData))
    } else {
      setInitialData(null)
    }

    if (window.innerWidth < 768) {
      setIsMobileListView(false)
    }
  }

  const handleNewNote = async () => {
    try {
      const docRef = await addDoc(collection(db, 'notes'), {
        title: '',
        content: '',
        userId: user.uid,
        authorId: user.uid,
        projectId: null,
        visibility: 'private',
        lastEditedBy: userName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastEditedAt: serverTimestamp()
      })
      // Set the active ID immediately. The local state will catch up via onSnapshot.
      setActiveNoteId(docRef.id)
      
      // Pre-emptively set local state values to avoid UI jump
      setTitle('')
      setContent('')
      setInitialData(null)
      setViewMode('text')
      
      if (window.innerWidth < 768) setIsMobileListView(false)
    } catch (error) {
      console.error("Error creating new note: ", error)
    }
  }

  const handleDeleteNote = async () => {
    if (!activeNoteId) return
    setConfirmAction({
      title: "Delete Note",
      message: "Are you sure you want to delete this note permanently?",
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'notes', activeNoteId))
          setActiveNoteId(null)
          setTitle('')
          setContent('')
        } catch (error) {
          console.error("Error deleting note: ", error)
        }
      }
    })
  }

  const handleUpdateMeta = async (fieldsToUpdate) => {
    if (!activeNoteId) return
    try {
      const noteRef = doc(db, 'notes', activeNoteId)
      await updateDoc(noteRef, {
        ...fieldsToUpdate,
        lastEditedBy: userName,
        updatedAt: serverTimestamp(),
        lastEditedAt: serverTimestamp()
      })
    } catch (error) {
      console.error("Error updating note meta: ", error)
    }
  }

  const triggerAutoSave = (newTitle, newContent) => {
    setTitle(newTitle)
    setContent(newContent)

    if (!activeNoteId || !autoSaveEnabled) return

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }

    // Show "Saving" immediately when they stop typing
    setIsSavingText(true)

    typingTimeoutRef.current = setTimeout(async () => {
      try {
        const noteRef = doc(db, 'notes', activeNoteId)
        await updateDoc(noteRef, {
          title: newTitle,
          content: newContent,
          lastEditedBy: userName,
          updatedAt: serverTimestamp(),
          lastEditedAt: serverTimestamp()
        })
      } catch (error) {
        console.error("Error auto-saving text: ", error)
      } finally {
        setIsSavingText(false)
      }
    }, 1000)
  }

  const handleSaveCanvas = async () => {
    if (!editor || !activeNoteId) return
    setIsSavingCanvas(true)
    try {
      const snapshot = editor.store.getSnapshot()
      const noteRef = doc(db, 'notes', activeNoteId)
      await updateDoc(noteRef, {
        canvasData: JSON.stringify(snapshot),
        lastEditedBy: userName,
        updatedAt: serverTimestamp(),
        lastEditedAt: serverTimestamp()
      })
    } catch (error) {
      console.error("Error saving canvas: ", error)
    } finally {
      setIsSavingCanvas(false)
    }
  }

  // Filter logic
  const filteredNotes = notes.filter(n => {
    if (filterTab === 'my') {
      return (n.authorId === user.uid || n.userId === user.uid)
    } else {
      return n.visibility === 'team'
    }
  })

  const formatLastEdited = (timestamp) => {
    if (!timestamp?.toDate) return 'Unknown'
    const d = timestamp.toDate()
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  return (
    <div className="flex flex-col md:flex-row h-[calc(100vh-8rem)] bg-white dark:bg-steel-800 rounded-xl border border-steel-200 dark:border-steel-700 overflow-hidden shadow-sm transition-colors">
      
      {/* Left Sidebar (30%) */}
      <div className={cn(
        "w-full md:w-[30%] md:min-w-[250px] flex flex-col border-r border-steel-200 dark:border-steel-700 bg-steel-50/30 dark:bg-steel-900/50 transition-colors",
        !isMobileListView && "hidden md:flex"
      )}>
        
        <div className="p-4 border-b border-steel-200 dark:border-steel-700 transition-colors flex flex-col gap-3">
          <LiquidButton 
            onClick={handleNewNote}
            className="w-full"
          >
            <Plus className="w-4 h-4" />
            New Note
          </LiquidButton>

          <div className="flex items-center gap-4 border-b border-steel-200 dark:border-steel-700 pb-1 mt-1 transition-colors">
            <button
              onClick={() => setFilterTab('my')}
              className={cn("text-xs font-semibold uppercase tracking-wider pb-1.5 transition-colors border-b-2",
                filterTab === 'my' ? "text-steel-800 dark:text-steel-100 border-steel-800 dark:border-steel-100" : "text-steel-400 border-transparent hover:text-steel-600 dark:hover:text-steel-300"
              )}
            >
              My Notes
            </button>
            <button
              onClick={() => setFilterTab('team')}
              className={cn("text-xs font-semibold uppercase tracking-wider pb-1.5 transition-colors border-b-2",
                filterTab === 'team' ? "text-steel-800 dark:text-steel-100 border-steel-800 dark:border-steel-100" : "text-steel-400 border-transparent hover:text-steel-600 dark:hover:text-steel-300"
              )}
            >
              Team Notes
            </button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
          {filteredNotes.length === 0 ? (
            <div className="text-center p-4 text-steel-400 dark:text-steel-500 text-sm transition-colors">
              No notes found.
            </div>
          ) : (
            filteredNotes.map((note) => (
              <div 
                key={note.id}
                onClick={() => handleSelectNote(note)}
                className={cn(
                  "px-3 py-3 rounded-lg cursor-pointer transition-colors flex flex-col gap-1",
                  activeNoteId === note.id 
                    ? "bg-white dark:bg-steel-700 border border-steel-200 dark:border-steel-600 shadow-sm" 
                    : "border border-transparent hover:bg-steel-100/50 dark:hover:bg-steel-800/50 text-steel-600 dark:text-steel-400"
                )}
              >
                <div className={cn(
                  "text-sm font-medium truncate transition-colors",
                  activeNoteId === note.id ? "text-steel-800 dark:text-steel-50" : "text-steel-700 dark:text-steel-300"
                )}>
                  {note.title || "Untitled Note"}
                </div>
                <div className="flex items-center justify-between mt-1">
                  <div className="text-xs text-steel-400 dark:text-steel-500 truncate transition-colors max-w-[70%]">
                    {note.content || "No text"}
                  </div>
                  {note.visibility === 'team' && (
                    <span className="text-[9px] bg-steel-200 dark:bg-steel-600 text-steel-700 dark:text-steel-300 px-1.5 py-0.5 rounded ml-1 shrink-0">Team</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Editor (70%) */}
      <div className={cn(
        "flex-1 flex flex-col bg-white dark:bg-steel-800 transition-colors",
        isMobileListView && "hidden md:flex"
      )}>
        {!activeNoteId || !activeNote ? (
          <div className="flex-1 flex items-center justify-center text-steel-400 dark:text-steel-500 transition-colors">
            Select a note or create a new one
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden relative">
            
            <div className="flex flex-col shrink-0">
              {/* Back Button for Mobile */}
              <div className="md:hidden px-6 pt-4">
                <button 
                  onClick={() => setIsMobileListView(true)}
                  className="text-steel-500 hover:text-steel-800 dark:text-steel-400 dark:hover:text-steel-100 flex items-center gap-1 text-sm font-medium"
                >
                  ← Back to Notes
                </button>
              </div>

              {/* Note Title */}
              <input
                type="text"
                value={title}
                onChange={(e) => triggerAutoSave(e.target.value, content)}
                placeholder="Note Title"
                className="text-2xl md:text-3xl font-semibold bg-transparent outline-none p-6 md:pb-2 text-steel-800 dark:text-steel-100 placeholder:text-steel-300 dark:placeholder:text-steel-600 transition-colors"
                disabled={filterTab === 'team' && activeNote.authorId !== user.uid}
              />
              
                  <div className="px-6 flex flex-col sm:flex-row sm:items-center justify-between border-b border-steel-200 dark:border-steel-700 pb-4 mb-2 transition-colors gap-4">
                <div className="flex flex-wrap gap-2 md:gap-4 items-center">
                  
                  {/* Feature 1: Project Dropdown */}
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] md:text-xs font-semibold text-steel-500 uppercase tracking-wider">
                      {activeNote.projectId 
                        ? `Prj: ${projects.find(p => p.id === activeNote.projectId)?.title.substring(0,8) || "..."}` 
                        : "No Project"}
                    </span>
                    <FloatingActionMenu
                      className="relative bottom-auto right-auto"
                      direction="down"
                      icon={Settings}
                      options={[
                        { label: "No Project", onClick: () => handleUpdateMeta({ projectId: null }) },
                        ...projects.map(p => ({
                          label: p.title,
                          onClick: () => handleUpdateMeta({ projectId: p.id })
                        }))
                      ]}
                    />
                  </div>

                  {/* Feature 2: Visibility Toggle */}
                  <LiquidButton
                    onClick={() => handleUpdateMeta({ visibility: activeNote.visibility === 'private' ? 'team' : 'private' })}
                    disabled={filterTab === 'team' && activeNote.authorId !== user.uid}
                    size="sm"
                    className="h-8 text-[10px] md:text-xs"
                  >
                    {activeNote.visibility === 'private' ? '🔒 Priv' : '🌐 Team'}
                  </LiquidButton>

                  <LiquidButton
                    onClick={() => setViewMode(viewMode === 'text' ? 'canvas' : 'text')}
                    size="sm"
                    className="h-8 text-[10px] md:text-xs"
                  >
                    {viewMode === 'text' ? '🎨 Draw' : '📝 Text'}
                  </LiquidButton>

                  <LiquidButton
                    onClick={handleDeleteNote}
                    variant="destructive"
                    size="sm"
                    className="h-8 w-8 p-0 md:w-auto md:px-3 bg-rose-500/10 hover:bg-rose-500 text-rose-500 hover:text-white"
                  >
                    <Trash2 className="w-4 h-4" />
                  </LiquidButton>

                  {/* Unified Auto-save Indicator & Toggle */}
                  {(activeNote.authorId === user.uid) && (
                    <div className="flex items-center gap-2">
                       <button
                        onClick={() => setAutoSaveEnabled(!autoSaveEnabled)}
                        className={cn(
                          "px-2 py-1 rounded text-[9px] font-bold uppercase tracking-tight transition-colors",
                          autoSaveEnabled 
                            ? "bg-steel-800 dark:bg-steel-100 text-white dark:text-steel-900" 
                            : "bg-steel-100 dark:bg-steel-700 text-steel-400"
                        )}
                        title={autoSaveEnabled ? "Auto-save is ON" : "Auto-save is OFF"}
                      >
                        {autoSaveEnabled ? "Auto: On" : "Auto: Off"}
                      </button>

                      <div className={cn(
                        "flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold transition-all",
                        (isSavingCanvas || isSavingText) 
                          ? "bg-amber-500/10 text-amber-500 animate-pulse" 
                          : "bg-emerald-500/10 text-emerald-500"
                      )}>
                        {(isSavingCanvas || isSavingText) ? '☁️ Saving...' : '✅ Saved'}
                      </div>
                    </div>
                  )}

                  {viewMode === 'canvas' && (
                    <LiquidButton
                      onClick={toggleFullscreen}
                      size="icon"
                      className="w-8 h-8 px-0"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </LiquidButton>
                  )}
                </div>

                {/* Attribution & History */}
                <div className="text-[9px] md:text-[10px] text-steel-500 font-medium">
                  Edited by {activeNote.lastEditedBy?.split(' ')[0] || '??'} at {formatLastEdited(activeNote.lastEditedAt)}
                </div>
              </div>
              
            </div>

            {/* Conditional Rendering */}
            {viewMode === 'text' ? (
              <textarea
                value={content}
                onChange={(e) => triggerAutoSave(title, e.target.value)}
                onBlur={forceSave}
                disabled={filterTab === 'team' && activeNote.authorId !== user.uid}
                placeholder="Start typing..."
                className="flex-1 w-full p-6 bg-transparent outline-none resize-none text-steel-700 dark:text-steel-300 placeholder:text-steel-300 dark:placeholder:text-steel-600 leading-relaxed transition-colors disabled:opacity-75 disabled:cursor-not-allowed"
              />
            ) : (
              <div ref={canvasWrapperRef} className="flex-1 relative w-full bg-white dark:bg-steel-900 transition-colors touch-none overflow-hidden">
                <Tldraw 
                  key={`tldraw-${activeNoteId}`} 
                  onMount={(editorInstance) => {
                    setEditor(editorInstance)
                    if (activeNote.canvasData) {
                      try {
                        const snap = JSON.parse(activeNote.canvasData)
                        editorInstance.store.loadSnapshot(snap)
                      } catch (err) {
                        console.error("Failed to load canvas snapshot:", err)
                      }
                    }
                  }} 
                  isReadonly={filterTab === 'team' && activeNote.authorId !== user.uid}
                  inferDarkMode={true}
                />
                
                {isFullscreen && (
                  <button 
                    onClick={toggleFullscreen}
                    className="absolute top-4 right-4 z-[9999] bg-steel-800 text-white p-2 rounded-lg shadow-lg hover:bg-steel-700"
                  >
                    <Minimize2 className="w-5 h-5" />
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
    </div>
  )
}
