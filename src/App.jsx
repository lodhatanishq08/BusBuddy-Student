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
  registerStudent,
  changePassword,
  isAdminRole,
  loadBuses,
  saveStudentPreferences,
  userFriendlyErrorMessage,
} from './services/api'
import { AdminPanel } from './components/AdminPanel'
import { formatEtaLabel, getArrivalWindow } from './utils/eta'
import { useBusTracker } from './hooks/useBusTracker'
import { useStudentNotifications } from './hooks/useStudentNotifications'
import { useAccountSession } from './hooks/useAccountSession'
const LiveRouteMap = lazy(() =>
  import('./components/LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const MarkLocationMap = lazy(() =>
  import('./components/MarkLocationMap').then((module) => ({ default: module.MarkLocationMap })),
)
const initialRoute = window.location.pathname.startsWith('/admin') ? 'admin' : 'student'

function savedBusId(session) {
  return displayBusId(session?.student?.busId) || ''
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
  const { session, restoring: authRestoring, restoreError, retryRestore, persist: persistSession, updateProfile, logout } = useAccountSession('student')
  const student = session?.student ?? null
  const [selectedBusId, setSelectedBusId] = useState('')
  const [buses, setBuses] = useState([])
  const [fleetError, setFleetError] = useState('')
  const [activeView, setActiveView] = useState('dashboard')
  const [authNotice, setAuthNotice] = useState('')
  const studentReady = Boolean(session && student && !authRestoring && !session.user?.mustChangePassword)
  const tracker = useBusTracker(student, selectedBusId, { enabled: studentReady })
  const notifications = useStudentNotifications(studentReady)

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

  useEffect(() => {
    if (!studentReady) { setBuses([]); setSelectedBusId(''); return }
    const controller = new AbortController()
    loadBuses({ signal: controller.signal }).then((next) => {
      if (controller.signal.aborted) return
      const active = next.filter((bus) => bus.active !== false)
      setBuses(active)
      setFleetError('')
      setSelectedBusId((current) => {
        const preferred = current || displayBusId(student.busId)
        return active.some((bus) => displayBusId(bus.busId) === preferred) ? preferred : displayBusId(active[0]?.busId)
      })
    }).catch((error) => {
      if (!controller.signal.aborted) setFleetError(userFriendlyErrorMessage(error))
    })
    return () => controller.abort()
  }, [studentReady, student?.userId, student?.busId])

  const handleAuth = async (form, mode) => {
    const nextSession = await (mode === 'register' ? registerStudent(form) : loginStudent(form))
    persistSession(nextSession)
    setSelectedBusId(savedBusId(nextSession))
  }

  const handleSaveStudent = async (updates) => {
    const saved = await saveStudentPreferences(updates)
    updateProfile({ student: saved.student }, session.user.userId)
    if (updates.busId !== undefined) {
      setSelectedBusId((current) => displayBusId(saved.student?.busId) || current)
    }
  }

  const handleSetPrimaryBus = async (busId) => {
    const selected = buses.find((bus) => displayBusId(bus.busId) === displayBusId(busId))
    await handleSaveStudent({ busId, routeId: selected?.routeId ?? null, pinnedStopId: null })
  }

  const handleLogout = async () => {
    setSelectedBusId('')
    setActiveView('dashboard')
    await logout()
  }

  if ((authRestoring || restoreError) && !session) {
    return <RestoreScreen error={restoreError} loading={authRestoring} onRetry={retryRestore} onLogout={logout} />
  }

  if (!session) {
    return (
      <AuthScreen
        notice={authNotice}
        onSubmit={handleAuth}
        onGoAdmin={onGoAdmin}
      />
    )
  }

  if (session.user?.mustChangePassword) {
    return <PasswordChangeScreen accountType="student" onChangePassword={async (fields) => {
      await changePassword(fields)
      setAuthNotice('Password changed. Sign in with your new password.')
      await handleLogout()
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
      {notifications.permissionMessage && <p className="notification-permission-message" role="status">{notifications.permissionMessage}</p>}
      {fleetError && <p role="alert">{fleetError}</p>}

      {activeView === 'dashboard' && (
        <Dashboard
          buses={buses}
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
          buses={buses}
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
  const { session, restoring: authRestoring, restoreError, retryRestore, persist: persistSession, logout: handleAdminLogout } = useAccountSession('admin')
  const [authNotice, setAuthNotice] = useState('')

  const handleAdminAuth = async (form) => {
    const nextSession = await loginAdmin(form)
    persistSession(nextSession)
  }

  if ((authRestoring || restoreError) && !session) {
    return <RestoreScreen error={restoreError} loading={authRestoring} onRetry={retryRestore} onLogout={handleAdminLogout} />
  }

  if (!session || !isAdminRole(session.user?.role)) {
    return (
      <AuthScreen
        accountType="admin"
        notice={authNotice}
        onSubmit={handleAdminAuth}
        onGoStudent={onGoStudent}
      />
    )
  }

  if (session.user?.mustChangePassword) {
    return <PasswordChangeScreen accountType="admin" onChangePassword={async (fields) => {
      await changePassword(fields)
      setAuthNotice('Password changed. Sign in with your new password.')
      await handleAdminLogout()
    }} onLogout={handleAdminLogout} />
  }

  return <AdminPanel session={session} onLogout={handleAdminLogout} />
}

function PasswordChangeScreen({ accountType, onChangePassword, onLogout }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!currentPassword) {
      setError('Enter your current or temporary password.')
      return
    }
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
      await onChangePassword({ currentPassword, password })
    } catch (err) {
      setError(err.response?.status === 401
        ? 'Your current password is incorrect, or your sign-in has expired. Check the password or sign out and sign in again.'
        : authErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <h2>Set New Password</h2>
        <p className="hint">Enter the current or temporary password for your {accountType} account, then choose a new password. You will sign in again afterward.</p>
        <label>
          Current password
          <input name="currentPassword" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
            value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)}
            placeholder="Current or temporary password" required disabled={loading} />
        </label>
        <label>
          New password
          <div className="password-input-wrap">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              name="password"
              autoComplete="new-password"
              minLength={8}
              disabled={loading}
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
            name="confirmPassword"
            autoComplete="new-password"
            minLength={8}
            disabled={loading}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />}
          Save password
        </button>
        <button className="outline-button" type="button" onClick={onLogout} disabled={loading}>
          Logout
        </button>
      </form>
    </main>
  )
}

function RestoreScreen({ error, loading, onRetry, onLogout }) {
  return (
    <main className="auth-screen">
      <section className="brand-panel" aria-label="BusBuddy Student">
        <div className="brand-mark">
          <BusFront size={54} />
        </div>
        <p>BUS COLLEGE</p>
        <h1>TRACKER</h1>
        <span role="status">{loading ? 'Checking your sign-in...' : error}</span>
        {error && <div className="restore-actions">
          <button type="button" className="primary-button" onClick={onRetry} disabled={loading}>{loading ? 'Checking...' : 'Try again'}</button>
          <button type="button" className="secondary-button" onClick={onLogout} disabled={loading}>Sign out</button>
        </div>}
      </section>
    </main>
  )
}

function AuthScreen({
  notice,
  accountType = 'student',
  onSubmit,
  onGoAdmin,
  onGoStudent,
}) {
  const [form, setForm] = useState({
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const [mode, setMode] = useState('login')
  const isAdmin = accountType === 'admin'
  const isRegistering = !isAdmin && mode === 'register'

  const changeMode = (next) => {
    setMode(next)
    setError('')
    setShowPassword(false)
    setForm((current) => ({ ...current, password: '', confirmPassword: '' }))
  }

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (isRegistering && form.password !== form.confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      await onSubmit(form, isRegistering ? 'register' : 'login')
    } catch (err) {
      setError(err.response?.status === 401 ? 'Sign-in details are incorrect or this account is unavailable.' : authErrorMessage(err))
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
        {notice && <p className="hint" role="status">{notice}</p>}
        <div className="segmented account-options" role="tablist" aria-label="Login option">
          <button
            type="button"
            className={accountType === 'student' ? 'active' : ''}
            onClick={onGoStudent}
            role="tab"
            aria-selected={!isAdmin}
            disabled={loading}
          >
            Login as Student
          </button>
          <button
            type="button"
            className={accountType === 'admin' ? 'active' : ''}
            onClick={onGoAdmin}
            role="tab"
            aria-selected={isAdmin}
            disabled={loading}
          >
            Login as Admin
          </button>
        </div>

        {!isAdmin && (
          <div className="segmented" role="tablist" aria-label="Student account">
            <button type="button" role="tab" aria-selected={!isRegistering} className={!isRegistering ? 'active' : ''} onClick={() => changeMode('login')} disabled={loading}>Sign in</button>
            <button type="button" role="tab" aria-selected={isRegistering} className={isRegistering ? 'active' : ''} onClick={() => changeMode('register')} disabled={loading}>Create account</button>
          </div>
        )}

        <label>
          {isAdmin ? 'Email' : 'Username'}
          <input
            name={isAdmin ? 'email' : 'username'}
            type={isAdmin ? 'email' : 'text'}
            value={isAdmin ? form.email : form.username}
            onChange={updateField}
            placeholder={isAdmin ? 'admin@college.edu' : isRegistering ? 'Choose a username' : 'Username or existing account email'}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={isRegistering ? 3 : undefined}
            maxLength={isRegistering ? 32 : 254}
            pattern={isRegistering ? '[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,31}' : undefined}
            title={isRegistering ? '3-32 letters, numbers, dots, underscores or hyphens; start with a letter or number.' : undefined}
            disabled={loading}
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
              autoComplete={isRegistering ? 'new-password' : 'current-password'}
              minLength={isRegistering ? 8 : undefined}
              disabled={loading}
              required
            />
            <button
              className="password-peek-button"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((current) => !current)}
              disabled={loading}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>

        {isRegistering && <label>
          Confirm password
          <input name="confirmPassword" type={showPassword ? 'text' : 'password'} value={form.confirmPassword}
            onChange={updateField} autoComplete="new-password" minLength={8} required disabled={loading} />
        </label>}

        {error && <p className="error-text" role="alert">{error}</p>}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <RefreshCw className="spin" size={18} /> : <ShieldCheck size={18} />}
          {isAdmin ? 'Continue to Admin' : isRegistering ? 'Create account' : 'Continue'}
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
  buses,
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
        buses={buses}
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
  buses,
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
        buses={buses}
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

function BusSwitcher({ buses, selectedBusId, primaryBusId, onBusChange, onSetPrimaryBus }) {
  const selectedDisplayBusId = displayBusId(selectedBusId)
  const primaryDisplayBusId = displayBusId(primaryBusId)
  const isPrimary = selectedDisplayBusId === primaryDisplayBusId

  return (
    <article className="bus-switcher" aria-label="Bus selector">
      <div>
        <span>TRACKING BUS</span>
        <strong>{selectedDisplayBusId ? `Bus ${selectedDisplayBusId}` : 'No bus selected'}</strong>
      </div>
      <select value={selectedDisplayBusId} onChange={(event) => onBusChange(event.target.value)} aria-label="Select bus to track">
        {!selectedDisplayBusId && <option value="">Select bus</option>}
        {buses.map((bus) => (
          <option key={bus.busId} value={displayBusId(bus.busId)}>
            {bus.displayName || `Bus ${displayBusId(bus.busId)}`}
          </option>
        ))}
      </select>
      <button className="outline-button compact" type="button" disabled={isPrimary || !selectedBusId} onClick={() => onSetPrimaryBus(selectedBusId).catch((error) => window.alert(userFriendlyErrorMessage(error)))}>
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
  const [saveError, setSaveError] = useState('')

  const save = async () => {
    await saveLocation(customPin)
  }

  const saveLocation = async (pin) => {
    if (!pin) return
    if (!hasCoordinates(pin) || Math.abs(pin.lat) > 90 || Math.abs(pin.lng) > 180) {
      setSaveError('Choose a valid location on the map.')
      return
    }
    setSaveError('')
    setSaving(true)
    try {
      await onSave({
        pinnedStopId: 'custom',
        stopAlias: alias,
        customPin: pin,
      })
    } catch (error) {
      setSaveError(userFriendlyErrorMessage(error, 'Your location could not be saved. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="screen marked-screen">
      {saveError && <p className="error-text" role="alert">{saveError}</p>}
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
  return userFriendlyErrorMessage(error, 'Sign in failed. Please check your details and try again.')
}

export default App
