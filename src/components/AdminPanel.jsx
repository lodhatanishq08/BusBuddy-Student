import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  BusFront,
  CheckCircle2,
  Clock3,
  Link2,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  UserPlus,
  X,
} from 'lucide-react'
import {
  activateAssignmentPreset,
  createAdminBus,
  createAdminDriver,
  createAssignmentPreset,
  loadAdminDashboard,
  saveAdminSchedules,
} from '../services/api'
import './admin.css'

const AdminLiveRouteMap = lazy(() =>
  import('./LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const shifts = [
  { id: 'MORNING', label: 'Morning Shift', shortLabel: 'Morning', copy: 'Coming to college' },
  { id: 'EVENING', label: 'Evening Shift', shortLabel: 'Evening', copy: 'Going home' },
]

const emptyDashboard = {
  buses: [],
  drivers: [],
  assignments: [],
  schedules: [],
  presets: [],
  routes: [],
  stops: [],
  trips: [],
  locations: [],
}

export function AdminPanel({ session, onLogout }) {
  const [activeScreen, setActiveScreen] = useState('schedule')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dashboard, setDashboard] = useState(emptyDashboard)
  const [scheduleShift, setScheduleShift] = useState('MORNING')
  const [assignmentShift, setAssignmentShift] = useState('MORNING')
  const [scheduleTimes, setScheduleTimes] = useState({})
  const [showMatchMaker, setShowMatchMaker] = useState(false)
  const [selectedBusId, setSelectedBusId] = useState('')
  const [selectedDriverId, setSelectedDriverId] = useState('')
  const [matches, setMatches] = useState([])
  const [presetName, setPresetName] = useState('')
  const [trackBusId, setTrackBusId] = useState('')
  const [busForm, setBusForm] = useState({ displayNumber: '', displayName: '' })
  const [driverForm, setDriverForm] = useState({ displayName: '', email: '', password: '' })

  const refreshDashboard = async () => {
    setLoading(true)
    setError('')
    try {
      const nextDashboard = await loadAdminDashboard()
      setDashboard({ ...emptyDashboard, ...nextDashboard })
      setScheduleTimes(schedulesToTimes(nextDashboard.schedules || []))
      setTrackBusId((current) => current || nextDashboard.buses?.[0]?.busId || '')
    } catch (loadError) {
      setError(loadError.message || 'Admin data could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshDashboard()
  }, [])

  const visiblePresets = useMemo(() => {
    return dashboard.presets.filter((preset) => preset.shift === assignmentShift)
  }, [dashboard.presets, assignmentShift])
  const visibleAssignments = useMemo(() => {
    return dashboard.assignments.filter((assignment) => (assignment.shift || 'MORNING') === assignmentShift && assignment.active)
  }, [dashboard.assignments, assignmentShift])
  const selectedLocation = dashboard.locations.find((location) => location.busId === trackBusId)
  const activeTrip = dashboard.trips.find((trip) => trip.busId === trackBusId && trip.status === 'ACTIVE')
  const adminInitial = session?.user?.email?.[0]?.toUpperCase() || 'A'

  const runAdminAction = async (action, successMessage) => {
    setSaving(true)
    setNotice('')
    setError('')
    try {
      await action()
      await refreshDashboard()
      setNotice(successMessage)
    } catch (actionError) {
      setError(actionError.response?.data?.error?.message || actionError.message || 'Admin action failed.')
    } finally {
      setSaving(false)
    }
  }

  const saveSchedule = () => runAdminAction(
    () => saveAdminSchedules(scheduleShift, dashboard.buses.map((bus) => ({
      busId: bus.busId,
      startTime: scheduleTimes[scheduleShift]?.[bus.busId] || null,
    }))),
    `${shiftLabel(scheduleShift)} schedule saved.`,
  )

  const addBus = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      await createAdminBus(busForm)
      setBusForm({ displayNumber: '', displayName: '' })
    }, 'Bus created.')
  }

  const addDriver = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      await createAdminDriver(driverForm)
      setDriverForm({ displayName: '', email: '', password: '' })
    }, 'Driver created.')
  }

  const openMatchMaker = () => {
    setNotice('')
    setShowMatchMaker(true)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
    setPresetName(`${shiftLabel(assignmentShift)} Preset ${visiblePresets.length + 1}`)
  }

  const closeMatchMaker = () => {
    setShowMatchMaker(false)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
    setPresetName('')
  }

  const chooseBus = (busId) => {
    if (matches.some((match) => match.busId === busId)) return
    setSelectedBusId(busId)
    if (selectedDriverId) addMatch(busId, selectedDriverId)
  }

  const chooseDriver = (driverId) => {
    if (matches.some((match) => match.driverId === driverId)) return
    setSelectedDriverId(driverId)
    if (selectedBusId) addMatch(selectedBusId, driverId)
  }

  const addMatch = (busId, driverId) => {
    setMatches((current) => [...current, { busId, driverId }])
    setSelectedBusId('')
    setSelectedDriverId('')
  }

  const removeMatch = (matchToRemove) => {
    setMatches((current) => current.filter((match) => match.busId !== matchToRemove.busId && match.driverId !== matchToRemove.driverId))
  }

  const savePreset = () => {
    runAdminAction(async () => {
      await createAssignmentPreset({ name: presetName, shift: assignmentShift, matches })
      closeMatchMaker()
    }, `${shiftLabel(assignmentShift)} assignment preset saved.`)
  }

  const activatePreset = (presetId) => {
    runAdminAction(
      () => activateAssignmentPreset(presetId),
      'Preset activated. Buses missing from this preset are off for that shift.',
    )
  }

  return (
    <main className="admin-shell">
      <header className="admin-top-bar">
        <div className="admin-greeting">
          <h1>BusBuddy</h1>
          <p>Admin Control</p>
        </div>
        <div className="admin-header-actions">
          <div className="admin-profile-action">{adminInitial}</div>
          <button className="admin-icon-button" type="button" aria-label="Log out Admin" onClick={onLogout}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <section className="admin-main-content">
        {loading ? (
          <AdminState icon={<RefreshCw className="spin" size={22} />} title="Loading Admin Control" />
        ) : error ? (
          <AdminState title={error} tone="error" />
        ) : (
          <>
            {notice && <p className="admin-notice">{notice}</p>}
            {activeScreen === 'schedule' && (
              <ScheduleScreen
                buses={dashboard.buses}
                shift={scheduleShift}
                times={scheduleTimes}
                saving={saving}
                onShiftChange={setScheduleShift}
                onTimeChange={setScheduleTimes}
                onSave={saveSchedule}
              />
            )}
            {activeScreen === 'assign' && (
              <AssignScreen
                buses={dashboard.buses}
                drivers={dashboard.drivers}
                shift={assignmentShift}
                presets={visiblePresets}
                activeAssignments={visibleAssignments}
                busForm={busForm}
                driverForm={driverForm}
                showMatchMaker={showMatchMaker}
                selectedBusId={selectedBusId}
                selectedDriverId={selectedDriverId}
                matches={matches}
                presetName={presetName}
                saving={saving}
                onShiftChange={setAssignmentShift}
                onBusFormChange={setBusForm}
                onDriverFormChange={setDriverForm}
                onCreateBus={addBus}
                onCreateDriver={addDriver}
                onOpenMatchMaker={openMatchMaker}
                onCloseMatchMaker={closeMatchMaker}
                onChooseBus={chooseBus}
                onChooseDriver={chooseDriver}
                onRemoveMatch={removeMatch}
                onPresetNameChange={setPresetName}
                onSavePreset={savePreset}
                onActivatePreset={activatePreset}
              />
            )}
            {activeScreen === 'track' && (
              <TrackScreen
                buses={dashboard.buses}
                selectedBusId={trackBusId}
                selectedLocation={selectedLocation}
                activeTrip={activeTrip}
                onBusChange={setTrackBusId}
              />
            )}
          </>
        )}
      </section>

      <nav className="admin-bottom-nav" aria-label="Admin navigation">
        <AdminNavButton active={activeScreen === 'schedule'} icon={<Clock3 size={22} />} label="Schedule" onClick={() => setActiveScreen('schedule')} />
        <AdminNavButton active={activeScreen === 'assign'} icon={<Link2 size={22} />} label="Assign" onClick={() => setActiveScreen('assign')} />
        <AdminNavButton active={activeScreen === 'track'} icon={<MapPin size={22} />} label="Track" onClick={() => setActiveScreen('track')} />
      </nav>
    </main>
  )
}

function ScheduleScreen({ buses, shift, times, saving, onShiftChange, onTimeChange, onSave }) {
  return (
    <div className="admin-screen admin-schedule-screen active">
      <ScreenHeading title="Schedule Time" subtitle="Set each shift independently: college arrival in the morning, home departure in the evening." />
      <ShiftTabs value={shift} onChange={onShiftChange} />

      <div className="admin-schedule-grid">
        {buses.map((bus) => (
          <label className="admin-metric-card" key={bus.busId}>
            <span>
              <strong className="admin-bus-id">{busLabel(bus)}</strong>
              <small>{shiftCopy(shift)}</small>
            </span>
            <input
              type="time"
              className="admin-native-input"
              value={times[shift]?.[bus.busId] || ''}
              onChange={(event) => onTimeChange((current) => ({
                ...current,
                [shift]: { ...(current[shift] || {}), [bus.busId]: event.target.value },
              }))}
            />
          </label>
        ))}
      </div>

      <button className="admin-btn-primary" type="button" onClick={onSave} disabled={saving}>
        {saving ? <RefreshCw className="spin" size={18} /> : <Save size={18} />}
        Save {shiftLabel(shift)} Schedule
      </button>
    </div>
  )
}

function AssignScreen(props) {
  if (props.showMatchMaker) {
    return <MatchMaker {...props} />
  }

  return (
    <div className="admin-screen admin-assign-screen active">
      <ScreenHeading title="Driver Presets" subtitle="Create separate driver to bus assignments for morning and evening shifts." />
      <ShiftTabs value={props.shift} onChange={props.onShiftChange} />

      <div className="admin-management-grid">
        <CreateBusCard form={props.busForm} onChange={props.onBusFormChange} onSubmit={props.onCreateBus} saving={props.saving} />
        <CreateDriverCard form={props.driverForm} onChange={props.onDriverFormChange} onSubmit={props.onCreateDriver} saving={props.saving} />
      </div>

      {props.activeAssignments.length > 0 && (
        <div className="admin-preset-card active-preset">
          <div className="admin-preset-header">
            <div>
              <div className="admin-preset-title">Active {shiftLabel(props.shift)} Assignments</div>
              <span>Drivers can only start these buses for this shift.</span>
            </div>
            <span className="admin-activate-btn">Active</span>
          </div>
          <div className="admin-preset-details">
            {props.activeAssignments.map((assignment) => (
              <p key={`${assignment.shift}-${assignment.driverId}-${assignment.busId}`}>
                {busLabel(assignment.busId)} {'->'} {driverLabel(assignment.driverId, props.drivers)}
              </p>
            ))}
          </div>
        </div>
      )}

      {props.presets.length === 0 ? (
        <AdminState title={`No ${shiftLabel(props.shift)} presets`} subtitle="Create one to bind drivers to buses for this shift." />
      ) : (
        props.presets.map((preset) => (
          <div className={`admin-preset-card ${preset.active ? 'active-preset' : ''}`} key={preset.presetId}>
            <div className="admin-preset-header">
              <div>
                <div className="admin-preset-title">{preset.name}</div>
                <span>{preset.matches.length} assignment{preset.matches.length === 1 ? '' : 's'}</span>
              </div>
              <button className="admin-activate-btn" type="button" onClick={() => props.onActivatePreset(preset.presetId)} disabled={props.saving || preset.active}>
                {preset.active ? 'Active' : 'Set Active'}
              </button>
            </div>
            <div className="admin-preset-details">
              {preset.matches.map((match) => (
                <p key={`${preset.presetId}-${match.busId}`}>
                  {busLabel(match.busId)} {'->'} {driverLabel(match.driverId, props.drivers)}
                </p>
              ))}
            </div>
          </div>
        ))
      )}

      <button className="admin-btn-primary" type="button" onClick={props.onOpenMatchMaker}>
        <Plus size={18} />
        Create {shiftLabel(props.shift)} Preset
      </button>
    </div>
  )
}

function CreateBusCard({ form, onChange, onSubmit, saving }) {
  return (
    <form className="admin-form-card" onSubmit={onSubmit}>
      <h3><BusFront size={18} /> New Bus</h3>
      <label>
        Bus number
        <input value={form.displayNumber} onChange={(event) => onChange((current) => ({ ...current, displayNumber: event.target.value }))} placeholder="14" required />
      </label>
      <label>
        Display name
        <input value={form.displayName} onChange={(event) => onChange((current) => ({ ...current, displayName: event.target.value }))} placeholder="Bus 14" />
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <Plus size={16} />
        Add Bus
      </button>
    </form>
  )
}

function CreateDriverCard({ form, onChange, onSubmit, saving }) {
  return (
    <form className="admin-form-card" onSubmit={onSubmit}>
      <h3><UserPlus size={18} /> New Driver</h3>
      <label>
        Driver name
        <input value={form.displayName} onChange={(event) => onChange((current) => ({ ...current, displayName: event.target.value }))} placeholder="Driver name" required />
      </label>
      <label>
        Login email
        <input type="email" value={form.email} onChange={(event) => onChange((current) => ({ ...current, email: event.target.value }))} placeholder="driver@college.edu" required />
      </label>
      <label>
        Password
        <input type="password" value={form.password} onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))} placeholder="Minimum 8 characters" required />
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <UserPlus size={16} />
        Add Driver
      </button>
    </form>
  )
}

function MatchMaker({
  buses,
  drivers,
  selectedBusId,
  selectedDriverId,
  matches,
  presetName,
  saving,
  shift,
  onChooseBus,
  onChooseDriver,
  onRemoveMatch,
  onPresetNameChange,
  onSavePreset,
  onCloseMatchMaker,
}) {
  return (
    <div className="admin-screen admin-match-screen active">
      <ScreenHeading title={`Link ${shiftLabel(shift)} Drivers`} subtitle="Tap one bus and one driver. Each line becomes one shift assignment." />

      <label className="admin-preset-name">
        Preset name
        <input value={presetName} onChange={(event) => onPresetNameChange(event.target.value)} required />
      </label>

      <div className="admin-match-arena">
        <svg className="admin-line-canvas" aria-hidden="true">
          {matches.map((match) => (
            <line
              key={`${match.busId}-${match.driverId}`}
              x1="37%"
              x2="63%"
              y1={matchLineY(buses, match.busId)}
              y2={matchLineY(drivers, match.driverId)}
            />
          ))}
        </svg>
        <div className="admin-workspace">
          <div className="admin-match-col">
            <div className="admin-col-header">Buses</div>
            {buses.map((bus) => (
              <button
                className={matchButtonClass(bus.busId, selectedBusId, matches, 'busId')}
                type="button"
                key={bus.busId}
                onClick={() => onChooseBus(bus.busId)}
              >
                {busLabel(bus)}
              </button>
            ))}
          </div>
          <div className="admin-match-summary" aria-label="Selected assignments">
            {matches.length === 0 ? (
              <span>No links yet</span>
            ) : matches.map((match) => (
              <button type="button" key={`${match.busId}-${match.driverId}`} onClick={() => onRemoveMatch(match)}>
                <CheckCircle2 size={14} />
                {displayBusId(match.busId)} / {driverLabel(match.driverId, drivers)}
                <X size={14} />
              </button>
            ))}
          </div>
          <div className="admin-match-col">
            <div className="admin-col-header">Drivers</div>
            {drivers.map((driver) => (
              <button
                className={matchButtonClass(driver.driverId, selectedDriverId, matches, 'driverId')}
                type="button"
                key={driver.driverId}
                onClick={() => onChooseDriver(driver.driverId)}
              >
                {driver.displayName}
              </button>
            ))}
          </div>
        </div>
      </div>

      <button className="admin-btn-primary admin-btn-dark" type="button" onClick={onSavePreset} disabled={saving || matches.length === 0 || !presetName.trim()}>
        {saving ? <RefreshCw className="spin" size={18} /> : <Save size={18} />}
        Save Configuration
      </button>
      <button className="admin-btn-outline" type="button" onClick={onCloseMatchMaker}>
        Cancel
      </button>
    </div>
  )
}

function TrackScreen({ buses, selectedBusId, selectedLocation, activeTrip, onBusChange }) {
  const bus = adminMapBus(selectedBusId, selectedLocation)
  const trackingState = {
    label: selectedLocation?.status || 'Offline',
    title: selectedLocation ? 'Live admin tracking' : 'No live location yet',
  }

  return (
    <div className="admin-screen admin-track-screen active">
      <ScreenHeading title="Live Tracking" subtitle="Select a bus and monitor its latest location." />

      <div className="admin-track-selector">
        <select className="admin-native-input" value={selectedBusId} onChange={(event) => onBusChange(event.target.value)}>
          {buses.map((nextBus) => (
            <option key={nextBus.busId} value={nextBus.busId}>{busLabel(nextBus)}</option>
          ))}
        </select>
      </div>

      <div className="admin-track-layout">
        <Suspense fallback={<div className="admin-map-placeholder"><RefreshCw className="spin" size={24} /></div>}>
          <AdminLiveRouteMap bus={bus} targetStop={null} connected={selectedLocation?.status === 'LIVE'} trackingState={trackingState} />
        </Suspense>

        <div className="admin-preset-card admin-track-card">
          <div className="admin-preset-header">
            <div>
              <div className="admin-preset-title">{busLabel(selectedBusId)}</div>
              <span>{activeTrip ? 'Active trip is running' : 'No active trip'}</span>
            </div>
            <span className="admin-activate-btn">{selectedLocation?.status || 'Offline'}</span>
          </div>
          <div className="admin-preset-details">
            <p>Trip: {activeTrip?.tripId || 'No active trip'}</p>
            <p>Location: {selectedLocation ? `${selectedLocation.latitude.toFixed(5)}, ${selectedLocation.longitude.toFixed(5)}` : 'Not available'}</p>
            <p>Updated: {selectedLocation?.receivedAt ? new Date(selectedLocation.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Not available'}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

function ScreenHeading({ title, subtitle }) {
  return (
    <>
      <h2 className="admin-screen-title">{title}</h2>
      <p className="admin-screen-sub">{subtitle}</p>
    </>
  )
}

function ShiftTabs({ value, onChange }) {
  return (
    <div className="admin-shift-tabs" role="tablist" aria-label="Shift selector">
      {shifts.map((shift) => (
        <button className={value === shift.id ? 'active' : ''} type="button" key={shift.id} onClick={() => onChange(shift.id)}>
          <strong>{shift.shortLabel}</strong>
          <span>{shift.copy}</span>
        </button>
      ))}
    </div>
  )
}

function AdminState({ icon, title, subtitle, tone = 'normal' }) {
  return (
    <div className={`admin-empty-state ${tone === 'error' ? 'admin-error-state' : ''}`}>
      {icon}
      <p>{title}</p>
      {subtitle && <span>{subtitle}</span>}
    </div>
  )
}

function AdminNavButton({ active, icon, label, onClick }) {
  return (
    <button className={`admin-nav-item ${active ? 'active' : ''}`} type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

function schedulesToTimes(schedules) {
  return schedules.reduce((result, schedule) => {
    return {
      ...result,
      [schedule.shift]: {
        ...(result[schedule.shift] || {}),
        [schedule.busId]: schedule.startTime || '',
      },
    }
  }, {})
}

function adminMapBus(busId, location) {
  if (!location) {
    return { busId, lat: null, lng: null, status: 'OFFLINE', speedKmh: 0, updatedAt: null }
  }

  return {
    busId,
    lat: Number(location.latitude),
    lng: Number(location.longitude),
    status: location.status,
    speedKmh: Math.round((Number(location.speedMetersPerSecond) || 0) * 3.6),
    updatedAt: location.receivedAt ? Date.parse(location.receivedAt) : null,
  }
}

function busLabel(busOrId) {
  const busId = typeof busOrId === 'string' ? busOrId : busOrId.busId
  return `BUS ${displayBusId(busId).padStart(2, '0')}`
}

function driverLabel(driverId, drivers) {
  return drivers.find((driver) => driver.driverId === driverId)?.displayName || driverId
}

function displayBusId(busId) {
  return String(busId || '').replace(/^bus[_-]/i, '')
}

function shiftLabel(shift) {
  return shifts.find((candidate) => candidate.id === shift)?.shortLabel || shift
}

function shiftCopy(shift) {
  return shifts.find((candidate) => candidate.id === shift)?.copy || ''
}

function matchButtonClass(id, selectedId, matches, key) {
  const classes = ['admin-match-btn']
  if (selectedId === id) classes.push('selected')
  if (matches.some((match) => match[key] === id)) classes.push('matched')
  return classes.join(' ')
}

function matchLineY(items, id) {
  const index = Math.max(0, items.findIndex((item) => (item.busId || item.driverId) === id))
  return 58 + index * 72
}
