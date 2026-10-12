import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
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
  RotateCcw,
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
import { translations } from './adminTranslations'

const AdminLiveRouteMap = lazy(() =>
  import('./LiveRouteMap').then((module) => ({ default: module.LiveRouteMap })),
)

const shifts = ['MORNING', 'EVENING']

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
  const [hasLoaded, setHasLoaded] = useState(false)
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
  const dismissFeedback = useCallback(() => { setError(''); setNotice('') }, [])

  const refreshDashboard = useCallback(async ({ preserveScheduleDrafts = false } = {}) => {
    setError('')
    try {
      const nextDashboard = await loadAdminDashboard()
      setDashboard({ ...emptyDashboard, ...nextDashboard })
      setScheduleWindows((current) => preserveScheduleDrafts && Object.keys(current).length
        ? current : schedulesToWindows(nextDashboard.schedules || []))
      setTrackBusId((current) => current || nextDashboard.buses?.[0]?.busId || '')
      if (canManageUsers) {
        const [nextUsers, nextWhitelist] = await Promise.all([
          loadAdminUsers(userRoleFilter),
          loadStudentWhitelist(),
        ])
        setUsers(nextUsers)
        setWhitelist(nextWhitelist)
      }
      setHasLoaded(true)
    } catch (loadError) {
      console.warn('BusBuddy admin data failed to load', loadError)
      setError(language === 'hi' ? t.loadFailed : userFriendlyErrorMessage(loadError, t.loadFailed))
      throw loadError
    } finally {
      setLoading(false)
    }
  }, [canManageUsers, userRoleFilter, language, t])

  useEffect(() => {
    refreshDashboard({ preserveScheduleDrafts: true }).catch(() => {})
  }, [refreshDashboard])

  const visiblePresets = useMemo(() => {
    return dashboard.presets.filter((preset) => preset.shift === assignmentShift)
  }, [dashboard.presets, assignmentShift])
  const tracker = useBusTracker(null, trackBusId, { enabled: activeScreen === 'track' && Boolean(session) })
  const selectedLocation = Number.isFinite(tracker.bus.lat) ? {
    latitude: tracker.bus.lat, longitude: tracker.bus.lng, status: tracker.bus.status,
    receivedAt: tracker.bus.updatedAt,
  } : null
  const activeTrip = dashboard.trips.find((trip) => trip.busId === trackBusId && trip.status === 'ACTIVE')
  const adminInitial = session?.user?.email?.[0]?.toUpperCase() || 'A'

  const runAdminAction = async (action, successMessage, options) => {
    setSaving(true)
    setNotice('')
    setError('')
    try {
      await action()
      try {
        await refreshDashboard(options)
        setNotice(successMessage)
      } catch {
        setError(t.savedRefreshFailed)
      }
    } catch (actionError) {
      console.warn('BusBuddy admin action failed', actionError)
      setError(language === 'hi' ? t.actionFailed : userFriendlyErrorMessage(actionError, t.actionFailed))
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
    t.scheduleSaved(shiftLabel(scheduleShift, t)),
  )

  const resetSchedule = (busId) => runAdminAction(async () => {
    await saveAdminSchedules(scheduleShift, [{ busId, startTime: null, endTime: null }])
    setScheduleWindows((current) => ({
      ...current,
      [scheduleShift]: { ...current[scheduleShift], [busId]: { startTime: '', endTime: '' } },
    }))
  }, t.scheduleReset(busLabel(busId), shiftLabel(scheduleShift, t)), { preserveScheduleDrafts: true })

  const addBus = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      await createAdminBus(busForm)
      setBusForm({ displayNumber: '', displayName: '' })
    }, t.busCreated)
  }

  const addDriver = (event) => {
    event.preventDefault()
    runAdminAction(async () => {
      await createAdminDriver(driverForm)
      setDriverForm({ displayName: '', email: '', password: '' })
    }, t.driverCreated)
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
    setPresetName(t.defaultPresetName(shiftLabel(assignmentShift, t), visiblePresets.length + 1))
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
    }, editingPresetId ? t.presetUpdated : t.presetSaved)
  }

  const activatePreset = (presetId) => {
    runAdminAction(
      () => activateAssignmentPreset(presetId),
      t.presetActivated,
    )
  }

  const deletePreset = (presetId) => {
    runAdminAction(
      () => deleteAssignmentPreset(presetId),
      t.presetDeleted,
    )
  }

  return (
    <main className="admin-shell" lang={language === 'hi' ? 'hi-IN' : 'en'}>
      <header className="admin-top-bar">
        <div className="admin-greeting">
          <h1>BusBuddy</h1>
          <p>{t.adminControl}</p>
        </div>
        <div className="admin-header-actions">
          <button className="admin-icon-button" type="button" aria-label={t.switchLanguage} title={t.switchLanguage} onClick={() => setLanguage((current) => current === 'en' ? 'hi' : 'en')}>
            <Languages size={18} />
          </button>
          <div className="admin-profile-action">{adminInitial}</div>
          <button className="admin-icon-button" type="button" aria-label={t.logout} title={t.logout} onClick={onLogout}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <section className="admin-main-content">
        {loading ? (
          <AdminState icon={<RefreshCw className="spin" size={22} />} title={t.loading} />
        ) : !hasLoaded ? (
          <button className="admin-btn-outline" type="button" onClick={() => refreshDashboard().catch(() => {})}>{t.tryAgain}</button>
        ) : (
          <>
            {activeScreen === 'schedule' && (
              <ScheduleScreen
                buses={dashboard.buses}
                shift={scheduleShift}
                windows={scheduleWindows}
                saving={saving}
                onShiftChange={setScheduleShift}
                onWindowChange={setScheduleWindows}
                onSave={saveSchedule}
                onReset={resetSchedule}
                t={t}
              />
            )}
            {activeScreen === 'assign' && (
              <AssignScreen
                buses={dashboard.buses}
                drivers={dashboard.drivers}
                shift={assignmentShift}
                presets={visiblePresets}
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
      <AdminFeedback
        message={saving ? t.saving : error || notice}
        tone={saving ? 'pending' : error ? 'error' : 'success'}
        dismissLabel={t.dismiss}
        language={language}
        onDismiss={dismissFeedback}
      />
    </main>
  )
}

function ScheduleScreen({ buses, shift, windows, saving, onShiftChange, onWindowChange, onSave, onReset, t }) {
  return (
    <div className="admin-screen admin-schedule-screen active">
      <ScreenHeading title={t.scheduleTitle} subtitle={t.scheduleSubtitle} />
      <ShiftTabs value={shift} onChange={onShiftChange} disabled={saving} t={t} />

      <div className="admin-schedule-grid">
        {buses.map((bus) => (
          <div className="admin-metric-card admin-window-card" key={bus.busId}>
            <div className="admin-schedule-bus">
              <span>
                <strong className="admin-bus-id">{busLabel(bus)}</strong>
                <small>{shiftCopy(shift, t)}</small>
              </span>
              <button
                className="admin-reset-time"
                type="button"
                onClick={() => onReset(bus.busId)}
                disabled={saving || !(windows[shift]?.[bus.busId]?.startTime || windows[shift]?.[bus.busId]?.endTime)}
                aria-label={t.resetBusTime(busLabel(bus))}
                title={t.resetTime}
              >
                <RotateCcw size={16} /> {t.resetTime}
              </button>
            </div>
            <div className="admin-time-pair">
              <label>
                {t.start}
                <input
                  type="time"
                  className="admin-native-input"
                  disabled={saving}
                  value={windows[shift]?.[bus.busId]?.startTime || ''}
                  onChange={(event) => onWindowChange((current) => updateWindow(current, shift, bus.busId, 'startTime', event.target.value))}
                />
              </label>
              <label>
                {t.end}
                <input
                  type="time"
                  className="admin-native-input"
                  disabled={saving}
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
        {t.saveShiftSchedule(shiftLabel(shift, t))}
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
      <ShiftTabs value={props.shift} onChange={props.onShiftChange} disabled={props.saving} t={props.t} />

      {props.presets.length === 0 ? (
        <AdminState title={props.t.noPresets(shiftLabel(props.shift, props.t))} />
      ) : (
        props.presets.map((preset) => (
          <div className={`admin-preset-card ${preset.active ? 'active-preset' : ''}`} key={preset.presetId}>
            <div className="admin-preset-header">
              <div>
                <div className="admin-preset-title">{preset.name}</div>
                <span>{props.t.assignmentCount(preset.matches.length)}</span>
              </div>
              <span className={`admin-preset-status ${preset.active ? 'is-active' : ''}`}>
                {preset.active && <CheckCircle2 size={16} />}
                {preset.active ? props.t.activePreset : props.t.savedPreset}
              </span>
            </div>
            <div className="admin-preset-details">
              {preset.matches.map((match) => (
                <p key={`${preset.presetId}-${match.busId}`}>
                  {busLabel(match.busId)} {'->'} {driverLabel(match.driverId, props.drivers)}
                </p>
              ))}
            </div>
            <div className="admin-preset-actions">
              <button className="admin-activate-btn" type="button" onClick={() => props.onActivatePreset(preset.presetId)} disabled={props.saving}>
                {preset.active ? <RefreshCw size={16} /> : <CheckCircle2 size={16} />}
                {preset.active ? props.t.reapplyPreset : props.t.setActive}
              </button>
              <button className="admin-icon-inline" type="button" onClick={() => props.onEditPreset(preset)} disabled={props.saving || preset.active} aria-label={`${props.t.editPreset}: ${preset.name}`} title={preset.active ? props.t.activePresetLocked : props.t.editPreset}>
                <Pencil size={16} />
              </button>
              <button className="admin-danger-icon admin-icon-inline" type="button" onClick={() => props.onDeletePreset(preset.presetId)} disabled={props.saving || preset.active} aria-label={`${props.t.deletePreset}: ${preset.name}`} title={preset.active ? props.t.activePresetLocked : props.t.deletePreset}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))
      )}

      <button className="admin-btn-primary" type="button" onClick={props.onOpenMatchMaker} disabled={props.saving}>
        <Plus size={18} />
        {props.t.createShiftPreset(shiftLabel(props.shift, props.t))}
      </button>
    </div>
  )
}

function CreateBusCard({ form, onChange, onSubmit, saving, t }) {
  return (
    <form className="admin-form-card" onSubmit={onSubmit}>
      <h3><BusFront size={18} /> {t.newBus}</h3>
      <label>
        {t.busNumber}
        <input value={form.displayNumber} onChange={(event) => onChange((current) => ({ ...current, displayNumber: event.target.value }))} placeholder="14" required />
      </label>
      <label>
        {t.displayName}
        <input value={form.displayName} onChange={(event) => onChange((current) => ({ ...current, displayName: event.target.value }))} placeholder="Bus 14" />
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <Plus size={16} />
        {t.addBus}
      </button>
    </form>
  )
}

function CreateDriverCard({ form, onChange, onSubmit, saving, t }) {
  return (
    <form className="admin-form-card" onSubmit={onSubmit}>
      <h3><UserPlus size={18} /> {t.newDriver}</h3>
      <label>
        {t.driverName}
        <input value={form.displayName} onChange={(event) => onChange((current) => ({ ...current, displayName: event.target.value }))} placeholder={t.driverName} required />
      </label>
      <label>
        {t.loginEmail}
        <input type="email" value={form.email} onChange={(event) => onChange((current) => ({ ...current, email: event.target.value }))} placeholder="driver@college.edu" required />
      </label>
      <label>
        {t.password}
        <div className="admin-password-row">
          <input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))} placeholder={t.minimumPassword} required />
          <button type="button" aria-label={t.generatePassword} title={t.generatePassword} onClick={() => onChange((current) => ({ ...current, password: generateInitialPassword() }))}>
            <KeyRound size={15} />
          </button>
        </div>
      </label>
      <button className="admin-btn-outline" type="submit" disabled={saving}>
        <UserPlus size={16} />
        {t.addDriver}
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
        <CreateBusCard form={busForm} onChange={onBusFormChange} onSubmit={onCreateBus} saving={saving} t={t} />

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
            {t.email}
            <input type="email" value={adminForm.email} onChange={(event) => onAdminFormChange((current) => ({ ...current, email: event.target.value }))} required />
          </label>
          <label>
            {t.role}
            <select value={adminForm.role} onChange={(event) => onAdminFormChange((current) => ({ ...current, role: event.target.value }))}>
              <option value="SUB_ADMIN">{t.subAdmin}</option>
              <option value="SUPER_ADMIN">{t.superAdmin}</option>
            </select>
          </label>
          <label>
            {t.initialPassword}
            <div className="admin-password-row">
              <input type="password" minLength={8} autoComplete="new-password" value={adminForm.password} onChange={(event) => onAdminFormChange((current) => ({ ...current, password: event.target.value }))} required />
              <button type="button" aria-label={t.generatePassword} title={t.generatePassword} onClick={() => onAdminFormChange((current) => ({ ...current, password: generateInitialPassword() }))}>
                <KeyRound size={15} />
              </button>
            </div>
          </label>
          <button className="admin-btn-outline" type="submit" disabled={saving}>
            <UserPlus size={16} />
            {t.create}
          </button>
        </form>

        <CreateDriverCard form={driverForm} onChange={onDriverFormChange} onSubmit={onCreateDriver} saving={saving} t={t} />

        <form className="admin-form-card" onSubmit={onUploadWhitelist}>
          <h3><Users size={18} /> {t.studentWhitelist}</h3>
          <label>
            {t.whitelistEmails}
            <textarea value={whitelistText} onChange={(event) => onWhitelistTextChange(event.target.value)} placeholder="student1@college.edu&#10;student2@college.edu" />
          </label>
          <label>
            {t.uploadFile}
            <input type="file" accept=".csv,.txt,.xlsx,text/csv,text/plain" onChange={onWhitelistFile} />
          </label>
          <button className="admin-btn-outline" type="submit" disabled={saving || extractEmails(whitelistText).length === 0}>
            <Plus size={16} />
            {t.uploadWhitelist}
          </button>
          <span className="admin-mini-copy">{t.approvedEmails(whitelist.length)}</span>
        </form>
      </div>

      <div className="admin-filter-bar">
        <select className="admin-native-input" value={roleFilter} onChange={(event) => onRoleFilterChange(event.target.value)}>
          <option value="ALL">{t.allRoles}</option>
          <option value="SUPER_ADMIN">{t.superAdmin}</option>
          <option value="SUB_ADMIN">{t.subAdmin}</option>
          <option value="DRIVER">{t.drivers}</option>
          <option value="STUDENT">{t.students}</option>
        </select>
      </div>

      <div className="admin-user-table">
        {users.map((user) => (
          <article className="admin-user-row" key={user.userId}>
            <div>
              <strong>{user.email}</strong>
              <span>{roleLabel(user.role, t)} / {t[normalizedStatus(user)]}</span>
            </div>
            {user.userId === currentUserId ? (
              <div className="admin-user-actions">
                <span className="admin-current-account">{t.currentAccount}</span>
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
                      {t[status]}
                    </button>
                  )
                })}
                <button className="admin-danger-icon" type="button" onClick={() => onDeleteUser(user.userId)} disabled={saving} aria-label={`${t.deleteUser}: ${user.email}`} title={t.deleteUser}>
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
        {t.studentName}
        <input value={form.name} onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} placeholder={t.studentName} required />
      </label>
      <label>
        {t.loginEmail}
        <input type="email" value={form.email} onChange={(event) => onChange((current) => ({ ...current, email: event.target.value }))} placeholder="student@college.edu" required />
      </label>
      <label>
        {t.studentCode}
        <input value={form.studentCode} onChange={(event) => onChange((current) => ({ ...current, studentCode: event.target.value }))} placeholder={t.optional} />
      </label>
      <label>
        {t.primaryBus}
        <select value={form.busId} onChange={(event) => onChange((current) => ({ ...current, busId: event.target.value }))}>
          <option value="">{t.noBus}</option>
          {buses.map((bus) => (
            <option key={bus.busId} value={bus.busId}>
              {busLabel(bus)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.initialPassword}
        <div className="admin-password-row">
          <input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))} placeholder={t.minimumPassword} required />
          <button type="button" aria-label={t.generatePassword} title={t.generatePassword} onClick={() => onChange((current) => ({ ...current, password: generateInitialPassword() }))}>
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
  t,
}) {
  return (
    <div className="admin-screen admin-match-screen active">
      <ScreenHeading title={t.matchTitle(shiftLabel(shift, t), Boolean(editingPresetId))} subtitle={t.matchSubtitle} />

      <label className="admin-preset-name">
        {t.presetName}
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
            <div className="admin-col-header">{t.buses}</div>
            {buses.map((bus) => (
              <button
                className={matchButtonClass(bus.busId, selectedBusId, matches, 'busId')}
                type="button"
                key={bus.busId}
                onClick={() => onChooseBus(bus.busId)}
                disabled={saving}
              >
                {busLabel(bus)}
              </button>
            ))}
          </div>
          <div className="admin-match-summary" aria-label={t.selectedAssignments}>
            {matches.length === 0 ? (
              <span>{t.noLinks}</span>
            ) : matches.map((match) => (
              <button type="button" key={`${match.busId}-${match.driverId}`} onClick={() => onRemoveMatch(match)} disabled={saving}>
                <CheckCircle2 size={14} />
                {displayBusId(match.busId)} / {driverLabel(match.driverId, drivers)}
                <X size={14} />
              </button>
            ))}
          </div>
          <div className="admin-match-col">
            <div className="admin-col-header">{t.drivers}</div>
            {drivers.map((driver) => (
              <button
                className={matchButtonClass(driver.driverId, selectedDriverId, matches, 'driverId')}
                type="button"
                key={driver.driverId}
                onClick={() => onChooseDriver(driver.driverId)}
                disabled={saving}
              >
                {driver.displayName}
              </button>
            ))}
          </div>
        </div>
      </div>

      <button className="admin-btn-primary admin-btn-dark" type="button" onClick={onSavePreset} disabled={saving || matches.length === 0 || !presetName.trim()}>
        {saving ? <RefreshCw className="spin" size={18} /> : <Save size={18} />}
        {editingPresetId ? t.saveChanges : t.saveConfiguration}
      </button>
      <button className="admin-btn-outline" type="button" onClick={onCloseMatchMaker} disabled={saving}>
        {t.cancel}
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
              <span>{activeTrip ? t.activeTrip : t.noActiveTrip}</span>
            </div>
            <span className="admin-activate-btn">{t[selectedLocation?.status || 'OFFLINE'] || selectedLocation?.status}</span>
          </div>
          <div className="admin-preset-details">
            <p>{t.trip}: {activeTrip?.tripId || t.noActiveTrip}</p>
            <p>{t.location}: {selectedLocation ? `${selectedLocation.latitude.toFixed(5)}, ${selectedLocation.longitude.toFixed(5)}` : t.unavailable}</p>
            <p>{t.updated}: {selectedLocation?.receivedAt ? new Date(selectedLocation.receivedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : t.unavailable}</p>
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

function ShiftTabs({ value, onChange, disabled, t }) {
  return (
    <div className="admin-shift-tabs" role="tablist" aria-label={t.shiftSelector}>
      {shifts.map((shift) => (
        <button className={value === shift ? 'active' : ''} role="tab" aria-selected={value === shift} type="button" key={shift} onClick={() => onChange(shift)} disabled={disabled}>
          <strong>{shiftLabel(shift, t)}</strong>
          <span>{shiftCopy(shift, t)}</span>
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

function AdminFeedback({ message, tone, dismissLabel, language, onDismiss }) {
  useEffect(() => {
    if (!message || tone !== 'success') return
    const timeout = window.setTimeout(onDismiss, 7000)
    return () => window.clearTimeout(timeout)
  }, [message, tone, onDismiss])

  return createPortal(
    <div className="admin-feedback-region" lang={language === 'hi' ? 'hi-IN' : 'en'}>
      {message && (
        <div className={`admin-feedback ${tone}`} role={tone === 'error' ? 'alert' : 'status'} aria-atomic="true">
          {tone === 'pending' ? <RefreshCw className="spin" size={20} /> : tone === 'success' ? <CheckCircle2 size={20} /> : <Ban size={20} />}
          <p>{message}</p>
          {tone !== 'pending' && (
            <button type="button" onClick={onDismiss} aria-label={dismissLabel} title={dismissLabel}><X size={18} /></button>
          )}
        </div>
      )}
    </div>,
    document.body,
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

function shiftLabel(shift, t = translations.en) {
  return shift === 'MORNING' ? t.morning : t.evening
}

function roleLabel(role, t) {
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return t.superAdmin
  if (role === 'SUB_ADMIN') return t.subAdmin
  if (role === 'DRIVER') return t.driver
  if (role === 'STUDENT') return t.student
  return role
}

function normalizedStatus(user) {
  return user.status === 'ACTIVE' && user.active !== false ? 'ACTIVE' : 'BANNED'
}

function shiftCopy(shift, t) {
  return shift === 'MORNING' ? t.comingToCollege : t.goingHome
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
