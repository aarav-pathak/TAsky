import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Link2Off,
  RefreshCw,
  Search,
  Video,
} from 'lucide-react'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import { useAccessibleProjects } from '../lib/firestoreQueries'
import {
  disconnectMeetAccount,
  fetchMeetConferences,
  fetchMeetTranscript,
  getMeetConnectionStatus,
  getWorkerBaseUrl,
  startMeetOAuth,
} from '../lib/googleMeetClient'
import { defaultMeetTitle, importGoogleMeetTranscript } from '../lib/googleMeetImport'
import { Button } from '../components/ui/button'
import { Select } from '../components/ui/select'
import ConfirmModal from '../components/ui/ConfirmModal'
import { NotchCard } from '../design'

function formatMeetDateTime(iso) {
  if (!iso) return 'Unknown date'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Unknown date'
  return date.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatEntryClock(iso) {
  if (!iso) return '00:00:00'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '00:00:00'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function availabilityBadge(status) {
  if (status === 'available') {
    return {
      label: 'Transcript ready',
      className: 'bg-green-500/10 text-green-700 dark:text-green-300',
    }
  }
  if (status === 'processing') {
    return {
      label: 'Processing',
      className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    }
  }
  return {
    label: 'No transcript',
    className: 'bg-black/5 text-[#686861] dark:bg-white/10 dark:text-[#9A9A93]',
  }
}

function mapOAuthCallbackReason(reason) {
  if (reason === 'access_denied') return 'Google account connection was cancelled.'
  if (reason === 'MISSING_MEET_SCOPE') return 'Google Meet read permission was not granted. Please allow Meet access.'
  if (reason === 'EXPIRED_OAUTH_STATE' || reason === 'INVALID_OAUTH_STATE') {
    return 'OAuth session expired or was invalid. Please try connecting again.'
  }
  return 'Could not connect your Google account. Please try again.'
}

export default function GoogleMeetImportPage() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const projects = useAccessibleProjects(db, user)
  const workerConfigured = Boolean(getWorkerBaseUrl())

  const getIdToken = useCallback(async () => {
    if (!user) return null
    return user.getIdToken()
  }, [user])

  const [connection, setConnection] = useState({ loading: true, connected: false, status: 'disconnected', googleEmail: null })
  const [connectBusy, setConnectBusy] = useState(false)
  const [bannerError, setBannerError] = useState('')
  const [bannerNotice, setBannerNotice] = useState('')

  const [conferences, setConferences] = useState([])
  const [nextPageToken, setNextPageToken] = useState(null)
  const [loadingConferences, setLoadingConferences] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [conferencesError, setConferencesError] = useState('')

  const [searchQuery, setSearchQuery] = useState('')
  const [onlyReady, setOnlyReady] = useState(false)

  const [selectedConference, setSelectedConference] = useState(null)
  const [transcript, setTranscript] = useState(null)
  const [loadingTranscript, setLoadingTranscript] = useState(false)
  const [transcriptError, setTranscriptError] = useState('')

  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [duplicateState, setDuplicateState] = useState(null)
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)

  const loadConferences = useCallback(async ({ pageToken = '', append = false } = {}) => {
    if (append) setLoadingMore(true)
    else setLoadingConferences(true)
    setConferencesError('')
    try {
      const data = await fetchMeetConferences({ getIdToken, pageToken, pageSize: 15 })
      const items = Array.isArray(data?.conferences) ? data.conferences : []
      setConferences((prev) => (append ? [...prev, ...items] : items))
      setNextPageToken(data?.nextPageToken || null)
    } catch (err) {
      if (err?.code === 'GOOGLE_AUTH_REVOKED' || err?.code === 'GOOGLE_NOT_CONNECTED' || err?.code === 'MISSING_MEET_SCOPE') {
        setConnection((prev) => ({ ...prev, connected: false, status: err.code === 'MISSING_MEET_SCOPE' ? 'missing_scope' : 'revoked' }))
      }
      setConferencesError(err?.message || 'Could not load Google Meet conferences.')
    } finally {
      setLoadingConferences(false)
      setLoadingMore(false)
    }
  }, [getIdToken])

  const refreshConnection = useCallback(async () => {
    if (!user || !workerConfigured) {
      setConnection({ loading: false, connected: false, status: 'disconnected', googleEmail: null })
      return
    }
    setConnection((prev) => ({ ...prev, loading: true }))
    try {
      const data = await getMeetConnectionStatus({ getIdToken })
      setConnection({
        loading: false,
        connected: Boolean(data?.connected),
        status: data?.status || (data?.connected ? 'connected' : 'disconnected'),
        googleEmail: data?.googleEmail || null,
      })
      if (data?.connected) {
        loadConferences()
      }
    } catch (err) {
      setConnection({ loading: false, connected: false, status: 'disconnected', googleEmail: null })
      setBannerError(err?.message || 'Could not check Google connection status.')
    }
  }, [getIdToken, loadConferences, user, workerConfigured])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const status = params.get('meet_import')
    const reason = params.get('reason')
    if (status === 'connected') {
      setBannerNotice('Google account connected. Select a completed meeting to preview its transcript.')
      navigate(location.pathname, { replace: true })
    } else if (status === 'error') {
      setBannerError(mapOAuthCallbackReason(reason))
      navigate(location.pathname, { replace: true })
    }
  }, [location.pathname, location.search, navigate])

  useEffect(() => {
    refreshConnection()
  }, [refreshConnection])

  const handleConnect = async () => {
    if (connectBusy) return
    setConnectBusy(true)
    setBannerError('')
    setBannerNotice('')
    try {
      const data = await startMeetOAuth({ getIdToken, returnOrigin: window.location.origin })
      if (!data?.authUrl) throw new Error('OAuth URL missing from server response.')
      window.location.assign(data.authUrl)
    } catch (err) {
      setBannerError(err?.message || 'Could not start Google connection.')
      setConnectBusy(false)
    }
  }

  const handleDisconnect = async () => {
    if (connectBusy) return
    setConnectBusy(true)
    setBannerError('')
    setBannerNotice('')
    try {
      await disconnectMeetAccount({ getIdToken })
      setConnection({ loading: false, connected: false, status: 'disconnected', googleEmail: null })
      setConferences([])
      setNextPageToken(null)
      setSelectedConference(null)
      setTranscript(null)
      setBannerNotice('Google account disconnected.')
    } catch (err) {
      setBannerError(err?.message || 'Could not disconnect Google account.')
    } finally {
      setConnectBusy(false)
    }
  }

  const handleSelectConference = async (conf) => {
    setSelectedConference(conf)
    setTranscript(null)
    setTranscriptError('')
    setImportError('')
    setDuplicateState(null)
    setCustomTitle(defaultMeetTitle(conf))

    if (conf.transcriptStatus !== 'available' || !conf.transcriptName) {
      if (conf.transcriptStatus === 'processing') {
        setTranscriptError('Google Meet is still generating this transcript. Refresh shortly.')
      } else {
        setTranscriptError('No transcript is available for this meeting.')
      }
      return
    }

    setLoadingTranscript(true)
    try {
      const data = await fetchMeetTranscript({ getIdToken, transcriptName: conf.transcriptName })
      setTranscript(data)
    } catch (err) {
      setTranscriptError(err?.message || 'Could not load transcript entries.')
    } finally {
      setLoadingTranscript(false)
    }
  }

  const filteredConferences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return conferences.filter((conf) => {
      if (onlyReady && conf.transcriptStatus !== 'available') return false
      if (!q) return true
      const haystack = [
        conf.meetingCode || '',
        conf.conferenceRecordName || '',
        formatMeetDateTime(conf.startTime),
      ].join(' ').toLowerCase()
      return haystack.includes(q)
    })
  }, [conferences, onlyReady, searchQuery])

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  )

  const userName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Unknown'

  const runImport = async ({ overwrite = false } = {}) => {
    if (!selectedProject || !transcript || importing) return
    setImporting(true)
    setImportError('')
    setDuplicateState(null)
    try {
      const result = await importGoogleMeetTranscript(db, {
        project: selectedProject,
        user,
        userName,
        conference: selectedConference,
        transcript,
        customTitle,
        overwrite,
      })
      if (result.status === 'duplicate') {
        setDuplicateState(result)
        return
      }
      navigate('/meetings', {
        state: {
          openMeetingId: result.meetingId,
          openMeetingProjectId: selectedProject.id,
        },
      })
    } catch (err) {
      setImportError(err?.message || 'Could not import transcript into project.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate('/meetings')}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#686861] hover:text-[#20201F] dark:text-[#9A9A93] dark:hover:text-[#F3F3EE] cursor-pointer mb-1.5"
          >
            <ArrowLeft size={14} />
            Back to Meetings
          </button>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em] leading-[1.15] text-[#20201F] dark:text-[#F3F3EE]">
            Import from Google Meet
          </h1>
          <p className="mt-1 text-sm text-[#686861] dark:text-[#9A9A93]">
            Connect Google Meet, preview completed meeting transcripts, and import into an Evolvm project.
          </p>
        </div>
      </div>

      {!workerConfigured && (
        <p role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-[13px] text-amber-800 dark:text-amber-200">
          Worker endpoint (`VITE_EVOLVM_AI_URL`) is not configured. Configure it to connect Google Meet.
        </p>
      )}
      {bannerError && (
        <p role="alert" className="rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3.5 py-2.5 text-[13px] text-red-700 dark:text-red-200">
          {bannerError}
        </p>
      )}
      {bannerNotice && (
        <p className="rounded-lg border border-green-500/20 bg-green-500/[0.07] px-3.5 py-2.5 text-[13px] text-green-800 dark:text-green-200">
          {bannerNotice}
        </p>
      )}

      {/* Connection Bar */}
      <NotchCard corner="tr" notchWidth={54} notchHeight={46} contentClassName="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {connection.connected ? (
            <CheckCircle2 size={18} className="text-green-600 dark:text-green-400 shrink-0" />
          ) : (
            <AlertCircle size={18} className="text-[#686861] dark:text-[#9A9A93] shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
              {connection.loading
                ? 'Checking Google Meet connection…'
                : connection.connected
                  ? `Connected${connection.googleEmail ? ` as ${connection.googleEmail}` : ''}`
                  : connection.status === 'revoked'
                    ? 'Google Meet connection expired or revoked'
                    : connection.status === 'missing_scope'
                      ? 'Google Meet permission missing'
                      : 'Google account not connected'}
            </div>
            <div className="text-[12px] text-[#686861] dark:text-[#9A9A93]">
              Read-only access to completed Meet conference records and transcripts you have permission to view.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connection.connected && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => loadConferences()}
                disabled={loadingConferences}
                className="h-9 px-3 text-[13px] gap-1.5"
              >
                <RefreshCw size={13} className={loadingConferences ? 'animate-spin' : ''} />
                Refresh
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleDisconnect}
                disabled={connectBusy}
                className="h-9 px-3 text-[13px] gap-1.5"
              >
                <Link2Off size={13} />
                Disconnect
              </Button>
            </>
          )}
          {!connection.connected && (
            <Button
              type="button"
              variant="accent"
              onClick={handleConnect}
              disabled={connectBusy || !workerConfigured || connection.loading}
              className="h-9 px-4 text-[13px]"
            >
              {connectBusy ? 'Redirecting…' : connection.status === 'revoked' ? 'Reconnect Google' : 'Connect Google account'}
            </Button>
          )}
        </div>
      </NotchCard>

      {connection.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Conference List */}
          <div className="lg:col-span-5 flex flex-col gap-3 bg-white dark:bg-[#20201F] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
                Completed meetings
              </h2>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[#686861] dark:text-[#9A9A93] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyReady}
                  onChange={(e) => setOnlyReady(e.target.checked)}
                  className="rounded border-black/20"
                />
                Transcript ready
              </label>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737373]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by code or date…"
                className="h-9 w-full pl-8 pr-3 rounded-lg text-[13px] bg-[#F7F7F4] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] focus:outline-none focus:border-[#5E3A5C]"
              />
            </div>

            {conferencesError && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300 bg-red-500/[0.06] rounded-lg px-3 py-2">
                {conferencesError}
              </p>
            )}

            {loadingConferences ? (
              <div className="py-10 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                Loading Google Meet conferences…
              </div>
            ) : filteredConferences.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                No eligible completed meetings found.
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-[520px] overflow-y-auto pr-0.5">
                {filteredConferences.map((conf) => {
                  const badge = availabilityBadge(conf.transcriptStatus)
                  const isSelected = selectedConference?.conferenceRecordName === conf.conferenceRecordName
                  return (
                    <button
                      key={conf.conferenceRecordName}
                      type="button"
                      onClick={() => handleSelectConference(conf)}
                      className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#5E3A5C] bg-[#5E3A5C]/[0.06] dark:border-[#A1A19A] dark:bg-white/[0.06]'
                          : 'border-black/[0.07] dark:border-white/[0.08] hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#20201F] dark:text-[#F3F3EE] truncate">
                            {conf.meetingCode ? `Meet · ${conf.meetingCode}` : 'Google Meet'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#686861] dark:text-[#9A9A93]">
                            <Clock size={11} />
                            <span>{formatMeetDateTime(conf.startTime)}</span>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

            {nextPageToken && (
              <Button
                type="button"
                variant="outline"
                onClick={() => loadConferences({ pageToken: nextPageToken, append: true })}
                disabled={loadingMore}
                className="h-9 text-[13px]"
              >
                {loadingMore ? 'Loading more…' : 'Load more meetings'}
              </Button>
            )}
          </div>

          {/* Transcript Preview & Project Import */}
          <div className="lg:col-span-7 flex flex-col gap-4 bg-white dark:bg-[#20201F] border border-black/[0.08] dark:border-white/[0.08] rounded-xl p-5">
            {!selectedConference ? (
              <div className="py-16 text-center text-[14px] text-[#737373] dark:text-[#85858b]">
                <Video size={22} className="mx-auto mb-2 opacity-60" />
                Select a completed Google Meet session on the left to preview its transcript.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.06] pb-3">
                  <div>
                    <h2 className="text-[16px] font-medium text-[#20201F] dark:text-[#F3F3EE]">
                      {selectedConference.meetingCode ? `Google Meet (${selectedConference.meetingCode})` : 'Google Meet Transcript'}
                    </h2>
                    <p className="text-[12px] text-[#686861] dark:text-[#9A9A93] mt-0.5">
                      {formatMeetDateTime(selectedConference.startTime)}
                      {transcript?.languageCode ? ` · ${transcript.languageCode}` : ''}
                      {transcript?.entryCount ? ` · ${transcript.entryCount} entries` : ''}
                    </p>
                  </div>
                </div>

                {loadingTranscript && (
                  <div className="py-12 text-center text-[13px] text-[#737373] dark:text-[#85858b]">
                    Fetching transcript entries…
                  </div>
                )}

                {transcriptError && (
                  <p role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2.5 text-[13px] text-amber-800 dark:text-amber-200">
                    {transcriptError}
                  </p>
                )}

                {transcript && (
                  <>
                    {transcript.truncated && (
                      <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2 text-[12px] text-amber-800 dark:text-amber-200">
                        {transcript.truncationReason === 'PAGINATION_LIMIT'
                          ? 'This transcript reached the Google Meet pagination limit and is incomplete.'
                          : 'This transcript reached the maximum length safety limit and is incomplete.'}
                      </p>
                    )}

                    <div className="max-h-[320px] overflow-y-auto rounded-lg border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F7F4] dark:bg-[#151514] p-3 flex flex-col gap-2.5">
                      {transcript.entries?.length === 0 ? (
                        <p className="text-[13px] text-[#737373]">Transcript has no spoken entries.</p>
                      ) : (
                        transcript.entries.map((entry, idx) => (
                          <div key={entry.name || idx} className="text-[13px] leading-relaxed">
                            <span className="font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858b] mr-2">
                              [{formatEntryClock(entry.startTime)}]
                            </span>
                            <span className="font-medium text-[#5E3A5C] dark:text-[#D2D2CC] mr-1.5">
                              {entry.speakerName}:
                            </span>
                            <span className="text-[#20201F] dark:text-[#F3F3EE]">
                              {entry.text}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="import-project" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                          Target Evolvm project (required)
                        </label>
                        <Select
                          id="import-project"
                          value={selectedProjectId}
                          onChange={(val) => {
                            setSelectedProjectId(val)
                            setDuplicateState(null)
                            setImportError('')
                          }}
                          ariaLabel="Target Evolvm project"
                          className="h-10 w-full"
                          options={[
                            { value: '', label: 'Select a project…' },
                            ...projects.map((p) => ({ value: p.id, label: p.title })),
                          ]}
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="import-title" className="text-[13px] font-medium text-[#525252] dark:text-[#a1a1a6]">
                          Meeting title
                        </label>
                        <input
                          id="import-title"
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          maxLength={180}
                          placeholder="Imported Google Meet"
                          className="h-10 px-3 rounded-lg text-[13px] bg-[#F7F7F4] dark:bg-[#292926] border border-black/[0.08] dark:border-white/[0.08] text-[#20201F] dark:text-[#F3F3EE] focus:outline-none focus:border-[#5E3A5C]"
                        />
                      </div>
                    </div>

                    {importError && (
                      <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                        {importError}
                      </p>
                    )}

                    {duplicateState && (
                      <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.08] p-3 flex flex-col gap-2">
                        <p className="text-[13px] text-amber-900 dark:text-amber-200">
                          This Google Meet transcript has already been imported into <strong>{selectedProject?.title}</strong>.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="accent"
                            className="h-8 px-3 text-[12px]"
                            onClick={() =>
                              navigate('/meetings', {
                                state: {
                                  openMeetingId: duplicateState.meetingId,
                                  openMeetingProjectId: selectedProject?.id,
                                },
                              })
                            }
                          >
                            Open existing meeting
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-8 px-3 text-[12px]"
                            onClick={() => setConfirmOverwrite(true)}
                          >
                            Overwrite transcript
                          </Button>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        variant="accent"
                        disabled={!selectedProject || !transcript?.formattedTranscript || importing}
                        onClick={() => runImport({ overwrite: false })}
                        className="h-10 px-5 gap-2"
                      >
                        <FileText size={15} />
                        {importing ? 'Importing…' : 'Import into project'}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmOverwrite}
        onClose={() => setConfirmOverwrite(false)}
        title="Overwrite existing transcript"
        message="Replace the existing imported transcript in this project with the latest version from Google Meet?"
        onConfirm={() => {
          setConfirmOverwrite(false)
          runImport({ overwrite: true })
        }}
        destructive
      />
    </div>
  )
}
