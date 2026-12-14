import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { apiRequest } from '../api.js'
import './DashboardPage.css'

function formatDate(date, options) {
  return new Intl.DateTimeFormat('en', options).format(date)
}

// Used until the super admin's saved configuration loads (or when that endpoint
// is unreachable), so the faculty forms are never empty.
const DEFAULT_REQUEST_FORM_FIELDS = {
  change: [
    { key: 'scheduleId', label: 'Assigned class or lab', type: 'class', required: true },
    { key: 'proposedChange', label: 'Requested change', type: 'textarea', required: true, placeholder: 'Describe the timetable change you need', maxLength: 1000 },
    { key: 'reason', label: 'Reason', type: 'textarea', required: true, placeholder: 'Explain why this change is needed', maxLength: 1000 },
  ],
  leave: [
    { key: 'leaveType', label: 'Leave type', type: 'select', required: true, options: ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Other'] },
    { key: 'startDate', label: 'From date', type: 'date', required: true },
    { key: 'endDate', label: 'To date', type: 'date', required: true },
    { key: 'reason', label: 'Reason', type: 'textarea', required: true, placeholder: 'Explain why you need this leave', maxLength: 1000 },
  ],
}

function requestFieldControl(field, { classes = [] } = {}) {
  const required = Boolean(field.required)
  const placeholder = field.placeholder || undefined
  switch (field.type) {
    case 'class':
      return (
        <select name={field.key} defaultValue={classes[0]?.id ?? ''} required={required} disabled={!classes.length}>
          {classes.map((item) => <option key={item.id} value={item.id}>{item.course} · {item.code} · {item.day} {item.start}</option>)}
        </select>
      )
    case 'select':
      return (
        <select name={field.key} defaultValue={field.options?.[0] ?? ''} required={required}>
          {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      )
    case 'textarea':
      return <textarea name={field.key} rows="2" maxLength={field.maxLength || 1000} placeholder={placeholder} required={required} />
    case 'checkbox':
      return <input type="checkbox" name={field.key} />
    default:
      return <input type={field.type || 'text'} name={field.key} placeholder={placeholder} maxLength={field.maxLength || undefined} required={required} />
  }
}

function readRequestPayload(formElement, fields) {
  const formData = new FormData(formElement)
  const payload = {}
  for (const field of fields) {
    if (field.type === 'checkbox') {
      payload[field.key] = formData.has(field.key)
      continue
    }
    const value = formData.get(field.key)
    if (value !== null && value !== '') payload[field.key] = value
  }
  return payload
}

function formatDayRange(startDate, endDate) {
  if (!startDate || !endDate) return ''
  const format = (value) => formatDate(new Date(`${value}T12:00:00`), { month: 'short', day: 'numeric', year: 'numeric' })
  return `${format(startDate)} – ${format(endDate)}`
}

function customFieldSummary(customFields) {
  if (!Array.isArray(customFields) || !customFields.length) return ''
  return customFields.map((entry) => `${entry.label}: ${entry.value}`).join(' · ')
}

// One colour per subject so the list is easier to read at a glance.
const SUBJECT_COLORS = [
  { color: '#2563eb', tint: 'rgba(37, 99, 235, 0.1)' },
  { color: '#0d9488', tint: 'rgba(13, 148, 136, 0.1)' },
  { color: '#d97706', tint: 'rgba(217, 119, 6, 0.12)' },
  { color: '#7c3aed', tint: 'rgba(124, 58, 237, 0.1)' },
  { color: '#db2777', tint: 'rgba(219, 39, 119, 0.1)' },
  { color: '#0891b2', tint: 'rgba(8, 145, 178, 0.1)' },
  { color: '#65a30d', tint: 'rgba(101, 163, 13, 0.14)' },
  { color: '#e11d48', tint: 'rgba(225, 29, 72, 0.1)' },
]

function subjectStyle(value) {
  const text = String(value || '')
  let hash = 0
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) % 9973
  return SUBJECT_COLORS[hash % SUBJECT_COLORS.length]
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function dayNameOf(date) {
  return DAY_NAMES[(date.getDay() + 6) % 7]
}

function isoDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// All calendar cells for one month, Monday first, with the blank days before
// and after the month so the grid always has full rows.
function buildMonthCells(monthStart) {
  const year = monthStart.getFullYear()
  const month = monthStart.getMonth()
  const lead = (new Date(year, month, 1, 12).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = []
  for (let index = 0; index < lead; index += 1) {
    cells.push({ date: new Date(year, month, 1 - lead + index, 12), outside: true })
  }
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
    cells.push({ date: new Date(year, month, dayNumber, 12), outside: false })
  }
  for (let trailing = 1; cells.length % 7 !== 0; trailing += 1) {
    cells.push({ date: new Date(year, month + 1, trailing, 12), outside: true })
  }
  return cells.map((cell) => ({ ...cell, key: isoDateKey(cell.date), dayName: dayNameOf(cell.date) }))
}

function DashboardStatusScreen({ session, onSignOut, roleLabel, message, onRetry }) {
  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <a className="dashboard-brand" href="#dashboard" aria-label="Timetable Allocation and Management home">
          <span className="dashboard-brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>Timetable Allocation<br />&amp; Management</span>
        </a>
        <div className="dashboard-account">
          <div className="account-copy">
            <span>{roleLabel} account</span>
            <strong>{session.identity}</strong>
          </div>
          <button className="sign-out-button" type="button" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <div className="dashboard-content" id="dashboard">
        {onRetry ? (
          <div className="dashboard-error" role="alert">
            <h1>Timetable unavailable</h1>
            <p>{message}</p>
            <button className="sign-out-button" type="button" onClick={onRetry}>Try again</button>
          </div>
        ) : (
          <div className="dashboard-loading">
            <p className="dashboard-loading-title">{message}</p>
            <div className="skeleton-stack" aria-hidden="true">
              <span className="skeleton-block" />
              <span className="skeleton-block" />
              <span className="skeleton-block" />
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function DashboardPage({ session, onSignOut }) {
  const [weekOffset, setWeekOffset] = useState(0)
  const [weekView, setWeekView] = useState('week')
  const [monthOffset, setMonthOffset] = useState(0)
  const [activeSection, setActiveSection] = useState('today')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Sidebar avatar shows the first letter of the signed-in person.
  const avatarInitial = (String(session?.name || session?.identity || '').trim().charAt(0) || 'U').toUpperCase()
  const [timetable, setTimetable] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [notificationError, setNotificationError] = useState('')
  const [changeRequests, setChangeRequests] = useState([])
  const [changeRequestError, setChangeRequestError] = useState('')
  const [changeRequestNotice, setChangeRequestNotice] = useState('')
  const [facultyWorkload, setFacultyWorkload] = useState(null)
  const [facultyWorkloadError, setFacultyWorkloadError] = useState('')
  const [submittingChangeRequest, setSubmittingChangeRequest] = useState(false)
  const [changeAction, setChangeAction] = useState('Reschedule')
  const [leaveRequests, setLeaveRequests] = useState([])
  const [leaveRequestError, setLeaveRequestError] = useState('')
  const [leaveRequestNotice, setLeaveRequestNotice] = useState('')
  const [submittingLeaveRequest, setSubmittingLeaveRequest] = useState(false)
  const [requestFormFields, setRequestFormFields] = useState(DEFAULT_REQUEST_FORM_FIELDS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedDetail, setSelectedDetail] = useState(null) // { type: 'day'|'class', data }
  const alertListRef = useRef(null)
  const [alertListOverflow, setAlertListOverflow] = useState(false)

  useEffect(() => {
    let active = true
    apiRequest(`/dashboard/timetable?weekOffset=${weekOffset}`)
      .then((result) => {
        if (active) {
          setTimetable(result)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [weekOffset, reloadKey])

  useEffect(() => {
    if (session.role !== 'student') return undefined
    let active = true
    const refreshNotifications = () => apiRequest('/dashboard/notifications')
      .then((result) => { if (active) setNotifications(result.notifications) })
      .catch((requestError) => { if (active) setNotificationError(requestError.message) })

    refreshNotifications()
    const interval = window.setInterval(refreshNotifications, 60000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [session.role])

  // Show three alerts at most, then scroll for the rest. The height is measured
  // from the real rows so it stays correct when a message wraps.
  useEffect(() => {
    const list = alertListRef.current
    if (!list) return undefined

    const update = () => {
      const rows = [...list.children].filter((child) => child.classList.contains('notification-item'))
      if (rows.length <= 3) {
        list.style.maxHeight = ''
        setAlertListOverflow(false)
        return
      }
      const first = rows[0]
      const third = rows[2]
      // Add the border and padding of the list so the third row is not clipped.
      const chrome = list.offsetHeight - list.clientHeight
      list.style.maxHeight = `${third.offsetTop + third.offsetHeight - first.offsetTop + chrome}px`
      setAlertListOverflow(true)
    }

    update()
    const observer = new ResizeObserver(update)
    ;[...list.children].forEach((child) => observer.observe(child))
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [notifications, activeSection, loading])

  useEffect(() => {
    if (session.role !== 'faculty') return undefined
    let active = true
    apiRequest('/dashboard/change-requests')
      .then((result) => { if (active) setChangeRequests(result) })
      .catch((requestError) => { if (active) setChangeRequestError(requestError.message) })
    return () => { active = false }
  }, [session.role])

  useEffect(() => {
    if (session.role !== 'faculty') return undefined
    let active = true
    apiRequest('/dashboard/leave-requests')
      .then((result) => { if (active) setLeaveRequests(result) })
      .catch((requestError) => { if (active) setLeaveRequestError(requestError.message) })
    return () => { active = false }
  }, [session.role])

  useEffect(() => {
    if (session.role !== 'faculty') return undefined
    let active = true
    apiRequest('/dashboard/request-form-fields')
      .then((result) => {
        if (!active) return
        setRequestFormFields({
          change: result.change?.length ? result.change : DEFAULT_REQUEST_FORM_FIELDS.change,
          leave: result.leave?.length ? result.leave : DEFAULT_REQUEST_FORM_FIELDS.leave,
        })
      })
      // Keep the default layout when the configuration cannot be loaded.
      .catch(() => {})
    return () => { active = false }
  }, [session.role])

  useEffect(() => {
    if (session.role !== 'faculty') return undefined
    let active = true
    apiRequest('/dashboard/workload')
      .then((result) => { if (active) { setFacultyWorkload(result); setFacultyWorkloadError('') } })
      .catch((requestError) => { if (active) setFacultyWorkloadError(requestError.message) })
    return () => { active = false }
  }, [session.role, reloadKey])

  useEffect(() => {
    if (!selectedDetail) return undefined
    const handleKeyDown = (event) => { if (event.key === 'Escape') setSelectedDetail(null) }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedDetail])

  function selectSection(section) {
    setActiveSection(section)
    setSelectedDetail(null)
  }

  function changeWeek(updater) {
    setWeekOffset(updater)
    setSelectedDetail(null)
  }

  async function submitChangeRequest(event) {
    event.preventDefault()
    const form = event.currentTarget
    setSubmittingChangeRequest(true)
    setChangeRequestError('')
    setChangeRequestNotice('')
    try {
      const payload = readRequestPayload(form, requestFormFields.change)
      if (!payload.proposedChange) {
        const day = form.elements.changeDay?.value
        const time = form.elements.changeTime?.value
        payload.proposedChange = changeAction === 'Cancel class'
          ? 'Cancel this class'
          : `Move to ${day} at ${time}`
      }
      const created = await apiRequest('/dashboard/change-requests', {
        method: 'POST',
        body: payload,
      })
      setChangeRequests((requests) => [created, ...requests])
      setChangeRequestNotice('Your timetable change request was submitted for review.')
      form.reset()
    } catch (requestError) {
      setChangeRequestError(requestError.message)
    } finally {
      setSubmittingChangeRequest(false)
    }
  }

  async function submitLeaveRequest(event) {
    event.preventDefault()
    const form = event.currentTarget
    setSubmittingLeaveRequest(true)
    setLeaveRequestError('')
    setLeaveRequestNotice('')
    try {
      const created = await apiRequest('/dashboard/leave-requests', {
        method: 'POST',
        body: readRequestPayload(form, requestFormFields.leave),
      })
      setLeaveRequests((requests) => [created, ...requests])
      setLeaveRequestNotice('Your leave request was submitted for review.')
      form.reset()
    } catch (requestError) {
      setLeaveRequestError(requestError.message)
    } finally {
      setSubmittingLeaveRequest(false)
    }
  }

  // Stay blank while the timetable loads: no loading text or skeleton.
  if (loading && !timetable) {
    return null
  }

  if (error && !timetable) {
    return <DashboardStatusScreen session={session} onSignOut={onSignOut} roleLabel={session.role === 'faculty' ? 'Faculty' : 'Student'} message={error} onRetry={() => setReloadKey((key) => key + 1)} />
  }

  const today = new Date()
  const todayClasses = timetable.today.classes
  const isFaculty = session.role === 'faculty'
  const weeklyClasses = timetable.week.flatMap((day) => day.classes)
  // Structured choices for a timetable change request.
  const changeDayOptions = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const changeTimeOptions = [...new Set(weeklyClasses.map((item) => item.start))].sort()
  const roleLabel = isFaculty ? 'Faculty' : 'Student'
  // Heading follows the open tab.
  const pageTitle = {
    today: "Today's timetable",
    week: 'Weekly timetable',
    request: 'Request changes',
    leave: 'Request leave',
  }[activeSection] || 'Your timetable'
  const cohortParts = (session.cohort || '').split('·').map((part) => part.trim())
  const now = `${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')}`
  const weekStart = new Date(`${timetable.weekStart}T12:00:00`)
  const weekEnd = new Date(`${timetable.weekEnd}T12:00:00`)
  // Month view: the published timetable repeats every week, so each date shows
  // the classes of its weekday.
  const monthStart = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1, 12)
  const monthCells = buildMonthCells(monthStart)
  const classesByDay = new Map(timetable.week.map((day) => [day.day, day.classes]))
  const monthClassCount = monthCells.reduce((count, cell) => (
    cell.outside ? count : count + (classesByDay.get(cell.dayName) || []).length
  ), 0)

  return (
    <main className={`dashboard-page${sidebarOpen ? '' : ' is-sidebar-collapsed'}`} style={{ '--avatar-initial': `"${avatarInitial}"` }}>
      <header className="dashboard-header">
        <button
          className="sidebar-toggle"
          type="button"
          aria-label="Hide menu"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen(false)}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        <a className="dashboard-brand" href="#dashboard" aria-label="Timetable Allocation and Management home">
          <span className="dashboard-brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>Timetable Allocation<br />&amp; Management</span>
        </a>
        <nav className="timetable-tabs" aria-label="Timetable views">
          <button type="button" className={activeSection === 'today' ? 'is-active' : ''} aria-current={activeSection === 'today' ? 'page' : undefined} onClick={() => selectSection('today')}>Today</button>
          <button type="button" className={activeSection === 'week' ? 'is-active' : ''} aria-current={activeSection === 'week' ? 'page' : undefined} onClick={() => selectSection('week')}>Weekly timetable</button>
          {isFaculty && <button type="button" className={activeSection === 'request' ? 'is-active' : ''} aria-current={activeSection === 'request' ? 'page' : undefined} onClick={() => selectSection('request')}>Request changes</button>}
          {isFaculty && <button type="button" className={activeSection === 'leave' ? 'is-active' : ''} aria-current={activeSection === 'leave' ? 'page' : undefined} onClick={() => selectSection('leave')}>Request leave</button>}
        </nav>
        <div className="dashboard-account">
          <div className="account-copy">
            <span>{roleLabel} account</span>
            <strong>{session.identity}</strong>
          </div>
          <button className="sign-out-button" type="button" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      {!sidebarOpen && (
        <button className="sidebar-reopen" type="button" aria-label="Show menu" onClick={() => setSidebarOpen(true)}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      )}

      <div className="dashboard-content" id="dashboard">
        {error && <p className="notification-error" role="alert">{error}</p>}

        <section className="dashboard-welcome">
          <div>
            <p className="dashboard-eyebrow">CAMPUS OVERVIEW <span>·</span> {roleLabel.toUpperCase()}</p>
            <h1>{pageTitle}</h1>
            {session.role === 'student' && (
              <p className="dashboard-cohort">
                <span className="cohort-chip"><small>Class</small>{cohortParts[0] || 'Not assigned'}</span>
                <span className="cohort-chip"><small>Section</small>{cohortParts[1] || 'Not assigned'}</span>
              </p>
            )}
          </div>
        </section>

        {activeSection === 'today' && <section className="dashboard-stats" aria-label="Timetable summary">
          <article className="stat-item">
            <span className="stat-label">TODAY</span>
            <strong>{todayClasses.length}</strong>
            <span>{todayClasses.length === 1 ? 'class scheduled' : 'classes scheduled'}</span>
          </article>
          <article className="stat-item">
            <span className="stat-label">THIS WEEK</span>
            <strong>{timetable.summary.weekCount}</strong>
            <span>classes on the timetable</span>
          </article>
          <article className="stat-item next-class-stat">
            <span className="stat-label">{timetable.summary.nextClass?.live ? 'IN PROGRESS' : 'UP NEXT'}</span>
            <strong>{timetable.summary.nextClass?.start || '—'}</strong>
            <span>
              {timetable.summary.nextClass
                ? `${timetable.summary.nextClass.course}${timetable.summary.nextClass.live ? ` · until ${timetable.summary.nextClass.end}` : ''}`
                : 'No more classes today'}
            </span>
          </article>
        </section>}

        {isFaculty && activeSection === 'today' && (
          <section className="faculty-workload" aria-labelledby="faculty-workload-heading">
            <div className="faculty-workload-heading"><div><p className="section-kicker">PUBLISHED TIMETABLE</p><h2 id="faculty-workload-heading">Your workload</h2></div></div>
            {facultyWorkloadError && <p className="notification-error" role="alert">{facultyWorkloadError}</p>}
            {facultyWorkload ? <>
              <div className="faculty-workload-body">
              <div className="faculty-daily-workload">
                <div className="daily-hours-head">
                  <span className="daily-hours-label">Daily hours</span>
                </div>
                <div className="daily-hours-grid" role="list" aria-label="Daily teaching hours">
                  {facultyWorkload.dailyTeachingHours.map((day) => {
                    const scale = Math.max(4, ...facultyWorkload.dailyTeachingHours.map((item) => item.hours))
                    const height = day.hours > 0 ? Math.max(12, Math.round((day.hours / scale) * 100)) : 6
                    return (
                      <article
                        className={`day-hour-card${day.hours > 0 ? ' has-hours' : ''}`}
                        key={day.day}
                        role="listitem"
                        data-hours={`${day.hours} ${day.hours === 1 ? 'hour' : 'hours'}`}
                        title={`${day.day}: ${day.hours} hours`}
                        aria-label={`${day.day}: ${day.hours} hours`}
                      >
                        <span className="day-hour-bar" aria-hidden="true">
                          <i style={{ height: `${height}%` }} />
                        </span>
                        <span className="day-hour-name">{day.day.slice(0, 3)}</span>
                      </article>
                    )
                  })}
                </div>
              </div>
              <div className="faculty-workload-metrics">
                <article><span>WEEKLY HOURS</span><strong>{facultyWorkload.weeklyTeachingHours}</strong></article>
                <article><span>CLASSES</span><strong>{facultyWorkload.numberOfClasses}</strong></article>
              </div>
              </div>
            </> : !facultyWorkloadError && <p className="workload-loading" role="status">Loading workload...</p>}
          </section>
        )}

        {session.role === 'student' && activeSection === 'today' && (
          <section className="notification-section" aria-labelledby="notification-heading">
            <div className="notification-heading">
              <div><p className="section-kicker">TIMETABLE ALERTS</p><h2 id="notification-heading">Change notifications</h2></div>
            </div>
            {notificationError && <p className="notification-error" role="alert">{notificationError}</p>}
            <div className={`notification-list${alertListOverflow ? ' is-scrollable' : ''}`} ref={alertListRef} aria-live="polite">
              {notifications.length > 0 ? notifications.map((item) => (
                <article className="notification-item" key={item.id}>
                  <div><strong>{item.title}</strong><p>{item.message}</p></div>
                  <time dateTime={item.createdAt}>{formatDate(new Date(item.createdAt), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
                </article>
              )) : <p className="notification-empty">New timetable changes will appear here.</p>}
            </div>
            {alertListOverflow && <p className="notification-scroll-hint">Scroll for more alerts</p>}
          </section>
        )}

        {activeSection === 'today' && <section className="today-section" aria-labelledby="today-heading">
          <div className="section-heading">
            <div>
              <p className="section-kicker">DAY AT A GLANCE</p>
              <h2 id="today-heading">Today&apos;s timetable</h2>
            </div>
            <span className="today-date-chip">{formatDate(new Date(`${timetable.today.date}T12:00:00`), { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          </div>

          {todayClasses.length > 0 ? (
            <div className="today-list">
              {todayClasses.map((item) => {
                const status = item.start > now ? 'UPCOMING' : item.end > now ? 'IN PROGRESS' : 'COMPLETED'
                const statusClass = item.start > now ? 'is-upcoming' : item.end > now ? 'is-progress' : 'is-done'
                return (
                  <article className="today-class" key={`${item.code}-${item.start}`}>
                    <div className="class-time"><strong>{item.start}</strong><span>{item.end}</span></div>
                    <div className="class-main">
                      <div className="class-title-row">
                        <span className="subject-dot" style={{ background: subjectStyle(item.code).color }} aria-hidden="true" />
                        <h3>{item.course}</h3>
                        <span className="class-code" style={{ color: subjectStyle(item.code).color }}>{item.code}</span>
                      </div>
                      <p>{item.room} <span>·</span> {isFaculty ? item.group : item.instructor}</p>
                    </div>
                    <span className={`class-status ${statusClass}`}>{status}</span>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="empty-day">No classes are scheduled for today.</div>
          )}
        </section>}

        {activeSection === 'week' && <section className="week-section" aria-labelledby="week-heading">
          <div className="calendar-head">
            <div className="calendar-title">
              <h2 id="week-heading">{formatDate(weekView === 'month' ? monthStart : weekStart, { month: 'long', year: 'numeric' })}</h2>
              <span className="calendar-count">{weekView === 'month' ? monthClassCount : timetable.summary.weekCount} classes scheduled</span>
            </div>
            <div className="calendar-nav">
              <div className="calendar-view-toggle" role="group" aria-label="Timetable view">
                <button
                  type="button"
                  className={weekView === 'week' ? 'is-active' : ''}
                  aria-pressed={weekView === 'week'}
                  onClick={() => { setWeekView('week'); setSelectedDetail(null) }}
                >Week</button>
                <button
                  type="button"
                  className={weekView === 'month' ? 'is-active' : ''}
                  aria-pressed={weekView === 'month'}
                  onClick={() => { setWeekView('month'); setSelectedDetail(null) }}
                >Month</button>
              </div>
              <button
                className="today-button"
                type="button"
                onClick={() => { if (weekView === 'month') setMonthOffset(0); else changeWeek(0) }}
              >{weekView === 'month' ? 'This month' : 'Today'}</button>
              <button
                type="button"
                aria-label={weekView === 'month' ? 'Previous month' : 'Previous week'}
                onClick={() => (weekView === 'month' ? setMonthOffset((offset) => offset - 1) : changeWeek((offset) => offset - 1))}
              >&lsaquo;</button>
              <button
                type="button"
                aria-label={weekView === 'month' ? 'Next month' : 'Next week'}
                onClick={() => (weekView === 'month' ? setMonthOffset((offset) => offset + 1) : changeWeek((offset) => offset + 1))}
              >&rsaquo;</button>
            </div>
          </div>

          <div className="calendar-scroll">
            <div className="calendar-weekdays" aria-hidden="true">
              {DAY_NAMES.map((item) => <span key={item}>{item.slice(0, 3).toUpperCase()}</span>)}
            </div>
            {weekView === 'month' ? (
              <div className="calendar-grid month-grid">
                {monthCells.map((cell) => {
                  const classes = cell.outside ? [] : (classesByDay.get(cell.dayName) || [])
                  const isToday = cell.key === timetable.today.date
                  const dayDetail = { type: 'day', data: { day: cell.dayName, date: cell.key, classes } }
                  return (
                    <section
                      className={`calendar-cell month-cell${cell.outside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}`}
                      key={cell.key}
                      aria-label={`${cell.dayName} ${formatDate(cell.date, { month: 'long', day: 'numeric' })}`}
                    >
                      <div className="cell-head">
                        <span className="cell-date">{cell.date.getDate()}</span>
                        {classes.length > 0 && (
                          <div className="cell-tools">
                            <span className="cell-count">{classes.length}</span>
                            <button type="button" className="cell-add" aria-label={`View all classes on ${cell.dayName}`} onClick={() => setSelectedDetail(dayDetail)}>+</button>
                          </div>
                        )}
                      </div>
                      {!cell.outside && (
                        <div className="cell-events">
                          {classes.slice(0, 2).map((item, index) => (
                            <button
                              type="button"
                              className="event-chip"
                              key={`${cell.key}-${item.code}-${item.start}`}
                              style={{ '--event-color': subjectStyle(item.code).color, '--event-bg': subjectStyle(item.code).tint }}
                              aria-label={`View details for ${item.course}`}
                              onClick={() => setSelectedDetail({ type: 'class', data: item, day: { day: cell.dayName } })}
                            >
                              <span className="event-name">{index + 1}. {item.course} <span className="event-time">{item.start}</span></span>
                              <span className="event-dot" aria-hidden="true" />
                            </button>
                          ))}
                          {classes.length > 2 && (
                            <button type="button" className="event-more" onClick={() => setSelectedDetail(dayDetail)}>
                              +{classes.length - 2} more
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                  )
                })}
              </div>
            ) : (
            <div className="calendar-grid">
              {timetable.week.map((day) => {
                const isToday = day.date === timetable.today.date
                const shown = day.classes.slice(0, 2)
                return (
                  <section className={`calendar-cell${isToday ? ' is-today' : ''}`} key={day.date} aria-label={`${day.day} timetable`}>
                    <div className="cell-head">
                      <span className="cell-date">{new Date(`${day.date}T12:00:00`).getDate()}</span>
                      <div className="cell-tools">
                        {day.classes.length > 0 && <span className="cell-count">{day.classes.length}</span>}
                        <button
                          type="button"
                          className="cell-add"
                          aria-label={`View all classes on ${day.day}`}
                          onClick={() => setSelectedDetail({ type: 'day', data: day })}
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="cell-events">
                      {shown.map((item, index) => (
                        <button
                          type="button"
                          className="event-chip"
                          key={`${item.code}-${item.start}`}
                          style={{ '--event-color': subjectStyle(item.code).color, '--event-bg': subjectStyle(item.code).tint }}
                          aria-label={`View details for ${item.course}`}
                          onClick={() => setSelectedDetail({ type: 'class', data: item, day })}
                        >
                          <span className="event-name">{index + 1}. {item.course} <span className="event-time">{item.start}</span></span>
                          <span className="event-dot" aria-hidden="true" />
                        </button>
                      ))}
                      {day.classes.length > 2 && (
                        <button type="button" className="event-more" onClick={() => setSelectedDetail({ type: 'day', data: day })}>
                          +{day.classes.length - 2} more
                        </button>
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
            )}
          </div>

          {selectedDetail && createPortal(
            <div className="detail-overlay" role="dialog" aria-modal="true" aria-label="Class details" onClick={(e) => { if (e.target === e.currentTarget) setSelectedDetail(null) }}>
              <div className="detail-panel">
                <button type="button" className="detail-close" aria-label="Close details" onClick={() => setSelectedDetail(null)}>✕</button>

                {selectedDetail.type === 'day' ? (
                  <>
                    <p className="detail-kicker">DAY OVERVIEW</p>
                    <h3 className="detail-title">{selectedDetail.data.day}</h3>
                    <p className="detail-date">{formatDate(new Date(`${selectedDetail.data.date}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
                    <div className="detail-stat-row">
                      <span className="detail-stat"><strong>{selectedDetail.data.classes.length}</strong><small>{selectedDetail.data.classes.length === 1 ? 'class' : 'classes'}</small></span>
                    </div>
                    {selectedDetail.data.classes.length > 0 ? (
                      <ul className="detail-class-list">
                        {selectedDetail.data.classes.map((item) => (
                          <li key={`${item.code}-${item.start}`} className="detail-class-item">
                            <span className="detail-class-time">{item.start} – {item.end}</span>
                            <div>
                              <strong>{item.course}</strong>
                              <small>{item.code}</small>
                            </div>
                            <span className="detail-class-meta">{item.room}</span>
                            <span className="detail-class-meta">{isFaculty ? (item.group || 'No group') : (item.instructor || 'No instructor')}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="detail-empty">No classes scheduled for this day.</p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="detail-kicker">CLASS DETAILS</p>
                    <h3 className="detail-title">{selectedDetail.data.course}</h3>
                    <p className="detail-code">{selectedDetail.data.code}</p>
                    <ul className="detail-info-list">
                      <li><span>Day</span><strong>{selectedDetail.day?.day || '—'}</strong></li>
                      <li><span>Time</span><strong>{selectedDetail.data.start} – {selectedDetail.data.end}</strong></li>
                      <li><span>Room</span><strong>{selectedDetail.data.room || '—'}</strong></li>
                      {isFaculty
                        ? <li><span>Group</span><strong>{selectedDetail.data.group || '—'}</strong></li>
                        : <li><span>Instructor</span><strong>{selectedDetail.data.instructor || 'Not assigned'}</strong></li>
                      }
                      {selectedDetail.data.type && <li><span>Type</span><strong>{selectedDetail.data.type}</strong></li>}
                      {selectedDetail.data.status && <li><span>Status</span><strong>{selectedDetail.data.status}</strong></li>}
                    </ul>
                  </>
                )}
              </div>
            </div>,
            document.body
          )}
        </section>}

        {activeSection === 'request' && isFaculty && (
          <section className="faculty-change-section" aria-labelledby="faculty-change-heading">
            <div className="section-heading">
              <div><p className="section-kicker">SCHEDULE SUPPORT</p><h2 id="faculty-change-heading">Request a timetable change</h2></div>
            </div>
            {changeRequestError && <p className="notification-error" role="alert">{changeRequestError}</p>}
            {changeRequestNotice && <p className="change-request-notice" role="status">{changeRequestNotice}</p>}
            <form className="faculty-change-form" onSubmit={submitChangeRequest}>
              {requestFormFields.change.map((field) => {
                // The free-text change field becomes three structured choices.
                if (field.key === 'proposedChange' && field.type === 'textarea') {
                  return (
                    <div className="request-structured" key={field.key}>
                      <label>
                        <span className="request-field-label">{field.label}{field.required && <span className="request-required" aria-hidden="true">*</span>}</span>
                        <select name="changeAction" value={changeAction} onChange={(event) => setChangeAction(event.target.value)} required>
                          <option value="Reschedule">Move to another day or time</option>
                          <option value="Cancel class">Cancel this class</option>
                        </select>
                      </label>
                      {changeAction !== 'Cancel class' && (
                        <>
                          <label>
                            <span className="request-field-label">New day</span>
                            <select name="changeDay" defaultValue={changeDayOptions[0]} required>
                              {changeDayOptions.map((day) => <option key={day} value={day}>{day}</option>)}
                            </select>
                          </label>
                          <label>
                            <span className="request-field-label">New start time</span>
                            <select name="changeTime" defaultValue={changeTimeOptions[0] || '08:30'} required>
                              {(changeTimeOptions.length ? changeTimeOptions : ['08:30']).map((time) => <option key={time} value={time}>{time}</option>)}
                            </select>
                          </label>
                        </>
                      )}
                    </div>
                  )
                }
                return (
                  <label key={field.key}>
                    <span className="request-field-label">{field.label}{field.required && <span className="request-required" aria-hidden="true">*</span>}</span>
                    {requestFieldControl(field, { classes: weeklyClasses })}
                  </label>
                )
              })}
              <button className="sign-out-button" type="submit" disabled={submittingChangeRequest || !weeklyClasses.length}>
                {submittingChangeRequest ? 'Submitting...' : 'Submit request'}
              </button>
            </form>
            <div className="faculty-request-list" aria-live="polite">
              <h3>Your requests</h3>
              {changeRequests.length ? changeRequests.map((item) => (
                <article className="faculty-request-item" key={item.id}>
                  <div>
                    <strong>{item.subject} · {item.code}</strong>
                    <p>{item.proposedChange}</p>
                    <small>{[`${item.day} ${item.start}–${item.end}`, item.reason].filter(Boolean).join(' · ')}</small>
                    {customFieldSummary(item.customFields) && <small>{customFieldSummary(item.customFields)}</small>}
                  </div>
                  <span className={`request-status is-${item.status.toLowerCase()}`}>{item.status}</span>
                </article>
              )) : <p className="notification-empty">No timetable change requests yet.</p>}
            </div>
          </section>
        )}

        {activeSection === 'leave' && isFaculty && (
          <section className="faculty-change-section" aria-labelledby="faculty-leave-heading">
            <div className="section-heading">
              <div><p className="section-kicker">LEAVE SUPPORT</p><h2 id="faculty-leave-heading">Request leave</h2></div>
            </div>
            {leaveRequestError && <p className="notification-error" role="alert">{leaveRequestError}</p>}
            {leaveRequestNotice && <p className="change-request-notice" role="status">{leaveRequestNotice}</p>}
            <form className="faculty-leave-form" onSubmit={submitLeaveRequest}>
              {requestFormFields.leave.map((field) => (
                <label key={field.key}>
                  <span className="request-field-label">{field.label}{field.required && <span className="request-required" aria-hidden="true">*</span>}</span>
                  {requestFieldControl(field)}
                </label>
              ))}
              <button className="sign-out-button" type="submit" disabled={submittingLeaveRequest}>
                {submittingLeaveRequest ? 'Submitting...' : 'Submit leave request'}
              </button>
            </form>
            <div className="faculty-request-list" aria-live="polite">
              <h3>Your leave requests</h3>
              {leaveRequests.length ? leaveRequests.map((item) => (
                <article className="faculty-request-item" key={item.id}>
                  <div>
                    <strong>{item.leaveType}</strong>
                    <p>{[formatDayRange(item.startDate, item.endDate), item.numberOfDays ? (item.numberOfDays === 1 ? '1 day' : `${item.numberOfDays} days`) : ''].filter(Boolean).join(' · ')}</p>
                    {item.reason && <small>{item.reason}</small>}
                    {customFieldSummary(item.customFields) && <small>{customFieldSummary(item.customFields)}</small>}
                  </div>
                  <span className={`request-status is-${item.status.toLowerCase()}`}>{item.status}</span>
                </article>
              )) : <p className="notification-empty">No leave requests yet.</p>}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default DashboardPage