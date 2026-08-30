import { useEffect, useMemo, useState } from 'react'
import { Clock3, Link2, LocateFixed, LogOut, MapPin, RefreshCw } from 'lucide-react'
import { loadAdminDashboard } from '../services/api'
import './admin.css'

const defaultScheduleTimes = {
  bus_9: '07:30',
  bus_10: '07:40',
  bus_11: '07:30',
  bus_12: '07:40',
  bus_13: '07:50',
}

export function AdminPanel({ session, onLogout }) {
  const [activeScreen, setActiveScreen] = useState('schedule')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dashboard, setDashboard] = useState(emptyDashboard)
  const [scheduleTimes, setScheduleTimes] = useState(defaultScheduleTimes)
  const [notice, setNotice] = useState('')
  const [showMatchMaker, setShowMatchMaker] = useState(false)
  const [selectedBusId, setSelectedBusId] = useState('')
  const [selectedDriverId, setSelectedDriverId] = useState('')
  const [matches, setMatches] = useState([])
  const [presets, setPresets] = useState([])
  const [trackBusId, setTrackBusId] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')
      try {
        const nextDashboard = await loadAdminDashboard()
        if (cancelled) return
        setDashboard(nextDashboard)
        setTrackBusId(nextDashboard.buses[0]?.busId || '')
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || 'Admin data could not be loaded.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [])

  const activeAssignments = useMemo(() => {
    return dashboard.assignments.filter((assignment) => assignment.active)
  }, [dashboard.assignments])

  const selectedLocation = dashboard.locations.find((location) => location.busId === trackBusId)
  const activeTrip = dashboard.trips.find((trip) => trip.busId === trackBusId && trip.status === 'ACTIVE')
  const adminInitial = session?.user?.email?.[0]?.toUpperCase() || 'A'

  const openMatchMaker = () => {
    setNotice('')
    setShowMatchMaker(true)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
  }

  const closeMatchMaker = () => {
    setShowMatchMaker(false)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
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

  const savePreset = () => {
    if (matches.length === 0) {
      setNotice('Connect at least one bus and driver before saving a preset draft.')
      return
    }

    setPresets((current) => [
      ...current,
      {
        id: `preset-${Date.now()}`,
        name: `Morning Configuration ${String(current.length + 1).padStart(2, '0')}`,
        matches,
        active: false,
      },
    ])
    setNotice('Preset saved as a local draft. Backend assignment creation is not available yet.')
    closeMatchMaker()
  }

  const activatePreset = (presetId) => {
    setPresets((current) => current.map((preset) => ({ ...preset, active: preset.id === presetId })))
    setNotice('Preset marked active in this Admin view. Backend assignment activation is not available yet.')
  }

  const saveSchedule = () => {
    setNotice('Schedule editing is ready in the UI, but no backend schedule-save API exists yet.')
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
          <div className="admin-empty-state">
            <RefreshCw className="spin" size={22} />
            <p>Loading Admin Control</p>
          </div>
        ) : error ? (
          <div className="admin-empty-state admin-error-state">
            <p>{error}</p>
          </div>
        ) : (
          <>
            {notice && <p className="admin-notice">{notice}</p>}
            {activeScreen === 'schedule' && (
              <ScheduleScreen buses={dashboard.buses} times={scheduleTimes} onChange={setScheduleTimes} onSave={saveSchedule} />
            )}
            {activeScreen === 'assign' && (
              <AssignScreen
                buses={dashboard.buses}
                drivers={dashboard.drivers}
                activeAssignments={activeAssignments}
                presets={presets}
                showMatchMaker={showMatchMaker}
                selectedBusId={selectedBusId}
                selectedDriverId={selectedDriverId}
                matches={matches}
                onOpenMatchMaker={openMatchMaker}
                onCloseMatchMaker={closeMatchMaker}
                onChooseBus={chooseBus}
                onChooseDriver={chooseDriver}
                onSavePreset={savePreset}
                onActivatePreset={activatePreset}
              />
            )}
            {activeScreen === 'track' && (
              <TrackScreen
                buses={dashboard.buses}
                locations={dashboard.locations}
                selectedBusId={trackBusId}
                activeTrip={activeTrip}
                selectedLocation={selectedLocation}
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

function ScheduleScreen({ buses, times, onChange, onSave }) {
  return (
    <div className="admin-screen admin-schedule-screen active">
      <h2 className="admin-screen-title">Schedule Time</h2>
      <p className="admin-screen-sub">Set auto-start times for the entire fleet.</p>

      <div className="admin-schedule-grid">
        {buses.map((bus) => (
          <label className="admin-metric-card" key={bus.busId}>
            <span className="admin-bus-id">{busLabel(bus)}</span>
            <input
              type="time"
              className="admin-native-input"
              value={times[bus.busId] || ''}
              onChange={(event) => onChange((current) => ({ ...current, [bus.busId]: event.target.value }))}
            />
          </label>
        ))}
      </div>

      <button className="admin-btn-primary" type="button" onClick={onSave}>
        Save Schedule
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
      <h2 className="admin-screen-title">Driver Presets</h2>
      <p className="admin-screen-sub">Load or create driver assignments.</p>

      {props.activeAssignments.length > 0 && (
        <div className="admin-preset-card active-preset">
          <div className="admin-preset-header">
            <div className="admin-preset-title">Current Backend Assignments</div>
            <span className="admin-activate-btn">Active</span>
          </div>
          <div className="admin-preset-details">
            {props.activeAssignments.map((assignment) => (
              <p key={`${assignment.driverId}-${assignment.busId}`}>
                {busLabel(assignment.busId)} {'->'} {driverLabel(assignment.driverId, props.drivers)}
              </p>
            ))}
          </div>
        </div>
      )}

      {props.presets.length === 0 && props.activeAssignments.length === 0 ? (
        <div className="admin-empty-state">
          <p>No Presets Found</p>
          <span>Create one to bind drivers to buses.</span>
        </div>
      ) : (
        props.presets.map((preset) => (
          <div className={`admin-preset-card ${preset.active ? 'active-preset' : ''}`} key={preset.id}>
            <div className="admin-preset-header">
              <div className="admin-preset-title">{preset.name}</div>
              <button className="admin-activate-btn" type="button" onClick={() => props.onActivatePreset(preset.id)}>
                {preset.active ? 'Active' : 'Set Active'}
              </button>
            </div>
            <div className="admin-preset-details">
              {preset.matches.map((match) => (
                <p key={`${preset.id}-${match.busId}`}>
                  {busLabel(match.busId)} {'->'} {driverLabel(match.driverId, props.drivers)}
                </p>
              ))}
            </div>
          </div>
        ))
      )}

      <button className="admin-btn-primary" type="button" onClick={props.onOpenMatchMaker}>
        + Create New Preset
      </button>
    </div>
  )
}

function MatchMaker({
  buses,
  drivers,
  selectedBusId,
  selectedDriverId,
  matches,
  onChooseBus,
  onChooseDriver,
  onSavePreset,
  onCloseMatchMaker,
}) {
  return (
    <div className="admin-screen admin-match-screen active">
      <h2 className="admin-screen-title">Link Drivers</h2>
      <p className="admin-screen-sub">Tap a bus, then tap a driver.</p>

      <div className="admin-match-arena">
        <svg className="admin-line-canvas" aria-hidden="true">
          {matches.map((match) => (
            <line
              key={`${match.busId}-${match.driverId}`}
              x1="38%"
              x2="62%"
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

      <button className="admin-btn-primary admin-btn-dark" type="button" onClick={onSavePreset}>
        Save Configuration
      </button>
      <button className="admin-btn-outline" type="button" onClick={onCloseMatchMaker}>
        Cancel
      </button>
    </div>
  )
}

function TrackScreen({ buses, selectedBusId, selectedLocation, activeTrip, onBusChange }) {
  return (
    <div className="admin-screen admin-track-screen active">
      <h2 className="admin-screen-title">Live Tracking</h2>
      <p className="admin-screen-sub">Monitor active routes.</p>

      <div className="admin-track-selector">
        <select className="admin-native-input" value={selectedBusId} onChange={(event) => onBusChange(event.target.value)}>
          {buses.map((bus) => (
            <option key={bus.busId} value={bus.busId}>{busLabel(bus)}</option>
          ))}
        </select>
      </div>

      <div className="admin-track-layout">
        <div className="admin-map-placeholder">
          <LocateFixed size={24} />
          <span>{selectedLocation ? `${selectedLocation.latitude.toFixed(5)}, ${selectedLocation.longitude.toFixed(5)}` : 'No live location yet'}</span>
        </div>

        <div className="admin-preset-card admin-track-card">
          <div className="admin-preset-header">
            <div className="admin-preset-title">{busLabel(selectedBusId)}</div>
            <span className="admin-activate-btn">{activeTrip ? 'Active Trip' : 'Waiting'}</span>
          </div>
          <div className="admin-preset-details">
            <p>Trip: {activeTrip?.tripId || 'No active trip'}</p>
            <p>Status: {selectedLocation?.status || 'No location'}</p>
            <p>Updated: {selectedLocation?.receivedAt ? new Date(selectedLocation.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Not available'}</p>
          </div>
        </div>
      </div>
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

function matchButtonClass(id, selectedId, matches, key) {
  const classes = ['admin-match-btn']
  if (selectedId === id) classes.push('selected')
  if (matches.some((match) => match[key] === id)) classes.push('matched')
  return classes.join(' ')
}

function matchLineY(items, id) {
  const index = Math.max(0, items.findIndex((item) => (item.busId || item.driverId) === id))
  return 50 + index * 64
}

const emptyDashboard = {
  buses: [],
  drivers: [],
  assignments: [],
  routes: [],
  stops: [],
  trips: [],
  locations: [],
}
