import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BusFront,
  CheckCircle2,
  Clock3,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Pin,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import {
  isBusBuddyNativeAuth,
  loginStudent,
  logoutStudent,
  registerStudent,
  resumeStudentSession,
  saveStudentPreferences,
  setAuthToken,
} from './services/api'
import { onStudentAuthStateChanged, signOutStudentFromFirebase } from './services/firebaseAuth'
import { formatEtaLabel, getArrivalWindow } from './utils/eta'
import { useBusTracker } from './hooks/useBusTracker'
const LiveRouteMap = lazy(() =>
  import('./components/LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const busNumbers = ['9', '10', '11', '12', '13']
const MarkLocationMap = lazy(() =>
  import('./components/MarkLocationMap').then((module) => ({ default: module.MarkLocationMap })),
)

const savedSession = (() => {
  try {
    return JSON.parse(localStorage.getItem('busbuddy.session'))
  } catch {
    return null
  }
})()

if (savedSession?.token && !isBusBuddyNativeAuth()) {
  setAuthToken(savedSession.token)
}

function App() {
  const [session, setSession] = useState(savedSession)
  const [student, setStudent] = useState(savedSession?.student ?? null)
  const [selectedBusId, setSelectedBusId] = useState(savedSession?.student?.busId || '9')
  const [activeView, setActiveView] = useState('dashboard')
  const [authMode, setAuthMode] = useState('login')
  const [authRestoring, setAuthRestoring] = useState(isBusBuddyNativeAuth() || !savedSession)
  const tracker = useBusTracker(student, selectedBusId)

  const bus = tracker.bus
  const eta = tracker.eta
  const targetStop = useMemo(() => {
    if (hasCoordinates(student?.customPin)) {
      return {
        id: 'custom',
        name: student.stopAlias || 'Custom boarding point',
        lat: student.customPin.lat,
        lng: student.customPin.lng,
      }
    }

    return {
      id: 'unmarked',
      name: 'No location marked',
      lat: null,
      lng: null,
    }
  }, [student?.customPin, student?.stopAlias])

  const persistSession = useCallback((nextSession) => {
    setSession(nextSession)
    setStudent(nextSession.student)
    setAuthToken(nextSession.token)
    const storedSession = isBusBuddyNativeAuth() ? { ...nextSession, token: null } : nextSession
    localStorage.setItem('busbuddy.session', JSON.stringify(storedSession))
  }, [])

  useEffect(() => {
    let cancelled = false

    if (isBusBuddyNativeAuth()) {
      resumeStudentSession()
        .then((nextSession) => {
          if (cancelled) return
          persistSession(nextSession)
          setSelectedBusId(nextSession.student?.busId || '9')
        })
        .catch(() => {
          if (cancelled) return
          localStorage.removeItem('busbuddy.session')
          setAuthToken(null)
          setSession(null)
          setStudent(null)
        })
        .finally(() => {
          if (!cancelled) setAuthRestoring(false)
        })

      return () => {
        cancelled = true
      }
    }

    return onStudentAuthStateChanged(async (firebaseUser) => {
      if (!firebaseUser) {
        if (cancelled) return
        localStorage.removeItem('busbuddy.session')
        setAuthToken(null)
        setSession(null)
        setStudent(null)
        setAuthRestoring(false)
        return
      }

      try {
        const nextSession = await resumeStudentSession(firebaseUser)
        if (cancelled) return
        persistSession(nextSession)
        setSelectedBusId(nextSession.student?.busId || '9')
      } catch (error) {
        console.error('Firebase session restore failed', error)
      } finally {
        if (!cancelled) setAuthRestoring(false)
      }
    })
  }, [persistSession])

  const handleAuth = async (form) => {
    const authRequest = authMode === 'login' ? loginStudent : registerStudent
    const nextSession = await authRequest(form)
    persistSession(nextSession)
    setSelectedBusId(nextSession.student?.busId || '9')
  }

  const handleSaveStudent = async (updates) => {
    const nextStudent = { ...student, ...updates }
    setStudent(nextStudent)
    if (session?.token) {
      const saved = await saveStudentPreferences(updates)
      const nextSession = { ...session, student: saved.student }
      persistSession(nextSession)
      return
    }
  }

  const handleSetPrimaryBus = async (busId) => {
    await handleSaveStudent({ busId })
  }

  const handleLogout = async () => {
    await logoutStudent()
    await signOutStudentFromFirebase()
    localStorage.removeItem('busbuddy.session')
    setAuthToken(null)
    setSession(null)
    setStudent(null)
    setSelectedBusId('9')
    setActiveView('dashboard')
  }

  if (authRestoring && !session) {
    return <RestoreScreen />
  }

  if (!session) {
    return (
      <AuthScreen
        authMode={authMode}
        onAuthModeChange={setAuthMode}
        onSubmit={handleAuth}
      />
    )
  }

  return (
    <main className="app-shell">
      <Header
        student={student}
        connected={tracker.connected}
        trackingState={tracker.trackingState}
        onLogout={handleLogout}
      />

      {activeView === 'dashboard' && (
        <Dashboard
          student={student}
          bus={bus}
          eta={eta}
          targetStop={targetStop}
          connected={tracker.connected}
          trackingState={tracker.trackingState}
          selectedBusId={selectedBusId}
          primaryBusId={student.busId}
          onBusChange={setSelectedBusId}
          onSetPrimaryBus={handleSetPrimaryBus}
          onTrack={() => setActiveView('track')}
        />
      )}

      {activeView === 'track' && (
        <TrackView
          bus={bus}
          eta={eta}
          targetStop={targetStop}
          connected={tracker.connected}
          trackingState={tracker.trackingState}
          selectedBusId={selectedBusId}
          primaryBusId={student.busId}
          onBusChange={setSelectedBusId}
          onSetPrimaryBus={handleSetPrimaryBus}
          onRefresh={tracker.refresh}
        />
      )}

      {activeView === 'stops' && (
        <StopManager
          student={student}
          targetStop={targetStop}
          onSave={handleSaveStudent}
        />
      )}

      <BottomNav activeView={activeView} onChange={setActiveView} />
    </main>
  )
}

function RestoreScreen() {
  return (
    <main className="auth-screen">
      <section className="brand-panel" aria-label="BusBuddy Student">
        <div className="brand-mark">
          <BusFront size={54} />
        </div>
        <p>BUS COLLEGE</p>
        <h1>TRACKER</h1>
        <span>Restoring secure session</span>
      </section>
    </main>
  )
}

function AuthScreen({ authMode, onAuthModeChange, onSubmit }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    studentCode: '',
    busId: '9',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await onSubmit(form)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-screen">
      <section className="brand-panel" aria-label="BusBuddy Student">
        <div className="brand-mark">
          <BusFront size={54} />
        </div>
        <p>BUS COLLEGE</p>
        <h1>TRACKER</h1>
        <span>Live pickup visibility for students</span>
      </section>

      <form className="auth-card" onSubmit={submit}>
        <div className="segmented" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            className={authMode === 'login' ? 'active' : ''}
            onClick={() => onAuthModeChange('login')}
          >
            Login
          </button>
          <button
            type="button"
            className={authMode === 'register' ? 'active' : ''}
            onClick={() => onAuthModeChange('register')}
          >
            Register
          </button>
        </div>

        {authMode === 'register' && (
          <label>
            Name
            <input name="name" value={form.name} onChange={updateField} placeholder="Aarav Sharma" />
          </label>
        )}

        <label>
          Email
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={updateField}
            placeholder="student@college.edu"
            required
          />
        </label>

        <label>
          Password
          <input
            name="password"
            type="password"
            value={form.password}
            onChange={updateField}
            placeholder="Minimum 8 characters"
            required
          />
        </label>

        {authMode === 'register' && (
          <div className="input-grid">
            <label>
              Student code
              <input
                name="studentCode"
                value={form.studentCode}
                onChange={updateField}
                placeholder="STU-1024"
              />
            </label>
            <label>
              Primary bus
              <select name="busId" value={form.busId} onChange={updateField}>
                {busNumbers.map((busNumber) => (
                  <option key={busNumber} value={busNumber}>
                    Bus {busNumber}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {error && <p className="error-text">{error}</p>}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />}
          {authMode === 'login' ? 'Continue' : 'Create account'}
        </button>
      </form>
    </main>
  )
}

function Header({ student, connected, trackingState, onLogout }) {
  return (
    <header className="top-bar">
      <div>
        <span>WELCOME BACK</span>
        <h2>{student.name || 'Student'}</h2>
      </div>
      <div className="header-actions">
        <StatusPill connected={connected} trackingState={trackingState} />
        <button className="icon-button" type="button" aria-label="Log out" onClick={onLogout}>
          <LogOut size={20} />
        </button>
      </div>
    </header>
  )
}

function Dashboard({
  student,
  bus,
  eta,
  targetStop,
  connected,
  trackingState,
  selectedBusId,
  primaryBusId,
  onBusChange,
  onSetPrimaryBus,
  onTrack,
}) {
  return (
    <section className="screen dashboard-screen">
      <BusSwitcher
        selectedBusId={selectedBusId}
        primaryBusId={primaryBusId}
        onBusChange={onBusChange}
        onSetPrimaryBus={onSetPrimaryBus}
      />

      <article className="glance-panel">
        <div className="glance-copy">
          <span>{bus.statusLabel}</span>
          <strong>{connected ? formatEtaLabel(bus.status, eta) : trackingState.label}</strong>
          <p>{connected ? getArrivalWindow(eta) : trackingState.message}</p>
        </div>
        <button className="round-action" type="button" aria-label="Open live map" onClick={onTrack} disabled={!hasCoordinates(bus)}>
          <ArrowRight size={30} />
        </button>
        <div className="destination-row">
          <MapPin size={17} />
          <span>{targetStop.name}</span>
        </div>
      </article>

      <section className="metric-grid">
        <Metric icon={<BusFront size={20} />} label="Selected bus" value={selectedBusId} />
        <Metric icon={<MapPin size={20} />} label="Primary bus" value={student.busId} />
        <Metric icon={<Clock3 size={20} />} label="Updated" value={bus.updatedAgo} />
        <Metric icon={<Navigation size={20} />} label="Speed" value={`${Math.round(bus.speedKmh)} km/h`} />
        <Metric icon={connected ? <Wifi size={20} /> : <WifiOff size={20} />} label="Signal" value={trackingState.label} />
      </section>

    </section>
  )
}

function TrackView({
  bus,
  eta,
  targetStop,
  connected,
  trackingState,
  selectedBusId,
  primaryBusId,
  onBusChange,
  onSetPrimaryBus,
  onRefresh,
}) {
  const hasBusLocation = Number.isFinite(bus.lat) && Number.isFinite(bus.lng)
  const mapsUrl = hasBusLocation ? `https://www.google.com/maps/search/?api=1&query=${bus.lat},${bus.lng}` : '#'

  return (
    <section className="screen track-screen">
      <BusSwitcher
        selectedBusId={selectedBusId}
        primaryBusId={primaryBusId}
        onBusChange={onBusChange}
        onSetPrimaryBus={onSetPrimaryBus}
      />

      <button className="icon-button dark map-refresh" type="button" aria-label="Refresh location" onClick={onRefresh}>
        <RefreshCw size={19} />
      </button>

      {hasBusLocation ? (
        <Suspense fallback={<div className="live-map map-loading">Loading Google Maps...</div>}>
          <LiveRouteMap bus={bus} targetStop={targetStop} connected={connected} trackingState={trackingState} />
        </Suspense>
      ) : (
        <LiveTrackingError trackingState={trackingState} />
      )}

      <article className="arrival-card">
        <div>
          <span>ESTIMATED ARRIVAL</span>
          <h3>{connected ? formatEtaLabel(bus.status, eta) : trackingState.label}</h3>
        </div>
        <a
          href={mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="round-action small"
          aria-label="Open bus in Google Maps"
          aria-disabled={!hasBusLocation}
        >
          <LocateFixed size={22} />
        </a>
        <div className="destination-row dark-text">
          <Pin size={17} />
          <span>{targetStop.name}</span>
        </div>
      </article>
    </section>
  )
}

function BusSwitcher({ selectedBusId, primaryBusId, onBusChange, onSetPrimaryBus }) {
  const isPrimary = selectedBusId === primaryBusId

  return (
    <article className="bus-switcher" aria-label="Bus selector">
      <div>
        <span>TRACKING BUS</span>
        <strong>Bus {selectedBusId}</strong>
      </div>
      <select value={selectedBusId} onChange={(event) => onBusChange(event.target.value)} aria-label="Select bus to track">
        {busNumbers.map((busNumber) => (
          <option key={busNumber} value={busNumber}>
            Bus {busNumber}
          </option>
        ))}
      </select>
      <button className="outline-button compact" type="button" disabled={isPrimary} onClick={() => onSetPrimaryBus(selectedBusId)}>
        {isPrimary ? 'Primary' : 'Set primary'}
      </button>
    </article>
  )
}

function LiveTrackingError({ trackingState }) {
  return (
    <article className="live-map live-error-panel">
      <WifiOff size={36} />
      <strong>{trackingState.title}</strong>
      <span>{trackingState.message}</span>
    </article>
  )
}

function StopManager({ student, targetStop, onSave }) {
  const [alias, setAlias] = useState(student.stopAlias || '')
  const [customPin, setCustomPin] = useState(student.customPin || null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    await saveLocation(customPin)
  }

  const saveLocation = async (pin) => {
    if (!pin) return
    setSaving(true)
    try {
      await onSave({
        pinnedStopId: 'custom',
        stopAlias: alias,
        customPin: pin,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="screen marked-screen">
      <div className="section-title marked-title">
        <Settings2 size={20} />
        <h3>Marked Location</h3>
      </div>

      <Suspense fallback={<div className="mark-map-shell map-loading">Loading Google Maps...</div>}>
        <MarkLocationMap
          currentLocation={customPin}
          currentAlias={alias}
          saving={saving}
          onConfirm={(pin) => {
            setCustomPin(pin)
            saveLocation(pin)
          }}
        />
      </Suspense>

      <label className="field-card location-name-card">
        Location name
        <input value={alias} onChange={(event) => setAlias(event.target.value)} placeholder={targetStop.name} />
      </label>

      <div className="marked-footer">
        <span>{formatMarkedLocation({ lat: customPin?.lat, lng: customPin?.lng })}</span>
        <button className="primary-button compact" type="button" onClick={save} disabled={!customPin || saving}>
          {saving ? <RefreshCw className="spin" size={18} /> : <CheckCircle2 size={18} />}
          Save
        </button>
      </div>
    </section>
  )
}

function BottomNav({ activeView, onChange }) {
  const items = [
    ['dashboard', BusFront, 'Home'],
    ['track', Navigation, 'Track'],
    ['stops', Pin, 'Marked'],
  ]

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {items.map(([view, Icon, label]) => (
        <button
          type="button"
          key={view}
          className={activeView === view ? 'active' : ''}
          onClick={() => onChange(view)}
        >
          <Icon size={21} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

function Metric({ icon, label, value }) {
  return (
    <article className="metric-card">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

function StatusPill({ connected, trackingState }) {
  return (
    <span className={connected ? 'status-pill' : 'status-pill muted'}>
      {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
      {trackingState.label}
    </span>
  )
}

function formatMarkedLocation(targetStop) {
  if (!hasCoordinates(targetStop)) {
    return 'No marked location yet. Use the Marked section to save your pickup point.'
  }

  return `${targetStop.lat.toFixed(5)}, ${targetStop.lng.toFixed(5)}`
}

function hasCoordinates(point) {
  return Number.isFinite(point?.lat) && Number.isFinite(point?.lng)
}

function authErrorMessage(error) {
  const apiError = error.response?.data?.error
  if (apiError?.message) return apiError.message
  if (error.response?.data?.message) return error.response.data.message

  if (error.request && !error.response) {
    return 'Backend cannot be reached. Check VITE_API_BASE_URL, Render backend status, and backend CORS_ORIGINS.'
  }

  return error.message || 'Authentication failed'
}

export default App
