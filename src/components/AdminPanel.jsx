import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  BusFront,
  Ban,
  CheckCircle2,
  Clock3,
  KeyRound,
  Languages,
  Link2,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  activateAssignmentPreset,
  createAdminBus,
  createAdminDriver,
  createAdminStudent,
  createAdminUser,
  createAssignmentPreset,
  deleteAdminUser,
  deleteAssignmentPreset,
  isSuperAdminRole,
  loadAdminDashboard,
  loadAdminUsers,
  loadStudentWhitelist,
  resetAdminUserPassword as resetUserPasswordRequest,
  saveAdminSchedules,
  updateAssignmentPreset,
  updateAdminUserStatus as updateUserStatusRequest,
  uploadStudentWhitelist,
  userFriendlyErrorMessage,
} from '../services/api'
import './admin.css'
import { useBusTracker } from '../hooks/useBusTracker'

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
  const [language, setLanguage] = useState('en')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dashboard, setDashboard] = useState(emptyDashboard)
  const [scheduleShift, setScheduleShift] = useState('MORNING')
  const [assignmentShift, setAssignmentShift] = useState('MORNING')
  const [scheduleWindows, setScheduleWindows] = useState({})
  const [showMatchMaker, setShowMatchMaker] = useState(false)
  const [selectedBusId, setSelectedBusId] = useState('')
  const [selectedDriverId, setSelectedDriverId] = useState('')
  const [matches, setMatches] = useState([])
  const [presetName, setPresetName] = useState('')
  const [editingPresetId, setEditingPresetId] = useState('')
  const [trackBusId, setTrackBusId] = useState('')
  const [busForm, setBusForm] = useState({ displayNumber: '', displayName: '' })
  const [driverForm, setDriverForm] = useState({ displayName: '', email: '', password: '' })
  const [studentForm, setStudentForm] = useState({ name: '', email: '', password: '', studentCode: '', busId: '' })
  const [users, setUsers] = useState([])
  const [whitelist, setWhitelist] = useState([])
  const [userRoleFilter, setUserRoleFilter] = useState('ALL')
  const [adminUserForm, setAdminUserForm] = useState({ email: '', password: '', role: 'SUB_ADMIN' })
  const [whitelistText, setWhitelistText] = useState('')
  const canManageUsers = isSuperAdminRole(session?.user?.role)
  const t = translations[language]

  const refreshDashboard = useCallback(async () => {
    setError('')
    try {
      const nextDashboard = await loadAdminDashboard()
      setDashboard({ ...emptyDashboard, ...nextDashboard })
      setScheduleWindows(schedulesToWindows(nextDashboard.schedules || []))
      setTrackBusId((current) => current || nextDashboard.buses?.[0]?.busId || '')
      if (canManageUsers) {
        const [nextUsers, nextWhitelist] = await Promise.all([
          loadAdminUsers(userRoleFilter),
          loadStudentWhitelist(),
        ])
        setUsers(nextUsers)
        setWhitelist(nextWhitelist)
      }
    } catch (loadError) {
      console.warn('BusBuddy admin data failed to load', loadError)
      setError(userFriendlyErrorMessage(loadError, 'Admin data could not be loaded. Please try again.'))
    } finally {
      setLoading(false)
    }
  }, [canManageUsers, userRoleFilter])

  useEffect(() => {
    refreshDashboard()
  }, [refreshDashboard])

  const visiblePresets = useMemo(() => {
    return dashboard.presets.filter((preset) => preset.shift === assignmentShift)
  }, [dashboard.presets, assignmentShift])
  const visibleAssignments = useMemo(() => {
    return dashboard.assignments.filter((assignment) => (assignment.shift || 'MORNING') === assignmentShift && assignment.active)
  }, [dashboard.assignments, assignmentShift])
  const tracker = useBusTracker(null, trackBusId, { enabled: activeScreen === 'track' && Boolean(session) })
  const selectedLocation = Number.isFinite(tracker.bus.lat) ? {
    latitude: tracker.bus.lat, longitude: tracker.bus.lng, status: tracker.bus.status,
    receivedAt: tracker.bus.updatedAt,
  } : null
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
      console.warn('BusBuddy admin action failed', actionError)
      setError(userFriendlyErrorMessage(actionError, 'Admin action failed. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  const saveSchedule = () => runAdminAction(
    () => saveAdminSchedules(scheduleShift, dashboard.buses.map((bus) => ({
      busId: bus.busId,
      startTime: scheduleWindows[scheduleShift]?.[bus.busId]?.startTime || null,
      endTime: scheduleWindows[scheduleShift]?.[bus.busId]?.endTime || null,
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

  const addAdminUser = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      await createAdminUser(adminUserForm)
      setAdminUserForm({ email: '', password: '', role: 'SUB_ADMIN' })
    }, t.adminCreated)
  }

  const addStudentUser = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      const selectedBus = dashboard.buses.find((bus) => bus.busId === studentForm.busId)
      await createAdminStudent({ ...studentForm, routeId: selectedBus?.routeId || 'ROUTE-CURRENT' })
      setStudentForm({ name: '', email: '', password: '', studentCode: '', busId: '' })
    }, t.studentCreated)
  }

  const updateUserStatus = (userId, status) => {
    runAdminAction(() => updateUserStatusRequest(userId, status), t.userUpdated)
  }

  const resetUserPassword = (event, userId) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const password = String(formData.get('password') || '')
    runAdminAction(() => resetUserPasswordRequest(userId, password), t.passwordReset)
    event.currentTarget.reset()
  }

  const deleteUser = (userId) => {
    runAdminAction(() => deleteAdminUser(userId), t.userDeleted)
  }

  const uploadWhitelist = (event) => {
    event.preventDefault()
    const emails = extractEmails(whitelistText)
    runAdminAction(async () => {
      await uploadStudentWhitelist(emails)
      setWhitelistText('')
    }, t.whitelistUpdated)
  }

  const uploadWhitelistFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const text = await readWhitelistFile(file)
    setWhitelistText((current) => [current, text].filter(Boolean).join('\n'))
    event.target.value = ''
  }

  const openMatchMaker = () => {
    setNotice('')
    setShowMatchMaker(true)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
    setPresetName(`${shiftLabel(assignmentShift)} Preset ${visiblePresets.length + 1}`)
    setEditingPresetId('')
  }

  const editPreset = (preset) => {
    setNotice('')
    setAssignmentShift(preset.shift)
    setShowMatchMaker(true)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches(preset.matches || [])
    setPresetName(preset.name)
    setEditingPresetId(preset.presetId)
  }

  const closeMatchMaker = () => {
    setShowMatchMaker(false)
    setSelectedBusId('')
    setSelectedDriverId('')
    setMatches([])
    setPresetName('')
    setEditingPresetId('')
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
      if (editingPresetId) {
        await updateAssignmentPreset(editingPresetId, { name: presetName, shift: assignmentShift, matches })
      } else {
        await createAssignmentPreset({ name: presetName, shift: assignmentShift, matches })
      }
      closeMatchMaker()
    }, `${shiftLabel(assignmentShift)} assignment preset ${editingPresetId ? 'updated' : 'saved'}.`)
  }

  const activatePreset = (presetId) => {
    runAdminAction(
      () => activateAssignmentPreset(presetId),
      'Preset activated. Buses missing from this preset are off for that shift.',
    )
  }

  const deletePreset = (presetId) => {
    runAdminAction(
      () => deleteAssignmentPreset(presetId),
      'Preset deleted.',
    )
  }

  return (
    <main className="admin-shell">
      <header className="admin-top-bar">
        <div className="admin-greeting">
          <h1>BusBuddy</h1>
          <p>{t.adminControl}</p>
        </div>
        <div className="admin-header-actions">
          <button className="admin-icon-button" type="button" aria-label="Toggle Hindi" onClick={() => setLanguage((current) => current === 'en' ? 'hi' : 'en')}>
            <Languages size={18} />
          </button>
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
                windows={scheduleWindows}
                saving={saving}
                onShiftChange={setScheduleShift}
                onWindowChange={setScheduleWindows}
                onSave={saveSchedule}
                t={t}
              />
            )}
            {activeScreen === 'assign' && (
              <AssignScreen
                buses={dashboard.buses}
                drivers={dashboard.drivers}
                shift={assignmentShift}
                presets={visiblePresets}
                activeAssignments={visibleAssignments}
                showMatchMaker={showMatchMaker}
                selectedBusId={selectedBusId}
                selectedDriverId={selectedDriverId}
                matches={matches}
                presetName={presetName}
                editingPresetId={editingPresetId}
                saving={saving}
                onShiftChange={setAssignmentShift}
                onOpenMatchMaker={openMatchMaker}
                onCloseMatchMaker={closeMatchMaker}
                onChooseBus={chooseBus}
                onChooseDriver={chooseDriver}
                onRemoveMatch={removeMatch}
                onPresetNameChange={setPresetName}
                onSavePreset={savePreset}
                onEditPreset={editPreset}
                onActivatePreset={activatePreset}
                onDeletePreset={deletePreset}
                t={t}
              />
            )}
            {activeScreen === 'track' && (
              <TrackScreen
                buses={dashboard.buses}
                selectedBusId={trackBusId}
                selectedLocation={selectedLocation}
                trackingState={tracker.trackingState}
                activeTrip={activeTrip}
                onBusChange={setTrackBusId}
                t={t}
              />
            )}
            {activeScreen === 'users' && canManageUsers && (
              <UserManagementScreen
                users={users}
                currentUserId={session?.user?.userId}
                whitelist={whitelist}
                roleFilter={userRoleFilter}
                adminForm={adminUserForm}
                busForm={busForm}
                driverForm={driverForm}
                studentForm={studentForm}
                buses={dashboard.buses}
                whitelistText={whitelistText}
                saving={saving}
                onRoleFilterChange={setUserRoleFilter}
                onAdminFormChange={setAdminUserForm}
                onBusFormChange={setBusForm}
                onDriverFormChange={setDriverForm}
                onStudentFormChange={setStudentForm}
                onCreateAdmin={addAdminUser}
                onCreateBus={addBus}
                onCreateDriver={addDriver}
                onCreateStudent={addStudentUser}
                onUpdateStatus={updateUserStatus}
                onDeleteUser={deleteUser}
                onResetPassword={resetUserPassword}
                onWhitelistTextChange={setWhitelistText}
                onWhitelistFile={uploadWhitelistFile}
                onUploadWhitelist={uploadWhitelist}
                t={t}
              />
            )}
          </>
        )}
      </section>

      <nav className="admin-bottom-nav" aria-label="Admin navigation">
        {canManageUsers && <AdminNavButton active={activeScreen === 'users'} icon={<Users size={22} />} label={t.users} onClick={() => setActiveScreen('users')} />}
        <AdminNavButton active={activeScreen === 'schedule'} icon={<Clock3 size={22} />} label={t.schedule} onClick={() => setActiveScreen('schedule')} />
        <AdminNavButton active={activeScreen === 'assign'} icon={<Link2 size={22} />} label={t.assign} onClick={() => setActiveScreen('assign')} />
        <AdminNavButton active={activeScreen === 'track'} icon={<MapPin size={22} />} label={t.track} onClick={() => setActiveScreen('track')} />
      </nav>
    </main>
  )
}

function ScheduleScreen({ buses, shift, windows, saving, onShiftChange, onWindowChange, onSave, t }) {
  return (
    <div className="admin-screen admin-schedule-screen active">
      <ScreenHeading title={t.scheduleTitle} subtitle={t.scheduleSubtitle} />
      <ShiftTabs value={shift} onChange={onShiftChange} />

      <div className="admin-schedule-grid">
        {buses.map((bus) => (
          <div className="admin-metric-card admin-window-card" key={bus.busId}>
            <span>
              <strong className="admin-bus-id">{busLabel(bus)}</strong>
              <small>{shiftCopy(shift)}</small>
            </span>
            <div className="admin-time-pair">
              <label>
                {t.start}
                <input
                  type="time"
                  className="admin-native-input"
                  value={windows[shift]?.[bus.busId]?.startTime || ''}
                  onChange={(event) => onWindowChange((current) => updateWindow(current, shift, bus.busId, 'startTime', event.target.value))}
                />
              </label>
              <label>
                {t.end}
                <input
                  type="time"
                  className="admin-native-input"
                  value={windows[shift]?.[bus.busId]?.endTime || ''}
                  onChange={(event) => onWindowChange((current) => updateWindow(current, shift, bus.busId, 'endTime', event.target.value))}
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      <button className="admin-btn-primary" type="button" onClick={onSave} disabled={saving}>
        {saving ? <RefreshCw className="spin" size={18} /> : <Save size={18} />}
        {t.save} {shiftLabel(shift)} {t.schedule}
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
      <ScreenHeading title={props.t.assignTitle} subtitle={props.t.assignSubtitle} />
      <ShiftTabs value={props.shift} onChange={props.onShiftChange} />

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
              <div className="admin-preset-actions">
                <button className="admin-activate-btn" type="button" onClick={() => props.onActivatePreset(preset.presetId)} disabled={props.saving || preset.active}>
                  {preset.active ? 'Active' : 'Set Active'}
                </button>
                <button className="admin-icon-inline" type="button" onClick={() => props.onEditPreset(preset)} disabled={props.saving || preset.active} aria-label={`Edit ${preset.name}`} title={preset.active ? 'Activate another preset before editing' : 'Edit preset'}>
                  <Pencil size={15} />
                </button>
                <button className="admin-danger-icon admin-icon-inline" type="button" onClick={() => props.onDeletePreset(preset.presetId)} disabled={props.saving || preset.active} aria-label={`Delete ${preset.name}`} title={preset.active ? 'Activate another preset before deleting' : 'Delete preset'}>
                  <Trash2 size={15} />
                </button>
              </div>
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
        <div className="admin-password-row">
          <input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))} placeholder="Minimum 8 characters" required />
          <button type="button" onClick={() => onChange((current) => ({ ...current, password: generateInitialPassword() }))}>
            <KeyRound size={15} />
          </button>
        </div>
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <UserPlus size={16} />
        Add Driver
      </button>
    </form>
  )
}

function UserManagementScreen({
  buses,
  users,
  currentUserId,
  whitelist,
  roleFilter,
  adminForm,
  busForm,
  driverForm,
  studentForm,
  whitelistText,
  saving,
  onRoleFilterChange,
  onAdminFormChange,
  onBusFormChange,
  onDriverFormChange,
  onStudentFormChange,
  onCreateAdmin,
  onCreateBus,
  onCreateDriver,
  onCreateStudent,
  onUpdateStatus,
  onDeleteUser,
  onResetPassword,
  onWhitelistTextChange,
  onWhitelistFile,
  onUploadWhitelist,
  t,
}) {
  return (
    <div className="admin-screen admin-users-screen active">
      <ScreenHeading title={t.userManagementTitle} subtitle={t.userManagementSubtitle} />

      <div className="admin-management-grid">
        <CreateBusCard form={busForm} onChange={onBusFormChange} onSubmit={onCreateBus} saving={saving} />

        <CreateStudentCard
          form={studentForm}
          buses={buses}
          onChange={onStudentFormChange}
          onSubmit={onCreateStudent}
          saving={saving}
          t={t}
        />

        <form className="admin-form-card" onSubmit={onCreateAdmin}>
          <h3><UserPlus size={18} /> {t.newAdmin}</h3>
          <label>
            Email
            <input type="email" value={adminForm.email} onChange={(event) => onAdminFormChange((current) => ({ ...current, email: event.target.value }))} required />
          </label>
          <label>
            Role
            <select value={adminForm.role} onChange={(event) => onAdminFormChange((current) => ({ ...current, role: event.target.value }))}>
              <option value="SUB_ADMIN">Sub-Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </label>
          <label>
            Initial password
            <div className="admin-password-row">
              <input type="password" minLength={8} autoComplete="new-password" value={adminForm.password} onChange={(event) => onAdminFormChange((current) => ({ ...current, password: event.target.value }))} required />
              <button type="button" onClick={() => onAdminFormChange((current) => ({ ...current, password: generateInitialPassword() }))}>
                <KeyRound size={15} />
              </button>
            </div>
          </label>
          <button className="admin-btn-outline" type="submit" disabled={saving}>
            <UserPlus size={16} />
            {t.create}
          </button>
        </form>

        <CreateDriverCard form={driverForm} onChange={onDriverFormChange} onSubmit={onCreateDriver} saving={saving} />

        <form className="admin-form-card" onSubmit={onUploadWhitelist}>
          <h3><Users size={18} /> {t.studentWhitelist}</h3>
          <label>
            CSV or Excel emails
            <textarea value={whitelistText} onChange={(event) => onWhitelistTextChange(event.target.value)} placeholder="student1@college.edu&#10;student2@college.edu" />
          </label>
          <label>
            Upload CSV/XLSX
            <input type="file" accept=".csv,.txt,.xlsx,text/csv,text/plain" onChange={onWhitelistFile} />
          </label>
          <button className="admin-btn-outline" type="submit" disabled={saving || extractEmails(whitelistText).length === 0}>
            <Plus size={16} />
            {t.uploadWhitelist}
          </button>
          <span className="admin-mini-copy">{whitelist.length} approved student email{whitelist.length === 1 ? '' : 's'}</span>
        </form>
      </div>

      <div className="admin-filter-bar">
        <select className="admin-native-input" value={roleFilter} onChange={(event) => onRoleFilterChange(event.target.value)}>
          <option value="ALL">{t.allRoles}</option>
          <option value="SUPER_ADMIN">Super Admins</option>
          <option value="SUB_ADMIN">Sub-Admins</option>
          <option value="DRIVER">Drivers</option>
          <option value="STUDENT">Students</option>
        </select>
      </div>

      <div className="admin-user-table">
        {users.map((user) => (
          <article className="admin-user-row" key={user.userId}>
            <div>
              <strong>{user.email}</strong>
              <span>{roleLabel(user.role)} / {statusLabel(user)}</span>
            </div>
            {user.userId === currentUserId ? (
              <div className="admin-user-actions">
                <span className="admin-current-account">Current account</span>
              </div>
            ) : (
              <div className="admin-user-actions">
                {['ACTIVE', 'BANNED'].map((status) => {
                  const selected = normalizedStatus(user) === status
                  return (
                    <button
                      className={`admin-status-toggle ${selected ? 'selected' : ''}`}
                      type="button"
                      key={status}
                      onClick={() => onUpdateStatus(user.userId, status)}
                      disabled={saving || selected}
                    >
                      {status}
                    </button>
                  )
                })}
                <button className="admin-danger-icon" type="button" onClick={() => onDeleteUser(user.userId)} disabled={saving} aria-label={`Delete ${user.email}`} title="Delete user">
                  <Trash2 size={16} />
                </button>
              </div>
            )}
            <form className="admin-reset-form" onSubmit={(event) => onResetPassword(event, user.userId)}>
              <input name="password" type="password" placeholder={t.newPassword} minLength={8} required />
              <button type="submit" disabled={saving}>
                <KeyRound size={15} />
                {t.reset}
              </button>
            </form>
          </article>
        ))}
        {users.length === 0 && <AdminState icon={<Ban size={22} />} title={t.noUsers} />}
      </div>
    </div>
  )
}

function CreateStudentCard({ form, buses, onChange, onSubmit, saving, t }) {
  return (
    <form className="admin-form-card" onSubmit={onSubmit}>
      <h3><UserPlus size={18} /> {t.newStudent}</h3>
      <label>
        Student name
        <input value={form.name} onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} placeholder="Student name" required />
      </label>
      <label>
        Login email
        <input type="email" value={form.email} onChange={(event) => onChange((current) => ({ ...current, email: event.target.value }))} placeholder="student@college.edu" required />
      </label>
      <label>
        Student code
        <input value={form.studentCode} onChange={(event) => onChange((current) => ({ ...current, studentCode: event.target.value }))} placeholder="Optional" />
      </label>
      <label>
        Primary bus
        <select value={form.busId} onChange={(event) => onChange((current) => ({ ...current, busId: event.target.value }))}>
          <option value="">No bus yet</option>
          {buses.map((bus) => (
            <option key={bus.busId} value={bus.busId}>
              {busLabel(bus)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Initial password
        <div className="admin-password-row">
          <input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))} placeholder="Minimum 8 characters" required />
          <button type="button" onClick={() => onChange((current) => ({ ...current, password: generateInitialPassword() }))}>
            <KeyRound size={15} />
          </button>
        </div>
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <UserPlus size={16} />
        {t.createStudent}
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
  editingPresetId,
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
      <ScreenHeading title={`${editingPresetId ? 'Edit' : 'Link'} ${shiftLabel(shift)} Drivers`} subtitle="Tap one bus and one driver. Each line becomes one shift assignment." />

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
        {editingPresetId ? 'Save Changes' : 'Save Configuration'}
      </button>
      <button className="admin-btn-outline" type="button" onClick={onCloseMatchMaker}>
        Cancel
      </button>
    </div>
  )
}

function TrackScreen({ buses, selectedBusId, selectedLocation, activeTrip, onBusChange, t, trackingState }) {
  const bus = adminMapBus(selectedBusId, selectedLocation)

  return (
    <div className="admin-screen admin-track-screen active">
      <ScreenHeading title={t.trackTitle} subtitle={t.trackSubtitle} />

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

function schedulesToWindows(schedules) {
  return schedules.reduce((result, schedule) => {
    return {
      ...result,
      [schedule.shift]: {
        ...(result[schedule.shift] || {}),
        [schedule.busId]: {
          startTime: schedule.startTime || '',
          endTime: schedule.endTime || '',
        },
      },
    }
  }, {})
}

function updateWindow(current, shift, busId, field, value) {
  return {
    ...current,
    [shift]: {
      ...(current[shift] || {}),
      [busId]: {
        ...(current[shift]?.[busId] || {}),
        [field]: value,
      },
    },
  }
}

function extractEmails(text) {
  return [...new Set(String(text || '')
    .split(/[\s,;]+/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))]
}

function generateInitialPassword() {
  const bytes = new Uint32Array(3)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    bytes.set(bytes.map(() => Math.floor(Math.random() * 36 ** 6)))
  }
  return `BusBuddy-${Array.from(bytes).map((value) => value.toString(36)).join('-')}`
}

async function readWhitelistFile(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) {
    const readXlsxFile = (await import('read-excel-file')).default
    const rows = await readXlsxFile(file)
    return rows.flat().join('\n')
  }
  return file.text()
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

function roleLabel(role) {
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return 'Super Admin'
  if (role === 'SUB_ADMIN') return 'Sub-Admin'
  if (role === 'DRIVER') return 'Driver'
  if (role === 'STUDENT') return 'Student'
  return role
}

function statusLabel(user) {
  return normalizedStatus(user)
}

function normalizedStatus(user) {
  return user.status === 'ACTIVE' && user.active !== false ? 'ACTIVE' : 'BANNED'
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

const translations = {
  en: {
    adminControl: 'Admin Control',
    users: 'Users',
    schedule: 'Schedule',
    assign: 'Assign',
    track: 'Track',
    scheduleTitle: 'Schedule Time',
    scheduleSubtitle: 'Set each shift independently with start and end tracking windows.',
    assignTitle: 'Driver Presets',
    assignSubtitle: 'Create separate driver to bus assignments for morning and evening shifts.',
    trackTitle: 'Live Tracking',
    trackSubtitle: 'Select a bus and monitor its latest location.',
    userManagementTitle: 'User Management',
    userManagementSubtitle: 'Create admins, manage accounts, and approve student registration emails.',
    start: 'Start',
    end: 'End',
    save: 'Save',
    newAdmin: 'New Admin',
    newStudent: 'New Student',
    studentWhitelist: 'Student Whitelist',
    uploadWhitelist: 'Upload Whitelist',
    allRoles: 'All roles',
    create: 'Create',
    createStudent: 'Create Student',
    reset: 'Reset',
    newPassword: 'New password',
    noUsers: 'No users found',
    adminCreated: 'Admin user created.',
    studentCreated: 'Student account created. Share the initial password with the student; they must change it on first login.',
    userUpdated: 'User account updated.',
    userDeleted: 'User deleted.',
    passwordReset: 'Initial password reset. Existing sessions are signed out; the user must change this password on next login.',
    whitelistUpdated: 'Student whitelist updated.',
  },
  hi: {
    adminControl: 'एडमिन नियंत्रण',
    users: 'यूजर',
    schedule: 'शेड्यूल',
    assign: 'असाइन',
    track: 'ट्रैक',
    scheduleTitle: 'शेड्यूल समय',
    scheduleSubtitle: 'हर शिफ्ट के लिए शुरू और खत्म होने का ट्रैकिंग समय सेट करें.',
    assignTitle: 'ड्राइवर प्रीसेट',
    assignSubtitle: 'सुबह और शाम के लिए अलग बस-ड्राइवर असाइनमेंट बनाएं.',
    trackTitle: 'लाइव ट्रैकिंग',
    trackSubtitle: 'बस चुनें और उसकी नई लोकेशन देखें.',
    userManagementTitle: 'यूजर मैनेजमेंट',
    userManagementSubtitle: 'एडमिन बनाएं, अकाउंट नियंत्रित करें, और छात्र ईमेल मंजूर करें.',
    start: 'शुरू',
    end: 'खत्म',
    save: 'सेव',
    newAdmin: 'नया एडमिन',
    newStudent: 'नया छात्र',
    studentWhitelist: 'छात्र व्हाइटलिस्ट',
    uploadWhitelist: 'व्हाइटलिस्ट अपलोड',
    allRoles: 'सभी रोल',
    create: 'बनाएं',
    createStudent: 'छात्र बनाएं',
    reset: 'रीसेट',
    newPassword: 'नया पासवर्ड',
    noUsers: 'कोई यूजर नहीं मिला',
    adminCreated: 'एडमिन यूजर बनाया गया.',
    studentCreated: 'छात्र अकाउंट बनाया गया. शुरुआती पासवर्ड छात्र को दें; पहली लॉगिन पर उसे बदलना होगा.',
    userUpdated: 'यूजर अकाउंट अपडेट हुआ.',
    userDeleted: 'यूजर हटा दिया गया.',
    passwordReset: 'शुरुआती पासवर्ड रीसेट हुआ. अगली लॉगिन पर नया पासवर्ड जरूरी है.',
    whitelistUpdated: 'छात्र व्हाइटलिस्ट अपडेट हुई.',
  },
}
