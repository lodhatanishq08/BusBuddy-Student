import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BusFront,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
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
  loginAdmin,
  loginStudent,
  changePassword,
  getCurrentPrincipal,
  isAdminRole,
  logoutSession,
  logoutStudent,
  resumeAdminSession,
  registerStudent,
  resumeStudentSession,
  saveStudentPreferences,
  setAuthToken,
  userFriendlyErrorMessage,
} from './services/api'
import { AdminPanel } from './components/AdminPanel'
import { formatEtaLabel, getArrivalWindow } from './utils/eta'
import { useBusTracker } from './hooks/useBusTracker'
import { useStudentNotifications } from './hooks/useStudentNotifications'
const LiveRouteMap = lazy(() =>
  import('./components/LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const busNumbers = ['9', '10', '11', '12', '13']
const MarkLocationMap = lazy(() =>
  import('./components/MarkLocationMap').then((module) => ({ default: module.MarkLocationMap })),
)
const studentSessionKey = 'busbuddy.session'
const adminSessionKey = 'busbuddy.admin.session'

const savedSession = readStoredSession(studentSessionKey)
const savedAdminSession = readStoredSession(adminSessionKey)
const initialRoute = window.location.pathname.startsWith('/admin') ? 'admin' : 'student'

if (initialRoute === 'admin' && savedAdminSession?.token) {
    setAuthToken(savedAdminSession.token)
  } else if (savedSession?.token) {
  setAuthToken(savedSession.token)
}

function readStoredSession(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

function savedBusId(session) {
  return displayBusId(session?.student?.busId) || '9'
}

function App() {
  const [route, setRoute] = useState(initialRoute)

  useEffect(() => {
    const handlePopState = () => {
      setRoute(window.location.pathname.startsWith('/admin') ? 'admin' : 'student')
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = useCallback((nextRoute) => {
    const nextPath = nextRoute === 'admin' ? '/admin' : '/'
    window.history.pushState({}, '', nextPath)
    setRoute(nextRoute)
  }, [])

  if (route === 'admin') {
    return <AdminApp onGoStudent={() => navigateTo('student')} />
  }

  return <StudentApp onGoAdmin={() => navigateTo('admin')} />
}

function StudentApp({ onGoAdmin }) {
  const [session, setSession] = useState(savedSession)
  const [student, setStudent] = useState(savedSession?.student ?? null)
  const [selectedBusId, setSelectedBusId] = useState(savedBusId(savedSession))
  const [activeView, setActiveView] = useState('dashboard')
  const [authMode, setAuthMode] = useState('login')
  const [authRestoring, setAuthRestoring] = useState(true)
  const tracker = useBusTracker(student, selectedBusId)
  const notifications = useStudentNotifications(Boolean(session && student && !session.user?.mustChangePassword))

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
    localStorage.setItem(studentSessionKey, JSON.stringify(nextSession))
  }, [])

  useEffect(() => {
    let cancelled = false

    resumeStudentSession()
      .then((nextSession) => {
        if (cancelled) return
        persistSession(nextSession)
        setSelectedBusId(savedBusId(nextSession))
      })
      .catch(() => {
        if (cancelled) return
        if (savedSession?.token && savedSession?.student) {
          setSession(savedSession)
          setStudent(savedSession.student)
          setAuthToken(savedSession.token)
          setSelectedBusId(savedBusId(savedSession))
          return
        }
        localStorage.removeItem(studentSessionKey)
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
  }, [persistSession])

  const handleAuth = async (form) => {
    const authRequest = authMode === 'login' ? loginStudent : registerStudent
    const nextSession = await authRequest(form)
    persistSession(nextSession)
    setSelectedBusId(savedBusId(nextSession))
  }

  const handleSaveStudent = async (updates) => {
    const nextStudent = { ...student, ...updates }
    setStudent(nextStudent)
    const saved = await saveStudentPreferences(updates)
    const nextSession = { ...session, student: saved.student }
    persistSession(nextSession)
    if (updates.busId !== undefined) {
      setSelectedBusId((current) => displayBusId(saved.student?.busId) || current)
    }
  }

  const handleSetPrimaryBus = async (busId) => {
    await handleSaveStudent({ busId })
  }

  const handleLogout = async () => {
    await logoutStudent()
    localStorage.removeItem(studentSessionKey)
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
        onGoAdmin={onGoAdmin}
      />
    )
  }

  if (session.user?.mustChangePassword) {
    return <PasswordChangeScreen accountType="student" onChangePassword={async (password) => {
      const user = await changePassword(password)
      const nextSession = { ...session, user }
      persistSession(nextSession)
    }} onLogout={handleLogout} />
  }

  return (
    <main className="app-shell">
      <Header
        student={student}
        connected={tracker.connected}
        trackingState={tracker.trackingState}
        notifications={notifications}
        onLogout={handleLogout}
      />

      <StudentNotificationBanner notifications={notifications} />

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

function AdminApp({ onGoStudent }) {
  const [session, setSession] = useState(null)
  const [authRestoring, setAuthRestoring] = useState(true)

  const persistSession = useCallback((nextSession) => {
    setSession(nextSession)
    setAuthToken(nextSession.token)
    localStorage.setItem(adminSessionKey, JSON.stringify(nextSession))
  }, [])

  useEffect(() => {
    let cancelled = false

    if (savedAdminSession?.token) {
      setAuthToken(savedAdminSession.token)
    }

    async function restoreAdminSession() {
      if (savedAdminSession?.token) {
        setAuthToken(savedAdminSession.token)
        const principal = await getCurrentPrincipal()
        if (isAdminRole(principal.role)) {
          setSession(savedAdminSession)
          return
        }
      }

      const nextSession = await resumeAdminSession()
      persistSession(nextSession)
    }

    restoreAdminSession()
      .then(() => {
        if (cancelled) return
      })
      .catch(() => {
        if (cancelled) return
        localStorage.removeItem(adminSessionKey)
        setAuthToken(null)
        setSession(null)
      })
      .finally(() => {
        if (!cancelled) setAuthRestoring(false)
      })

    return () => {
      cancelled = true
    }
  }, [persistSession])

  const handleAdminAuth = async (form) => {
    const nextSession = await loginAdmin(form)
    persistSession(nextSession)
  }

  const handleAdminLogout = async () => {
    await logoutSession()
    localStorage.removeItem(adminSessionKey)
    setAuthToken(null)
    setSession(null)
  }

  if (authRestoring && !session) {
    return <RestoreScreen />
  }

  if (!session || !isAdminRole(session.user?.role)) {
    return (
      <AuthScreen
        accountType="admin"
        authMode="login"
        onAuthModeChange={() => {}}
        onSubmit={handleAdminAuth}
        onGoStudent={onGoStudent}
        allowRegister={false}
      />
    )
  }

  if (session.user?.mustChangePassword) {
    return <PasswordChangeScreen accountType="admin" onChangePassword={async (password) => {
      const user = await changePassword(password)
      const nextSession = { ...session, user }
      persistSession(nextSession)
    }} onLogout={handleAdminLogout} />
  }

  return <AdminPanel session={session} onLogout={handleAdminLogout} />
}

function PasswordChangeScreen({ accountType, onChangePassword, onLogout }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await onChangePassword(password)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <h2>Set New Password</h2>
        <p className="hint">Your {accountType} account was created with an initial password. Choose a private password to continue.</p>
        <label>
          New password
          <div className="password-input-wrap">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Minimum 8 characters"
              required
            />
            <button
              className="password-peek-button"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((current) => !current)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        <label>
          Confirm password
          <input
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />}
          Save password
        </button>
        <button className="outline-button" type="button" onClick={onLogout}>
          Logout
        </button>
      </form>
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

function AuthScreen({
  accountType = 'student',
  authMode,
  onAuthModeChange,
  onSubmit,
  onGoAdmin,
  onGoStudent,
  allowRegister = true,
}) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    studentCode: '',
    busId: '9',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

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
        <span>{accountType === 'admin' ? 'Fleet operations and route control' : 'Live pickup visibility for students'}</span>
      </section>

      <form className="auth-card" onSubmit={submit}>
        <div className="segmented account-options" role="tablist" aria-label="Login option">
          <button
            type="button"
            className={accountType === 'student' ? 'active' : ''}
            onClick={onGoStudent}
          >
            Login as Student
          </button>
          <button
            type="button"
            className={accountType === 'admin' ? 'active' : ''}
            onClick={onGoAdmin}
          >
            Login as Admin
          </button>
        </div>

        {allowRegister && (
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
        )}

        {allowRegister && authMode === 'register' && (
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
            placeholder={accountType === 'admin' ? 'admin@college.edu' : 'student@college.edu'}
            required
          />
        </label>

        <label>
          Password
          <div className="password-input-wrap">
            <input
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={updateField}
              placeholder="Minimum 8 characters"
              required
            />
            <button
              className="password-peek-button"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((current) => !current)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>

        {allowRegister && authMode === 'register' && (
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
          {accountType === 'admin' ? 'Continue to Admin' : authMode === 'login' ? 'Continue' : 'Create account'}
        </button>
      </form>
    </main>
  )
}

function Header({ student, connected, trackingState, notifications, onLogout }) {
  return (
    <header className="top-bar">
      <div>
        <span>WELCOME BACK</span>
        <h2>{student.name || 'Student'}</h2>
      </div>
      <div className="header-actions">
        <StatusPill connected={connected} trackingState={trackingState} />
        <button
          className="icon-button notification-button"
          type="button"
          aria-label="Enable bus notifications"
          onClick={notifications.requestPermission}
        >
          <Bell size={19} />
          {notifications.unreadCount > 0 && <span>{Math.min(notifications.unreadCount, 9)}</span>}
        </button>
        <button className="icon-button" type="button" aria-label="Log out" onClick={onLogout}>
          <LogOut size={20} />
        </button>
      </div>
    </header>
  )
}

function StudentNotificationBanner({ notifications }) {
  const latest = notifications.latestUnread
  if (!latest) return null

  return (
    <article className="student-notification-card">
      <div>
        <strong>{latest.title}</strong>
        <span>{latest.body}</span>
      </div>
      <button type="button" onClick={() => notifications.markRead(latest.notificationId)}>
        Got it
      </button>
    </article>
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
        <Metric icon={<BusFront size={20} />} label="Selected bus" value={displayBusId(selectedBusId)} />
        <Metric icon={<MapPin size={20} />} label="Primary bus" value={displayBusId(student.busId)} />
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
        <Suspense fallback={<div className="live-map map-loading">Loading map...</div>}>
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
  const selectedDisplayBusId = displayBusId(selectedBusId)
  const primaryDisplayBusId = displayBusId(primaryBusId)
  const isPrimary = selectedDisplayBusId === primaryDisplayBusId

  return (
    <article className="bus-switcher" aria-label="Bus selector">
      <div>
        <span>TRACKING BUS</span>
        <strong>Bus {selectedDisplayBusId}</strong>
      </div>
      <select value={selectedDisplayBusId} onChange={(event) => onBusChange(event.target.value)} aria-label="Select bus to track">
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

      <Suspense fallback={<div className="mark-map-shell map-loading">Loading map...</div>}>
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

function displayBusId(busId) {
  return String(busId || '').replace(/^bus[_-]/i, '')
}

function authErrorMessage(error) {
  console.warn('BusBuddy auth failed', error)
  return userFriendlyErrorMessage(error, 'Sign in failed. Please check your details and try again.')
}

export default App
