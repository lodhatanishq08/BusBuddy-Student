import { lazy, Suspense, useMemo, useState } from 'react'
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
  Search,
  Settings2,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { loginStudent, registerStudent, saveStudentPreferences, setAuthToken } from './services/api'
import { demoStudent } from './services/demoData'
import { formatEtaLabel, getArrivalWindow } from './utils/eta'
import { useBusTracker } from './hooks/useBusTracker'
const LiveRouteMap = lazy(() =>
  import('./components/LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const savedSession = (() => {
  try {
    return JSON.parse(localStorage.getItem('busbuddy.session'))
  } catch {
    return null
  }
})()

if (savedSession?.token) {
  setAuthToken(savedSession.token)
}

function App() {
  const [session, setSession] = useState(savedSession)
  const [student, setStudent] = useState(savedSession?.student ?? demoStudent)
  const [activeView, setActiveView] = useState('dashboard')
  const [authMode, setAuthMode] = useState('login')
  const tracker = useBusTracker(student)

  const bus = tracker.bus
  const eta = tracker.eta
  const targetStop = useMemo(() => {
    if (student.customPin?.lat && student.customPin?.lng) {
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
  }, [student.customPin, student.stopAlias])

  const persistSession = (nextSession) => {
    setSession(nextSession)
    setStudent(nextSession.student)
    setAuthToken(nextSession.token)
    localStorage.setItem('busbuddy.session', JSON.stringify(nextSession))
  }

  const handleAuth = async (form) => {
    const authRequest = authMode === 'login' ? loginStudent : registerStudent
    const nextSession = await authRequest(form)
    persistSession(nextSession)
  }

  const handleSaveStudent = async (updates) => {
    const nextStudent = { ...student, ...updates }
    setStudent(nextStudent)
    if (session?.token && !session.demo) {
      const saved = await saveStudentPreferences(updates)
      const nextSession = { ...session, student: saved.student }
      persistSession(nextSession)
      return
    }

    persistSession({ ...session, student: nextStudent })
  }

  const handleLogout = () => {
    localStorage.removeItem('busbuddy.session')
    setAuthToken(null)
    setSession(null)
    setStudent(demoStudent)
    setActiveView('dashboard')
  }

  if (!session) {
    return (
      <AuthScreen
        authMode={authMode}
        onAuthModeChange={setAuthMode}
        onSubmit={handleAuth}
        onDemo={() => persistSession({ token: 'demo-token', student: demoStudent, demo: true })}
      />
    )
  }

  return (
    <main className="app-shell">
      <Header
        student={student}
        demo={session.demo}
        connected={tracker.connected}
        onLogout={handleLogout}
      />

      {activeView === 'dashboard' && (
        <Dashboard
          student={student}
          bus={bus}
          eta={eta}
          targetStop={targetStop}
          connected={tracker.connected}
          onTrack={() => setActiveView('track')}
          onManageStop={() => setActiveView('stops')}
        />
      )}

      {activeView === 'track' && (
        <TrackView
          bus={bus}
          eta={eta}
          targetStop={targetStop}
          connected={tracker.connected}
          onRefresh={tracker.refreshDemo}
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

function AuthScreen({ authMode, onAuthModeChange, onSubmit, onDemo }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    studentCode: '',
    busId: 'BUS001',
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
      setError(err.response?.data?.message || err.message || 'Authentication failed')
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
              Bus
              <input name="busId" value={form.busId} onChange={updateField} />
            </label>
          </div>
        )}

        {error && <p className="error-text">{error}</p>}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />}
          {authMode === 'login' ? 'Continue' : 'Create account'}
        </button>

        <button className="ghost-button" type="button" onClick={onDemo}>
          Try demo dashboard
          <ArrowRight size={18} />
        </button>
      </form>
    </main>
  )
}

function Header({ student, demo, connected, onLogout }) {
  return (
    <header className="top-bar">
      <div>
        <span>WELCOME BACK</span>
        <h2>{student.name || 'Student'}</h2>
      </div>
      <div className="header-actions">
        <StatusPill connected={connected} demo={demo} />
        <button className="icon-button" type="button" aria-label="Log out" onClick={onLogout}>
          <LogOut size={20} />
        </button>
      </div>
    </header>
  )
}

function Dashboard({ student, bus, eta, targetStop, connected, onTrack, onManageStop }) {
  return (
    <section className="screen dashboard-screen">
      <article className="glance-panel">
        <div className="glance-copy">
          <span>{bus.statusLabel}</span>
          <strong>{formatEtaLabel(bus.status, eta)}</strong>
          <p>{getArrivalWindow(eta)}</p>
        </div>
        <button className="round-action" type="button" aria-label="Open live map" onClick={onTrack}>
          <ArrowRight size={30} />
        </button>
        <div className="destination-row">
          <MapPin size={17} />
          <span>{targetStop.name}</span>
        </div>
      </article>

      <section className="metric-grid">
        <Metric icon={<BusFront size={20} />} label="Assigned bus" value={student.busId} />
        <Metric icon={<Clock3 size={20} />} label="Updated" value={bus.updatedAgo} />
        <Metric icon={<Navigation size={20} />} label="Speed" value={`${Math.round(bus.speedKmh)} km/h`} />
        <Metric icon={connected ? <Wifi size={20} /> : <WifiOff size={20} />} label="Signal" value={connected ? 'Live' : 'Demo'} />
      </section>

      <article className="bus-card">
        <div>
          <span>MARKED LOCATION</span>
          <h3>{targetStop.name}</h3>
          <p>{formatMarkedLocation(targetStop)}</p>
        </div>
        <button className="outline-button" type="button" onClick={onManageStop}>
          <Pin size={18} />
          Mark location
        </button>
      </article>

      <section className="live-summary">
        <div className="section-title">
          <Navigation size={20} />
          <h3>Live Tracking</h3>
        </div>
        <p>
          Your assigned bus location is read from Firebase in real time. Open Track to see the bus movement and your
          marked location together on the map.
        </p>
        <button className="primary-button" type="button" onClick={onTrack}>
          <Navigation size={18} />
          Track bus
        </button>
      </section>
    </section>
  )
}

function TrackView({ bus, eta, targetStop, connected, onRefresh }) {
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${bus.lat},${bus.lng}`

  return (
    <section className="screen track-screen">
      <div className="map-toolbar">
        <label className="search-shell">
          <Search size={18} />
          <input placeholder="Search address..." />
        </label>
        <button className="icon-button dark" type="button" aria-label="Refresh location" onClick={onRefresh}>
          <RefreshCw size={19} />
        </button>
      </div>

      <Suspense fallback={<div className="live-map map-loading">Loading Google Maps...</div>}>
        <LiveRouteMap bus={bus} targetStop={targetStop} connected={connected} />
      </Suspense>

      <article className="arrival-card">
        <div>
          <span>ESTIMATED ARRIVAL</span>
          <h3>{formatEtaLabel(bus.status, eta)}</h3>
        </div>
        <a href={mapsUrl} target="_blank" rel="noreferrer" className="round-action small" aria-label="Open bus in Google Maps">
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

function StopManager({ student, targetStop, onSave }) {
  const [alias, setAlias] = useState(student.stopAlias || '')
  const [customPin, setCustomPin] = useState(student.customPin || null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await onSave({
        pinnedStopId: customPin ? 'custom' : student.pinnedStopId,
        stopAlias: alias,
        customPin,
      })
    } finally {
      setSaving(false)
    }
  }

  const useCurrentPosition = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((position) => {
      setCustomPin({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      })
    })
  }

  return (
    <section className="screen stops-screen">
      <div className="section-title">
        <Settings2 size={20} />
        <h3>Marked Location</h3>
      </div>

      <label className="field-card">
        Location name
        <input value={alias} onChange={(event) => setAlias(event.target.value)} placeholder={targetStop.name} />
      </label>

      <article className="marked-location-card">
        <span>Current marked point</span>
        <strong>{targetStop.name}</strong>
        <small>{formatMarkedLocation(targetStop)}</small>
      </article>

      <button className="outline-button full" type="button" onClick={useCurrentPosition}>
        <LocateFixed size={18} />
        Mark my current location
      </button>

      {customPin && (
        <p className="hint">
          New marked location: {customPin.lat.toFixed(5)}, {customPin.lng.toFixed(5)}
        </p>
      )}

      <button className="primary-button sticky-save" type="button" onClick={save} disabled={saving}>
        {saving ? <RefreshCw className="spin" size={18} /> : <CheckCircle2 size={18} />}
        Save location
      </button>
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

function StatusPill({ connected, demo }) {
  return (
    <span className={connected ? 'status-pill' : 'status-pill muted'}>
      {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
      {demo ? 'Demo' : connected ? 'Live' : 'Offline'}
    </span>
  )
}

function formatMarkedLocation(targetStop) {
  if (!targetStop?.lat || !targetStop?.lng) {
    return 'No marked location yet. Use the Marked section to save your pickup point.'
  }

  return `${targetStop.lat.toFixed(5)}, ${targetStop.lng.toFixed(5)}`
}

export default App
