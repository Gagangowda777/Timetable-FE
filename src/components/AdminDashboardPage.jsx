import { useEffect, useState } from 'react'
import { apiRequest } from '../api.js'
import ManualTimetablePage from './ManualTimetablePage.jsx'
import './AdminDashboardPage.css'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const statusTints = {
  Published: ['#1d4ed8', '#e8f0ff'],
  Approved: ['#047857', '#e7f7ef'],
  Draft: ['#b45309', '#fdf3e2'],
  'Awaiting approval': ['#b45309', '#fdf3e2'],
  'Under review': ['#4338ca', '#eef0ff'],
  'Returned for changes': ['#b45309', '#fdf3e2'],
  Rejected: ['#b91c1c', '#fdecec'],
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
  return cells.map((cell) => ({
    ...cell,
    key: isoDateKey(cell.date),
    dayName: weekdays[(cell.date.getDay() + 6) % 7],
  }))
}

function resequenceSlots(slots, day) {
  const daySlots = slots.filter((slot) => slot.day === day)
    .sort((left, right) => left.sequence - right.sequence || left.start.localeCompare(right.start))
  const sequences = new Map(daySlots.map((slot, index) => [slot.id, index + 1]))
  return slots.map((slot) => sequences.has(slot.id) ? { ...slot, sequence: sequences.get(slot.id) } : slot)
}

function calendarFingerprint(days, slots) {
  return JSON.stringify({
    workingDays: [...days],
    timeSlots: [...slots]
      .map(({ day, start, end, type, sequence, status }) => ({ day, start, end, type, sequence, status }))
      .sort((left, right) => weekdays.indexOf(left.day) - weekdays.indexOf(right.day)
        || left.sequence - right.sequence
        || left.start.localeCompare(right.start)),
  })
}

function formatLeaveRange(startDate, endDate) {
  if (!startDate || !endDate) return '—'
  const format = (value) => new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(`${value}T12:00:00`))
  return `${format(startDate)} – ${format(endDate)}`
}

function customAnswerSummary(customFields) {
  if (!Array.isArray(customFields) || !customFields.length) return ''
  return customFields.map((entry) => `${entry.label}: ${entry.value}`).join(' · ')
}

function AdminDashboardPage({ session, onSignOut }) {
  const isAcademicAdmin = session.role === 'academic-admin'
  const roleLabel = isAcademicAdmin ? 'Academic Admin' : 'Department Admin'
  const [activeView, setActiveView] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [departments, setDepartments] = useState([])
  const [rooms, setRooms] = useState([])
  const [departmentId] = useState(session.departmentId)
  const [scheduleFilter, setScheduleFilter] = useState('All departments')
  const [scheduleView, setScheduleView] = useState('board')
  const [calendarMode, setCalendarMode] = useState('compact')
  const [scheduleMonthOffset, setScheduleMonthOffset] = useState(0)
  const [scheduleDay, setScheduleDay] = useState('All')
  const [scheduleStatus, setScheduleStatus] = useState('All')
  const [scheduleQuery, setScheduleQuery] = useState('')
  const [schedules, setSchedules] = useState([])
  const [faculty, setFaculty] = useState([])
  const [workloadReport, setWorkloadReport] = useState(null)
  const [workloadError, setWorkloadError] = useState('')
  const [conflicts, setConflicts] = useState([])
  const [workingDays, setWorkingDays] = useState([])
  const [timeSlots, setTimeSlots] = useState([])
  const [changeRequests, setChangeRequests] = useState([])
  const [leaveRequests, setLeaveRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [reviewSchedule, setReviewSchedule] = useState(null)
  const [calendarDetail, setCalendarDetail] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [scheduleConflicts, setScheduleConflicts] = useState([])
  const [approvalConflicts, setApprovalConflicts] = useState([])
  const [resolvingConflictId, setResolvingConflictId] = useState(null)
  const [notice, setNotice] = useState('')
  const [slotDayView, setSlotDayView] = useState('')
  const [pickedSlotId, setPickedSlotId] = useState(null)
  const [savedCalendar, setSavedCalendar] = useState('')
  const calendarDirty = Boolean(savedCalendar) && calendarFingerprint(workingDays, timeSlots) !== savedCalendar

  useEffect(() => {
    let active = true
    apiRequest('/admin/bootstrap')
      .then((result) => {
        if (!active) return
        setDepartments(result.departments)
        setRooms(result.rooms)
        setSchedules(result.schedules)
        setFaculty(result.faculty)
        setConflicts(result.conflicts)
        setWorkingDays(result.workingDays)
        setTimeSlots(result.timeSlots)
        setSavedCalendar(calendarFingerprint(result.workingDays, result.timeSlots))
      })
      .catch((error) => {
        if (active) setNotice(error.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    apiRequest('/admin/change-requests')
      .then((result) => { if (active) setChangeRequests(result) })
      .catch((error) => { if (active) setNotice(error.message) })
    apiRequest('/admin/leave-requests')
      .then((result) => { if (active) setLeaveRequests(result) })
      .catch((error) => { if (active) setNotice(error.message) })

    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    if (activeView !== 'faculty-workload') return undefined
    let active = true
    apiRequest('/admin/faculty-workload')
      .then((result) => { if (active) { setWorkloadReport(result); setWorkloadError('') } })
      .catch((error) => { if (active) setWorkloadError(error.message) })
    return () => { active = false }
  }, [activeView, reloadKey])

  const department = departments.find((item) => item.id === departmentId)?.name || departments[0]?.name || 'Department'

  // Stay blank while the workspace loads: no loading text.
  if (loading && !departments.length) {
    return null
  }

  const tabs = isAcademicAdmin
    ? [['overview', 'Overview'], ['manual-timetable', 'Manual timetable'], ['schedules', 'Schedules'], ['faculty-workload', 'Faculty workload'], ['conflicts', 'Conflicts'], ['approvals', 'Approvals'], ['change-requests', 'Faculty requests'], ['settings', 'Working hours']]
    : [['overview', 'Overview'], ['manual-timetable', 'Manual timetable'], ['timetable', 'Timetable'], ['faculty', 'Faculty'], ['faculty-workload', 'Faculty workload'], ['conflicts', 'Conflicts'], ['approvals', 'Approvals'], ['change-requests', 'Faculty requests']]
  const visibleSchedules = schedules.filter((item) => {
    if (isAcademicAdmin) return scheduleFilter === 'All departments' || item.department === scheduleFilter
    return item.department === department
  })
  const visibleConflicts = conflicts.filter((item) => {
    return isAcademicAdmin || item.department === department
  })
  const pendingSchedules = visibleSchedules.filter((item) => item.status === 'Awaiting approval')
  const openConflicts = visibleConflicts.filter((item) => item.status === 'Open')
  const pendingChangeRequests = changeRequests.filter((item) => item.status === 'Pending')
  const pendingLeaveRequests = leaveRequests.filter((item) => item.status === 'Pending')
  const pendingRequests = pendingChangeRequests.length + pendingLeaveRequests.length
  const visibleFaculty = faculty.filter((item) => isAcademicAdmin || item.department === department)
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' })
  const filteredSchedules = visibleSchedules.filter((item) => {
    if (scheduleDay !== 'All' && item.day !== scheduleDay) return false
    if (scheduleStatus !== 'All' && item.status !== scheduleStatus) return false
    const query = scheduleQuery.trim().toLowerCase()
    if (query) {
      const haystack = [item.subject, item.code, item.faculty, item.room, item.department, item.day, item.status]
        .filter(Boolean).join(' ').toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  })
  const scheduleStatusOptions = [...new Set(visibleSchedules.map((item) => item.status))].sort()
  const boardDays = weekdays.filter((day) => workingDays.includes(day))
  const scheduleFiltersActive = scheduleDay !== 'All' || scheduleStatus !== 'All' || scheduleQuery.trim() !== ''

  async function updateScheduleStatus(ids, status, details = {}) {
    setApprovalConflicts([])
    try {
      await apiRequest('/admin/schedules/status', { method: 'PATCH', body: { ids, status, ...details } })
      const messages = {
        'Awaiting approval': 'Timetable submitted for review.',
        'Under review': 'Timetable review started.',
        Approved: 'Timetable approved.',
        Rejected: 'Timetable rejected.',
        'Returned for changes': 'Timetable returned for changes.',
        Published: 'Timetable published.',
      }
      setNotice(messages[status] || `Timetable status changed to ${status}.`)
      setReloadKey((key) => key + 1)
      return true
    } catch (error) {
      setNotice(error.message)
      setApprovalConflicts(error.conflicts || [])
      return false
    }
  }

  async function approveReviewedSchedule() {
    if (!reviewSchedule) return
    const approved = await updateScheduleStatus([reviewSchedule.id], 'Approved')
    if (approved) setReviewSchedule(null)
  }

  async function createSchedule(event) {
    event.preventDefault()
    setScheduleConflicts([])
    const formData = new FormData(event.currentTarget)
    const subject = formData.get('subject')
    try {
      const result = await apiRequest('/admin/schedules', {
        method: 'POST',
        body: {
          departmentId,
          day: formData.get('day'),
          start: formData.get('start'),
          end: formData.get('end'),
          subject,
          code: formData.get('code'),
          facultyId: Number(formData.get('facultyId')),
          roomId: Number(formData.get('roomId')),
          group: formData.get('group'),
        },
      })
      setIsCreateOpen(false)
      setNotice(result.conflictsCreated
        ? `${subject} was added as a draft. ${result.conflictsCreated} scheduling conflicts need review.`
        : `${subject} was added to the ${department} draft timetable.`)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice(error.message)
      setScheduleConflicts(error.conflicts || [])
    }
  }

  async function toggleFacultyAvailability(id, available) {
    try {
      await apiRequest(`/admin/faculty/${id}/availability`, { method: 'PATCH', body: { available: !available } })
      setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice(error.message)
    }
  }

  async function resolveConflict(id) {
    setResolvingConflictId(id)
    try {
      const result = await apiRequest(`/admin/conflicts/${id}/resolve`, { method: 'PATCH' })
      setNotice(result.message || 'Scheduling conflict resolved.')
      setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice(error.message)
    } finally {
      setResolvingConflictId(null)
    }
  }

  async function reviewChangeRequest(id, status) {
    try {
      await apiRequest(`/admin/change-requests/${id}`, { method: 'PATCH', body: { status } })
      setNotice(`Timetable change request ${status.toLowerCase()}.`)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice(error.message)
    }
  }

  async function reviewLeaveRequest(id, status) {
    try {
      await apiRequest(`/admin/leave-requests/${id}`, { method: 'PATCH', body: { status } })
      setNotice(`Faculty leave request ${status.toLowerCase()}.`)
      setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice(error.message)
    }
  }

  function toggleWorkingDay(day) {
    setWorkingDays((current) => current.includes(day)
      ? current.filter((item) => item !== day)
      : [...current, day])
  }

  function updateTimeSlot(id, key, value) {
    setTimeSlots((current) => {
      const changedSlot = current.find((slot) => slot.id === id)
      if (key !== 'day' || !changedSlot || changedSlot.day === value) {
        return current.map((slot) => slot.id === id ? { ...slot, [key]: value } : slot)
      }
      const changed = current.map((slot) => slot.id === id
        ? { ...slot, day: value, sequence: current.filter((item) => item.day === value).length + 1 }
        : slot)
      return resequenceSlots(resequenceSlots(changed, changedSlot.day), value)
    })
  }

  function addTimeSlot(day) {
    const targetDay = weekdays.includes(day) ? day : (workingDays[0] || weekdays[0])
    setTimeSlots((current) => [...current, {
      id: `new-${Date.now()}`,
      day: targetDay,
      start: '14:00',
      end: '15:00',
      type: 'CLASS',
      sequence: current.filter((slot) => slot.day === targetDay).length + 1,
      status: 'Active',
    }])
    setPickedSlotId(null)
    setSlotDayView(targetDay)
  }

  // Pick a time-slot card, then place it on another card of the same day.
  function placeTimeSlot(id, targetId) {
    if (!id || id === targetId) return
    setTimeSlots((current) => {
      const source = current.find((item) => item.id === id)
      const target = current.find((item) => item.id === targetId)
      if (!source || !target || source.day !== target.day) return current
      const daySlots = current.filter((item) => item.day === source.day)
        .sort((left, right) => left.sequence - right.sequence)
      const fromIndex = daySlots.findIndex((item) => item.id === id)
      const toIndex = daySlots.findIndex((item) => item.id === targetId)
      if (fromIndex < 0 || toIndex < 0) return current
      const [moved] = daySlots.splice(fromIndex, 1)
      daySlots.splice(toIndex, 0, moved)
      const sequences = new Map(daySlots.map((item, slotIndex) => [item.id, slotIndex + 1]))
      return current.map((item) => sequences.has(item.id) ? { ...item, sequence: sequences.get(item.id) } : item)
    })
  }

  function removeTimeSlot(id) {
    setTimeSlots((current) => {
      const removed = current.find((slot) => slot.id === id)
      if (!removed) return current
      return resequenceSlots(current.filter((slot) => slot.id !== id), removed.day)
    })
  }

  async function saveCalendar() {
    try {
      const calendar = await apiRequest('/admin/calendar', {
        method: 'PUT',
        body: { workingDays, timeSlots: timeSlots.map(({ id, day, start, end, type, sequence, status }) => ({ id, day, start, end, type, sequence, status })) },
      })
      setWorkingDays(calendar.workingDays)
      setTimeSlots(calendar.timeSlots)
      setSavedCalendar(calendarFingerprint(calendar.workingDays, calendar.timeSlots))
      setNotice('Institution working days and time slots have been saved.')
    } catch (error) {
      setNotice(error.message)
    }
  }

  function resetScheduleFilters() {
    setScheduleDay('All')
    setScheduleStatus('All')
    setScheduleQuery('')
  }

  function renderScheduleEmpty(message) {
    return (
      <div className="admin-empty-state schedule-empty" role="status">
        <span>{message}</span>
        {scheduleFiltersActive && <button type="button" onClick={resetScheduleFilters}>Clear filters</button>}
      </div>
    )
  }

  function renderScheduleToolbar({ search = true, status = false, view = false } = {}) {
    return (
      <div className="schedule-toolbar">
        <div className="schedule-toolbar-controls">
          {search && (
            <input className="schedule-search" type="search" aria-label="Search schedules" placeholder="Search subject, faculty, room..." value={scheduleQuery} onChange={(event) => setScheduleQuery(event.target.value)} />
          )}
          {status && (
            <select aria-label="Filter schedules by status" value={scheduleStatus} onChange={(event) => setScheduleStatus(event.target.value)}>
              <option value="All">All statuses</option>
              {scheduleStatusOptions.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          )}
          {view && (
            <div className="schedule-view-toggle" role="group" aria-label="Timetable view">
              <button type="button" className={scheduleView === 'board' ? 'is-active' : ''} aria-pressed={scheduleView === 'board'} onClick={() => setScheduleView('board')}>Week</button>
              <button type="button" className={scheduleView === 'month' ? 'is-active' : ''} aria-pressed={scheduleView === 'month'} onClick={() => setScheduleView('month')}>Month</button>
            </div>
          )}
          {view && (
            <div className="schedule-view-toggle" role="group" aria-label="Calendar detail">
              <button type="button" className={calendarMode === 'compact' ? 'is-active' : ''} aria-pressed={calendarMode === 'compact'} onClick={() => setCalendarMode('compact')}>Compact view</button>
              <button type="button" className={calendarMode === 'detailed' ? 'is-active' : ''} aria-pressed={calendarMode === 'detailed'} onClick={() => setCalendarMode('detailed')}>Detailed view</button>
            </div>
          )}
        </div>
        <div className="schedule-day-chips" role="group" aria-label="Filter schedules by day">
          <button type="button" className={scheduleDay === 'All' ? 'is-active' : ''} aria-pressed={scheduleDay === 'All'} onClick={() => setScheduleDay('All')}>All days</button>
          {boardDays.map((day) => (
            <button type="button" key={day} className={scheduleDay === day ? 'is-active' : ''} aria-pressed={scheduleDay === day} onClick={() => setScheduleDay(day)}>
              {day.slice(0, 3)}{day === todayName && <i className="today-dot" aria-hidden="true" title="Today" />}
            </button>
          ))}
        </div>
      </div>
    )
  }

  function scheduleStatusTone(status) {
    if (status === 'Published') return 'published'
    if (status === 'Approved') return 'approved'
    if (status === 'Rejected') return 'rejected'
    if (status === 'Draft') return 'draft'
    return 'pending'
  }

  function renderCalendarChip(item) {
    const [color, background] = statusTints[item.status] || ['#475569', '#eef2f7']
    const detailed = calendarMode === 'detailed'
    return (
      <button
        type="button"
        className={`event-chip${detailed ? ' is-detailed' : ''}`}
        key={item.id}
        style={{ '--event-color': color, '--event-bg': background }}
        title={`${item.subject} · ${item.start}–${item.end} · ${item.faculty} · ${item.room} · ${item.status}`}
        onClick={() => setCalendarDetail({ type: 'class', item })}
      >
        {detailed ? (
          <span className="event-detail">
            <span className="event-detail-top">
              <strong>{item.subject}</strong>
              <span className="event-detail-status">{item.status}</span>
            </span>
            <span className="event-detail-meta">{item.start}–{item.end} · {item.code}</span>
            <span className="event-detail-meta">{item.faculty}</span>
            <span className="event-detail-meta">{item.room}{isAcademicAdmin && item.department ? ` · ${item.department}` : ''}</span>
          </span>
        ) : (
          <>
            <span className="event-name">{item.start} {item.subject}</span>
            <span className="event-dot" aria-hidden="true" />
          </>
        )}
      </button>
    )
  }

  function renderScheduleBoard() {
    if (!filteredSchedules.length) return renderScheduleEmpty(visibleSchedules.length ? 'No classes match the current filters.' : 'No schedules have been created yet.')
    // Same week grid as the student dashboard: a date in each cell and one
    // coloured chip per class.
    const weekStart = new Date()
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
    const dateForDay = (day) => {
      const date = new Date(weekStart)
      date.setDate(weekStart.getDate() + weekdays.indexOf(day))
      return date.getDate()
    }
    return (
      <div className={`admin-calendar${calendarMode === 'detailed' ? ' is-detailed' : ''}`} style={{ '--cal-cols': boardDays.length }}>
        <div className="calendar-scroll">
          <div className="calendar-weekdays" aria-hidden="true">
            {boardDays.map((day) => <span key={day}>{day.slice(0, 3).toUpperCase()}</span>)}
          </div>
          <div className="calendar-grid">
            {boardDays.map((day) => {
              const dayItems = filteredSchedules.filter((item) => item.day === day)
                .sort((left, right) => left.start.localeCompare(right.start))
              const isToday = day === todayName
              return (
                <section className={`calendar-cell${isToday ? ' is-today' : ''}`} key={day} aria-label={`${day} timetable`}>
                  <button
                    type="button"
                    className="cell-head"
                    aria-label={`View all classes on ${day}`}
                    onClick={() => setCalendarDetail({ type: 'day', day, items: dayItems })}
                  >
                    <span className="cell-date">{dateForDay(day)}</span>
                    <div className="cell-tools">
                      {dayItems.length > 0 && <span className="cell-count">{dayItems.length}</span>}
                      <span className="cell-add" aria-hidden="true">+</span>
                    </div>
                  </button>
                  <div className="cell-events">
                    {(calendarMode === 'detailed' ? dayItems : dayItems.slice(0, 3)).map(renderCalendarChip)}
                    {calendarMode === 'compact' && dayItems.length > 3 && <button type="button" className="event-more" onClick={() => setCalendarDetail({ type: 'day', day, items: dayItems })}>+{dayItems.length - 3} more</button>}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  // Month view: the timetable repeats every week, so each date shows the
  // classes of its weekday, like the student and faculty dashboards.
  function renderScheduleMonth() {
    if (!filteredSchedules.length) return renderScheduleEmpty(visibleSchedules.length ? 'No classes match the current filters.' : 'No schedules have been created yet.')
    const today = new Date()
    const monthStart = new Date(today.getFullYear(), today.getMonth() + scheduleMonthOffset, 1, 12)
    const cells = buildMonthCells(monthStart)
    const todayKey = isoDateKey(today)
    const classesByDay = new Map(weekdays.map((day) => [day, filteredSchedules
      .filter((item) => item.day === day)
      .sort((left, right) => left.start.localeCompare(right.start))]))
    const monthCount = cells.reduce((count, cell) => (
      cell.outside ? count : count + classesByDay.get(cell.dayName).length
    ), 0)
    return (
      <div className={`admin-calendar${calendarMode === 'detailed' ? ' is-detailed' : ''}`} style={{ '--cal-cols': 7 }}>
        <div className="admin-month-head">
          <div className="admin-month-title">
            <strong>{monthStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>
            <span>{monthCount} {monthCount === 1 ? 'class' : 'classes'} scheduled</span>
          </div>
          <div className="admin-month-nav">
            <button type="button" aria-label="Previous month" onClick={() => setScheduleMonthOffset((offset) => offset - 1)}>&lsaquo;</button>
            <button type="button" className="admin-month-today" onClick={() => setScheduleMonthOffset(0)}>This month</button>
            <button type="button" aria-label="Next month" onClick={() => setScheduleMonthOffset((offset) => offset + 1)}>&rsaquo;</button>
          </div>
        </div>
        <div className="calendar-scroll">
          <div className="calendar-weekdays" aria-hidden="true">
            {weekdays.map((day) => <span key={day}>{day.slice(0, 3).toUpperCase()}</span>)}
          </div>
          <div className="calendar-grid month-grid">
            {cells.map((cell) => {
              const items = cell.outside ? [] : classesByDay.get(cell.dayName)
              const isToday = cell.key === todayKey
              return (
                <section
                  className={`calendar-cell month-cell${cell.outside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}`}
                  key={cell.key}
                  aria-label={`${cell.dayName} ${cell.date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
                >
                  <button
                    type="button"
                    className="cell-head"
                    aria-label={`View all classes on ${cell.dayName}`}
                    onClick={() => setCalendarDetail({ type: 'day', day: cell.dayName, items })}
                  >
                    <span className="cell-date">{cell.date.getDate()}</span>
                    <div className="cell-tools">
                      {items.length > 0 && <span className="cell-count">{items.length}</span>}
                      <span className="cell-add" aria-hidden="true">+</span>
                    </div>
                  </button>
                  {!cell.outside && (
                    <div className="cell-events">
                      {(calendarMode === 'detailed' ? items : items.slice(0, 2)).map(renderCalendarChip)}
                      {calendarMode === 'compact' && items.length > 2 && <button type="button" className="event-more" onClick={() => setCalendarDetail({ type: 'day', day: cell.dayName, items })}>+{items.length - 2} more</button>}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  function renderScheduleTable() {
    if (!filteredSchedules.length) return renderScheduleEmpty(visibleSchedules.length ? 'No classes match the current filters.' : 'No schedules have been created yet.')
    return (        <div className="admin-table-scroll">
        <table className={`admin-table${isAcademicAdmin ? ' wide' : ''}`}>
          <colgroup>
            <col style={{ width: isAcademicAdmin ? '5%' : '6%' }} />
            <col style={{ width: isAcademicAdmin ? '12%' : '14%' }} />
            <col style={{ width: isAcademicAdmin ? '22%' : '26%' }} />
            {isAcademicAdmin && <col style={{ width: '14%' }} />}
            <col style={{ width: isAcademicAdmin ? '14%' : '16%' }} />
            <col style={{ width: isAcademicAdmin ? '12%' : '14%' }} />
            <col style={{ width: isAcademicAdmin ? '21%' : '24%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className="schedule-index-heading">S. No.</th>
              <th>Day &amp; time</th>
              <th>Subject</th>
              {isAcademicAdmin && <th>Department</th>}
              <th>Faculty</th>
              <th>Room</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredSchedules.map((item, index) => (
              <tr key={item.id} className={item.day === todayName ? 'schedule-row-today' : ''}>
                <td className="schedule-index">{index + 1}</td>
                <td><strong>{item.day}</strong><span>{item.start}–{item.end}</span></td>
                <td><strong>{item.subject}</strong><span>{item.code}</span></td>
                {isAcademicAdmin && <td>{item.department}</td>}
                <td>{item.faculty}</td>
                <td>{item.room}</td>
                <td className="schedule-status-cell">
                  <span className={`status-pill status-${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span>
                  {item.status === 'Draft' && (
                    <button className="schedule-review-button" type="button" aria-label={`Open draft timetable for ${item.subject}`} title="Open draft timetable" onClick={() => { setApprovalConflicts([]); setReviewSchedule(item) }}>
                      →
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  function renderOverview() {
    const metrics = [
      { label: isAcademicAdmin ? 'INSTITUTION SCHEDULES' : 'DEPARTMENT CLASSES', value: visibleSchedules.length, note: 'scheduled entries', target: isAcademicAdmin ? 'schedules' : 'timetable' },
      { label: 'NEEDS APPROVAL', value: pendingSchedules.length, note: 'awaiting review', target: 'approvals' },
      { label: 'OPEN CONFLICTS', value: openConflicts.length, note: 'need resolution', target: 'conflicts' },
      { label: 'FACULTY AVAILABLE', value: `${visibleFaculty.filter((item) => item.available).length}/${visibleFaculty.length}`, note: 'availability status', target: isAcademicAdmin ? null : 'faculty' },
    ]
    function goToView(target) {
      if (!target) return
      setActiveView(target)
      setNotice('')
    }
    return (
      <>
        <section className="admin-metrics" aria-label="Scheduling summary">
          {metrics.map((metric) => (
            <article
              key={metric.label}
              className={metric.target ? 'is-interactive' : ''}
              {...(metric.target ? {
                role: 'button',
                tabIndex: 0,
                onClick: () => goToView(metric.target),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    goToView(metric.target)
                  }
                },
              } : {})}
            >
              <span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.note}</small>
              {metric.target && <i className="admin-metric-arrow" aria-hidden="true">→</i>}
            </article>
          ))}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div><p className="admin-kicker">SCHEDULE OVERVIEW</p><h2>{isAcademicAdmin ? 'Institution timetable' : `${department} timetable`}</h2></div>
            <button className="admin-text-action" type="button" onClick={() => setActiveView(isAcademicAdmin ? 'schedules' : 'timetable')}>View all schedules <span aria-hidden="true">→</span></button>
          </div>
          {renderScheduleToolbar({ status: false, view: false })}
          {renderScheduleTable()}
        </section>

      </>
    )
  }

  function renderConflicts() {
    return (
      <section className="admin-panel">
        <div className="admin-panel-heading"><div><p className="admin-kicker">SCHEDULE VALIDATION</p><h2>{isAcademicAdmin ? 'Cross-department conflicts' : 'Department conflicts'}</h2><p>Review each issue and mark it resolved when the schedule is updated.</p></div></div>
        {visibleConflicts.length ? (
          <div className="conflict-list">
            {visibleConflicts.map((item) => (
              <article className={`conflict-row${item.status === 'Resolved' ? ' is-resolved' : ''}`} key={item.id}>
                <span className="conflict-indicator" aria-hidden="true" />
                <div className="conflict-info"><div className="conflict-title"><strong>{item.type}</strong><span className={`conflict-status ${item.status === 'Resolved' ? 'is-resolved' : 'is-open'}`}>{item.status}</span></div><p>{item.detail}</p><small>{item.day} · {item.time} · {item.schedules}</small></div>
                {item.status === 'Open' && (item.isCrossDepartment && !isAcademicAdmin
                  ? <span className="request-count" title="Cross-department conflicts are resolved by an Academic Admin">Academic admin only</span>
                  : <button className="admin-secondary-button" type="button" disabled={resolvingConflictId === item.id} onClick={() => resolveConflict(item.id)}>{resolvingConflictId === item.id ? 'Applying fix…' : 'Resolve'}</button>)}
              </article>
            ))}
          </div>
        ) : <div className="admin-empty-state">No conflicts in this schedule.</div>}
      </section>
    )
  }

  function renderApprovals() {
    const approvalItems = visibleSchedules.filter((item) => isAcademicAdmin
      ? ['Awaiting approval', 'Under review'].includes(item.status)
      : ['Draft', 'Returned for changes', 'Approved'].includes(item.status))

    function requestReviewAction(item, status) {
      if (status === 'Rejected') {
        const rejectionReason = window.prompt('Enter the rejection reason:')
        if (!rejectionReason?.trim()) return
        updateScheduleStatus([item.id], status, { rejectionReason })
      } else if (status === 'Returned for changes') {
        const reviewComments = window.prompt('Describe the changes required:')
        if (!reviewComments?.trim()) return
        updateScheduleStatus([item.id], status, { reviewComments })
      } else {
        updateScheduleStatus([item.id], status)
      }
    }

    return (
      <section className="admin-panel">
        <div className="admin-panel-heading"><div><p className="admin-kicker">SCHEDULE GOVERNANCE</p><h2>{isAcademicAdmin ? 'Timetable review' : 'Department timetable lifecycle'}</h2><p>{isAcademicAdmin ? 'Review submitted timetables, then approve, reject, or return them.' : 'Submit drafts, revise returned timetables, or publish approved timetables.'}</p></div></div>
        {approvalConflicts.length > 0 && <ul className="schedule-conflict-list" role="alert">{approvalConflicts.map((item, index) => <li key={`${item.type}-${item.entryId ?? index}`}><strong>{item.type.replaceAll('_', ' ')}</strong><span>{item.message}</span></li>)}</ul>}
        {approvalItems.length ? (
          <div className="admin-table-scroll">
            <table className="admin-table approval-table">
              <thead>
                <tr><th className="schedule-index-heading">S. No.</th><th>Department</th><th>Class</th><th>Review trail</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {approvalItems.map((item, index) => (
                  <tr key={item.id}>
                    <td className="schedule-index">{index + 1}</td>
                    <td><strong>{item.department}</strong></td>
                    <td><strong>{item.subject}</strong><span>{item.day}, {item.start} · {item.room}</span></td>
                    <td>
                      <div className="approval-trail">
                        {item.submittedAt && <span>Submitted by {item.submittedBy || 'Administrator'} · {new Date(item.submittedAt).toLocaleString()}</span>}
                        {item.reviewedAt && <span>Reviewed by {item.reviewedBy || 'Administrator'} · {new Date(item.reviewedAt).toLocaleString()}</span>}
                        {item.approvedAt && <span>Approved by {item.approvedBy || 'Administrator'} · {new Date(item.approvedAt).toLocaleString()}</span>}
                        {item.rejectionReason && <span className="approval-review-note">Rejection reason: {item.rejectionReason}</span>}
                        {item.reviewComments && <span className="approval-review-note">Review comments: {item.reviewComments}</span>}
                        {!item.submittedAt && !item.reviewedAt && !item.approvedAt && !item.rejectionReason && !item.reviewComments && <span>No review activity yet</span>}
                      </div>
                    </td>
                    <td><span className={`status-pill status-${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span></td>
                    <td>
                      <div className="approval-action-buttons">
                        {isAcademicAdmin && item.status === 'Awaiting approval' && <button className="approval-action is-neutral" type="button" onClick={() => requestReviewAction(item, 'Under review')}>Review</button>}
                        {isAcademicAdmin && item.status === 'Under review' && <>
                          <button className="approval-action is-positive" type="button" onClick={() => requestReviewAction(item, 'Approved')}>Approve</button>
                          <button className="approval-action is-neutral" type="button" onClick={() => requestReviewAction(item, 'Returned for changes')}>Return for changes</button>
                          <button className="approval-action is-danger" type="button" onClick={() => requestReviewAction(item, 'Rejected')}>Reject</button>
                        </>}
                        {!isAcademicAdmin && ['Draft', 'Returned for changes'].includes(item.status) && <button className="approval-action is-primary" type="button" onClick={() => updateScheduleStatus([item.id], 'Awaiting approval')}>Submit</button>}
                        {!isAcademicAdmin && item.status === 'Approved' && <button className="approval-action is-primary" type="button" onClick={() => updateScheduleStatus([item.id], 'Published')}>Publish</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="admin-empty-state">No timetables are awaiting action.</div>}
      </section>
    )
  }

  function renderFaculty() {
    return (
      <section className="admin-panel">
        <div className="admin-panel-heading"><div><p className="admin-kicker">FACULTY PLANNING</p><h2>Faculty availability</h2><p>Update availability before assigning teaching sessions.</p></div></div>
        <div className="admin-table-scroll"><table className="admin-table wide"><colgroup><col style={{ width: '6%' }} /><col style={{ width: '22%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /><col style={{ width: '18%' }} /></colgroup><thead><tr><th className="schedule-index-heading">S. No.</th><th>Faculty member</th><th>Department</th><th>Available days</th><th>Availability</th></tr></thead><tbody>
          {visibleFaculty.map((item, index) => <tr key={item.id}><td className="schedule-index">{index + 1}</td><td><strong>{item.name}</strong></td><td>{item.department}</td><td>{item.days}</td><td><button className={`availability-toggle${item.available ? ' is-available' : ''}`} type="button" aria-pressed={item.available} onClick={() => toggleFacultyAvailability(item.id, item.available)}><i />{item.available ? 'Available' : 'Unavailable'}</button></td></tr>)}
        </tbody></table></div>
      </section>
    )
  }

  function renderFacultyWorkload() {
    if (workloadError) return <section className="admin-panel"><p className="admin-notice" role="alert">{workloadError}</p></section>
    if (!workloadReport) return <section className="admin-panel"><p className="admin-empty-state" role="status">Loading faculty workload...</p></section>
    const { faculty: facultyWorkloads, overloadedFaculty } = workloadReport
    return (
      <>
        <section className="admin-panel workload-panel">
          <div className="admin-panel-heading"><div><p className="admin-kicker">CAPACITY WATCH</p><h2>Overloaded faculty</h2><p>Published weekly hours exceed the configured teaching maximum.</p></div></div>
          {overloadedFaculty.length ? <ul className="overloaded-faculty-list">{overloadedFaculty.map((item) => <li key={item.facultyId}><strong>{item.faculty}</strong><span>{item.department} · {item.weeklyTeachingHours} / {item.maximumAllowedHours} h · {item.utilizationPercentage}%</span></li>)}</ul> : <div className="admin-empty-state">No faculty are over their configured teaching hours.</div>}
        </section>
        <section className="admin-panel workload-panel">
          <div className="admin-panel-heading"><div><p className="admin-kicker">PUBLISHED TIMETABLE</p><h2>Faculty workload</h2><p>Hours and class counts are calculated from published entries only.</p></div></div>
          <div className="admin-table-scroll"><table className="admin-table workload-table"><thead><tr><th className="schedule-index-heading">S. No.</th><th>Faculty member</th><th>Department</th><th>Weekly hours</th><th>Daily hours</th><th>Classes</th><th>Maximum</th><th>Utilization</th><th>Load</th></tr></thead><tbody>
            {facultyWorkloads.map((item, index) => <tr key={item.facultyId}>
              <td className="schedule-index">{index + 1}</td>
              <td><strong>{item.faculty}</strong><span>{item.email}</span></td><td>{item.department}</td><td>{item.weeklyTeachingHours} h</td>
              <td>{item.dailyTeachingHours.filter((day) => day.hours > 0).map((day) => `${day.day.slice(0, 3)} ${day.hours}`).join(' · ') || 'No classes'}</td>
              <td>{item.numberOfClasses}</td><td>{item.maximumAllowedHours} h</td><td>{item.utilizationPercentage}%</td>
              <td><span className={`status-pill workload-${item.workloadStatus.toLowerCase().replaceAll(' ', '-')}`}>{item.workloadStatus}</span></td>
            </tr>)}
            {!facultyWorkloads.length && <tr><td className="admin-empty-state" colSpan="9">No active faculty records.</td></tr>}
          </tbody></table></div>
        </section>
      </>
    )
  }

  function renderChangeRequests() {
    return (
      <>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><p className="admin-kicker">FACULTY SCHEDULE SUPPORT</p><h2>Timetable change requests</h2><p>Review requested changes to assigned classes and labs.</p></div><span className={`request-count${pendingChangeRequests.length ? '' : ' is-empty'}`}>{pendingChangeRequests.length} pending</span></div>
          {changeRequests.length ? (
            <div className="admin-table-scroll"><table className="admin-table change-request-table"><thead><tr><th className="schedule-index-heading">S. No.</th><th>Faculty member</th><th>Assigned class</th><th>Current time</th><th>Requested change</th><th>Reason</th><th>Status</th><th>Review</th></tr></thead><tbody>
              {changeRequests.map((item, index) => (
                <tr key={item.id}>
                  <td className="schedule-index">{index + 1}</td>
                  <td><strong>{item.facultyName}</strong></td>
                  <td><strong>{item.subject}</strong><span>{item.code}</span></td>
                  <td><strong>{item.day}</strong><span>{item.start}–{item.end}</span></td>
                  <td className="change-request-copy">{item.proposedChange}{customAnswerSummary(item.customFields) && <span className="request-custom-answer">{customAnswerSummary(item.customFields)}</span>}</td>
                  <td className="change-request-copy">{item.reason}</td>
                  <td><span className={`request-status is-${item.status.toLowerCase()}`}>{item.status}</span></td>
                  <td>{item.status === 'Pending' ? <div className="request-review-actions"><button type="button" onClick={() => reviewChangeRequest(item.id, 'Approved')}>Approve</button><button type="button" onClick={() => reviewChangeRequest(item.id, 'Declined')}>Decline</button></div> : item.reviewedBy || 'Reviewed'}</td>
                </tr>
              ))}
            </tbody></table></div>
          ) : <div className="admin-empty-state">No faculty change requests have been submitted.</div>}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-heading"><div><p className="admin-kicker">FACULTY LEAVE SUPPORT</p><h2>Faculty leave requests</h2><p>Approve or decline leave requested by your teaching staff.</p></div><span className={`request-count${pendingLeaveRequests.length ? '' : ' is-empty'}`}>{pendingLeaveRequests.length} pending</span></div>
          {leaveRequests.length ? (
            <div className="admin-table-scroll"><table className="admin-table change-request-table"><thead><tr><th className="schedule-index-heading">S. No.</th><th>Faculty member</th><th>Leave type</th><th>Dates</th><th>Reason</th><th>Status</th><th>Review</th></tr></thead><tbody>
              {leaveRequests.map((item, index) => (
                <tr key={item.id}>
                  <td className="schedule-index">{index + 1}</td>
                  <td><strong>{item.facultyName}</strong></td>
                  <td>{item.leaveType}</td>
                  <td><strong>{formatLeaveRange(item.startDate, item.endDate)}</strong>{item.numberOfDays > 0 && <span>{item.numberOfDays === 1 ? '1 day' : `${item.numberOfDays} days`}</span>}</td>
                  <td className="change-request-copy">{item.reason}{customAnswerSummary(item.customFields) && <span className="request-custom-answer">{customAnswerSummary(item.customFields)}</span>}</td>
                  <td><span className={`request-status is-${item.status.toLowerCase()}`}>{item.status}</span></td>
                  <td>{item.status === 'Pending' ? <div className="request-review-actions"><button type="button" onClick={() => reviewLeaveRequest(item.id, 'Approved')}>Approve</button><button type="button" onClick={() => reviewLeaveRequest(item.id, 'Declined')}>Decline</button></div> : item.reviewedBy || 'Reviewed'}</td>
                </tr>
              ))}
            </tbody></table></div>
          ) : <div className="admin-empty-state">No faculty leave requests have been submitted.</div>}
        </section>
      </>
    )
  }

  function renderSettings() {
    const orderedSlots = [...timeSlots].sort((left, right) => weekdays.indexOf(left.day) - weekdays.indexOf(right.day)
      || left.sequence - right.sequence)
    const countSlotsFor = (day) => orderedSlots.filter((slot) => slot.day === day).length
    const daysWithSlots = weekdays.filter((day) => countSlotsFor(day) > 0)
    const activeSlotDay = weekdays.includes(slotDayView)
      ? slotDayView
      : (daysWithSlots.includes(todayName) ? todayName : daysWithSlots[0] || workingDays[0] || weekdays[0])
    const daySlots = orderedSlots.filter((slot) => slot.day === activeSlotDay)
    function moveSlotToDay(id, day) {
      updateTimeSlot(id, 'day', day)
      setPickedSlotId(null)
      setSlotDayView(day)
    }
    return (
      <section className="admin-panel settings-panel">
        <div className="admin-panel-heading">
          <div><p className="admin-kicker">INSTITUTION CALENDAR</p><h2>Working days &amp; time slots</h2><p>Set the days and teaching periods available to every department.</p></div>
        </div>
        <div className="settings-grid">
          <div className="settings-block settings-block-slots">
            <div className="time-slots-heading">
              <div><h3>Time slots</h3><p className="settings-hint">Use the switch on each day to make it a working day. Pick a day to edit its periods.</p></div>
              <button className="admin-secondary-button" type="button" onClick={() => addTimeSlot(activeSlotDay)}>Add time slot</button>
            </div>
            <div className="slot-day-tabs" role="tablist" aria-label="Days of the week">
              {weekdays.map((day) => {
                const slotCount = countSlotsFor(day)
                const isActive = day === activeSlotDay
                const isWorking = workingDays.includes(day)
                return (
                  <div className={`slot-day-card${isActive ? ' is-active' : ''}${isWorking ? ' is-working' : ' is-off'}`} key={day}>
                    <button
                      className="slot-day-tab"
                      type="button"
                      role="tab"
                      id={`slot-tab-${day}`}
                      aria-selected={isActive}
                      aria-controls="slot-day-panel"
                      aria-label={`${day}, ${slotCount} slot${slotCount === 1 ? '' : 's'}`}
                      onClick={() => { setSlotDayView(day); setPickedSlotId(null) }}
                    >
                      <strong>{day.slice(0, 3)}</strong>
                      <span>{slotCount || '–'}</span>
                    </button>
                    <label className="slot-day-switch" title={isWorking ? `${day} is a working day. Click to turn it off.` : `${day} is not a working day. Click to turn it on.`}>
                      <input type="checkbox" checked={isWorking} onChange={() => toggleWorkingDay(day)} aria-label={`${day} is a working day`} />
                      <i aria-hidden="true" />
                      <em>{isWorking ? 'Working' : 'Off'}</em>
                    </label>
                  </div>
                )
              })}
            </div>
            <section className="slot-day-panel" role="tabpanel" id="slot-day-panel" aria-labelledby={`slot-tab-${activeSlotDay}`}>
              <header className="slot-day-heading">
                <strong>{activeSlotDay}</strong>
                <span>{daySlots.length} period{daySlots.length === 1 ? '' : 's'}{activeSlotDay === todayName ? ' · Today' : ''}</span>
                {!workingDays.includes(activeSlotDay) && <em>Not a working day</em>}
              </header>
              {daySlots.length ? (
                <>
                <p className={`slot-move-hint${pickedSlotId ? ' is-active' : ''}`}>
                  {pickedSlotId
                    ? 'Card picked. Click another card to place it there. Click the picked card again to cancel.'
                    : 'Click a card to pick it, then click another card to place it. You can also drag the handle.'}
                </p>
                <div className={`slot-card-grid${pickedSlotId ? ' is-picking' : ''}`}>
                  {daySlots.map((slot) => (
                    <article
                      className={`slot-card slot-card--${slot.type.toLowerCase()}${slot.status === 'Inactive' ? ' is-inactive' : ''}${pickedSlotId === slot.id ? ' is-picked' : ''}`}
                      key={slot.id}
                      onClick={(event) => {
                        if (event.target.closest('input, select, button, label, option')) return
                        if (pickedSlotId === slot.id) setPickedSlotId(null)
                        else if (pickedSlotId) { placeTimeSlot(pickedSlotId, slot.id); setPickedSlotId(null) }
                        else setPickedSlotId(slot.id)
                      }}
                      onDragOver={(event) => { if (pickedSlotId && pickedSlotId !== slot.id) event.preventDefault() }}
                      onDrop={(event) => {
                        event.preventDefault()
                        const draggedId = pickedSlotId || event.dataTransfer.getData('text/plain')
                        if (draggedId && draggedId !== slot.id) placeTimeSlot(draggedId, slot.id)
                        setPickedSlotId(null)
                      }}
                    >
                      <header className="slot-card-head">
                        <span
                          className="slot-card-grip"
                          draggable
                          title="Drag to move this card"
                          aria-hidden="true"
                          onDragStart={(event) => { setPickedSlotId(slot.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', slot.id) }}
                          onDragEnd={() => setPickedSlotId(null)}
                        >⠿</span>
                        <span className="slot-card-index" aria-hidden="true">{String(slot.sequence).padStart(2, '0')}</span>
                        <span className="slot-card-time">
                          <input aria-label={`${slot.day} slot ${slot.sequence} start time`} type="time" value={slot.start} onChange={(event) => updateTimeSlot(slot.id, 'start', event.target.value)} />
                          <em aria-hidden="true">–</em>
                          <input aria-label={`${slot.day} slot ${slot.sequence} end time`} type="time" value={slot.end} onChange={(event) => updateTimeSlot(slot.id, 'end', event.target.value)} />
                        </span>
                        <div className="slot-card-actions"><button type="button" aria-label={`Remove ${slot.day} slot ${slot.sequence}`} title="Remove slot" onClick={() => { removeTimeSlot(slot.id); setPickedSlotId(null) }}>×</button></div>
                      </header>
                      <div className="slot-card-meta">
                        <label className="slot-card-field slot-card-type"><span>Type</span><select aria-label={`${slot.day} slot ${slot.sequence} type`} value={slot.type} onChange={(event) => updateTimeSlot(slot.id, 'type', event.target.value)}><option>CLASS</option><option>BREAK</option><option>LUNCH</option></select></label>
                        <label className="slot-card-field slot-card-status"><span>Status</span><select aria-label={`${slot.day} slot ${slot.sequence} status`} value={slot.status} onChange={(event) => updateTimeSlot(slot.id, 'status', event.target.value)}><option>Active</option><option>Inactive</option></select></label>
                        <label className="slot-card-field slot-card-move"><span>Day</span><select aria-label={`Move slot ${slot.sequence} to another day`} value={slot.day} onChange={(event) => moveSlotToDay(slot.id, event.target.value)}>{weekdays.map((dayOption) => <option key={dayOption} value={dayOption}>{dayOption.slice(0, 3)}</option>)}</select></label>
                      </div>
                    </article>
                  ))}
                </div>
                </>
              ) : (
                <div className="slot-day-empty">
                  <p>No time slots on {activeSlotDay} yet.</p>
                  <button className="admin-secondary-button" type="button" onClick={() => addTimeSlot(activeSlotDay)}>Add the first slot</button>
                </div>
              )}
            </section>
          </div>
        </div>
        <div className="settings-save-bar">
          <p className={calendarDirty ? 'is-dirty' : ''}><i aria-hidden="true" />{calendarDirty ? 'Unsaved changes — save to apply them to every timetable.' : 'Everything is saved. Changes apply once saved.'}</p>
          <button className="admin-primary-button" type="button" onClick={saveCalendar}>Save institution hours</button>
        </div>
      </section>
    )
  }

  return (
    <main className={`dashboard-page admin-dashboard-page${sidebarOpen ? '' : ' is-sidebar-collapsed'}`}>
      <header className="dashboard-header">
        <button className="sidebar-toggle" type="button" aria-label="Hide menu" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(false)}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
        <a className="dashboard-brand" href="#admin-dashboard"><span>Timetable Allocation<br />&amp; Management</span></a>
        <nav className="admin-tabs" aria-label="Admin dashboard sections">{tabs.map(([id, label]) => <button className={activeView === id ? 'is-active' : ''} type="button" key={id} aria-current={activeView === id ? 'page' : undefined} onClick={() => { setActiveView(id); setNotice('') }}>{label}{id === 'conflicts' && openConflicts.length > 0 && <span>{openConflicts.length}</span>}{id === 'change-requests' && pendingRequests > 0 && <span>{pendingRequests}</span>}</button>)}</nav>
        <div className="dashboard-account"><div className="account-copy"><span>{roleLabel}</span><strong>{session.identity}</strong></div><button className="sign-out-button" type="button" onClick={onSignOut}>Sign out</button></div>
      </header>

      {!sidebarOpen && <button className="sidebar-reopen" type="button" aria-label="Show menu" onClick={() => setSidebarOpen(true)}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>}

      <div className="admin-dashboard-content" id="admin-dashboard">
        <section className="admin-welcome"><div><p className="admin-kicker">SCHEDULING WORKSPACE · {roleLabel.toUpperCase()}</p><h1>{isAcademicAdmin ? 'Institution scheduling' : 'Department scheduling'}</h1><p>{isAcademicAdmin ? 'Coordinate schedules, standards, and approvals across departments.' : 'Build and review your department’s teaching timetable.'}</p></div></section>
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {activeView === 'overview' && renderOverview()}
        {activeView === 'manual-timetable' && <ManualTimetablePage session={session} />}
        {(activeView === 'timetable' || activeView === 'schedules') && <section className="admin-panel"><div className="admin-panel-heading"><div><p className="admin-kicker">{isAcademicAdmin ? 'INSTITUTION-WIDE SCHEDULING' : 'COURSE & RESOURCE ALLOCATION'}</p><h2>{isAcademicAdmin ? 'All department schedules' : `${department} timetable`}</h2><p>{isAcademicAdmin ? 'Review teaching schedules across all departments.' : 'Assign subjects, faculty, and rooms to each teaching slot.'}</p></div><div className="schedule-actions">{isAcademicAdmin && <select aria-label="Filter by department" value={scheduleFilter} onChange={(event) => setScheduleFilter(event.target.value)}><option>All departments</option>{departments.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>}{!isAcademicAdmin && <button className="admin-primary-button" type="button" onClick={() => setIsCreateOpen(true)}>Create timetable</button>}</div></div>{renderScheduleToolbar({ status: true, view: true })}{scheduleView === 'month' ? renderScheduleMonth() : renderScheduleBoard()}</section>}
        {activeView === 'faculty' && renderFaculty()}
        {activeView === 'faculty-workload' && renderFacultyWorkload()}
        {activeView === 'change-requests' && renderChangeRequests()}
        {activeView === 'conflicts' && renderConflicts()}
        {activeView === 'approvals' && renderApprovals()}
        {activeView === 'settings' && renderSettings()}
      </div>

      {isCreateOpen && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsCreateOpen(false) }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="create-timetable-heading">
            <div className="admin-modal-heading"><div><p className="admin-kicker">{department.toUpperCase()}</p><h2 id="create-timetable-heading">Create timetable entry</h2></div><button type="button" className="admin-modal-close" aria-label="Close dialog" onClick={() => setIsCreateOpen(false)}>×</button></div>
            <form className="admin-create-form" onSubmit={createSchedule}>
              <label>Subject<input name="subject" placeholder="e.g. Software Engineering" required /></label>
              <label>Course code<input name="code" placeholder="e.g. CSC 402" required /></label>
              <label>Faculty<select name="facultyId" required>{faculty.filter((item) => item.department === department).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Room<select name="roomId" required>{rooms.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.campus}</option>)}</select></label>
              <label>Student group<input name="group" placeholder="e.g. Year 2 · Group A" /></label>
              <label>Day<select name="day">{weekdays.slice(0, 5).map((day) => <option key={day}>{day}</option>)}</select></label>
              <div className="create-time-fields"><label>Start time<input name="start" type="time" defaultValue="08:00" required /></label><label>End time<input name="end" type="time" defaultValue="09:00" required /></label></div>
              {scheduleConflicts.length > 0 && <ul className="schedule-conflict-list" role="alert">{scheduleConflicts.map((item, index) => <li key={`${item.type}-${item.existingEntryId ?? index}`}><strong>{item.type.replaceAll('_', ' ')}</strong><span>{item.message}</span></li>)}</ul>}
              <div className="admin-modal-actions"><button className="admin-secondary-button" type="button" onClick={() => setIsCreateOpen(false)}>Cancel</button><button className="admin-primary-button" type="submit">Add to draft timetable</button></div>
            </form>
          </section>
        </div>
      )}

      {calendarDetail && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCalendarDetail(null) }}>
          <section className="admin-modal admin-calendar-popup" role="dialog" aria-modal="true" aria-labelledby="calendar-popup-heading">
            <button type="button" className="admin-modal-close" aria-label="Close dialog" onClick={() => setCalendarDetail(null)}>×</button>
            {calendarDetail.type === 'day' ? (
              <>
                <p className="admin-kicker">DAY OVERVIEW</p>
                <h2 id="calendar-popup-heading">{calendarDetail.day}</h2>
                <p className="admin-popup-sub">{calendarDetail.items.length} {calendarDetail.items.length === 1 ? 'class' : 'classes'} scheduled</p>
                {calendarDetail.items.length > 0 ? (
                  <ul className="admin-popup-class-list">
                    {calendarDetail.items.map((item) => (
                      <li key={item.id}>
                        <button type="button" className="admin-popup-class-row" onClick={() => setCalendarDetail({ type: 'class', item })}>
                          <span className="admin-popup-time">{item.start} – {item.end}</span>
                          <span className="admin-popup-copy"><strong>{item.subject}</strong><small>{item.code} · {item.faculty}</small></span>
                          <span className="admin-popup-room">{item.room}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="admin-popup-sub">No classes scheduled for this day.</p>}
              </>
            ) : (
              <>
                <p className="admin-kicker">CLASS DETAILS</p>
                <h2 id="calendar-popup-heading">{calendarDetail.item.subject}</h2>
                <p className="admin-popup-sub">{calendarDetail.item.code} · {calendarDetail.item.department}</p>
                <dl className="schedule-detail-list">
                  <div><dt>Day</dt><dd>{calendarDetail.item.day}</dd></div>
                  <div><dt>Time</dt><dd>{calendarDetail.item.start} – {calendarDetail.item.end}</dd></div>
                  <div><dt>Faculty</dt><dd>{calendarDetail.item.faculty}</dd></div>
                  <div><dt>Room</dt><dd>{calendarDetail.item.room}</dd></div>
                  <div><dt>Student group</dt><dd>{calendarDetail.item.group || 'Not set'}</dd></div>
                  <div><dt>Status</dt><dd><span className={`status-pill status-${calendarDetail.item.status.toLowerCase().replaceAll(' ', '-')}`}>{calendarDetail.item.status}</span></dd></div>
                </dl>
                <div className="admin-modal-actions">
                  <button className="admin-secondary-button" type="button" onClick={() => setCalendarDetail(null)}>Close</button>
                  {calendarDetail.item.status === 'Draft' && (
                    <button
                      className="admin-primary-button"
                      type="button"
                      onClick={() => { const draft = calendarDetail.item; setCalendarDetail(null); setApprovalConflicts([]); setReviewSchedule(draft) }}
                    >
                      Review timetable
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {reviewSchedule && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReviewSchedule(null) }}>
          <section className="admin-modal schedule-detail-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-detail-heading">
            <div className="admin-modal-heading"><div><p className="admin-kicker">DRAFT TIMETABLE</p><h2 id="schedule-detail-heading">{reviewSchedule.subject}</h2></div><button type="button" className="admin-modal-close" aria-label="Close dialog" onClick={() => setReviewSchedule(null)}>×</button></div>
            <dl className="schedule-detail-list">
              <div><dt>Course code</dt><dd>{reviewSchedule.code}</dd></div>
              <div><dt>Day</dt><dd>{reviewSchedule.day}</dd></div>
              <div><dt>Time</dt><dd>{reviewSchedule.start} – {reviewSchedule.end}</dd></div>
              <div><dt>Faculty</dt><dd>{reviewSchedule.faculty}</dd></div>
              <div><dt>Room</dt><dd>{reviewSchedule.room}</dd></div>
              <div><dt>Department</dt><dd>{reviewSchedule.department}</dd></div>
              <div><dt>Student group</dt><dd>{reviewSchedule.group || 'Not set'}</dd></div>
              <div><dt>Status</dt><dd><span className={`status-pill status-${reviewSchedule.status.toLowerCase().replaceAll(' ', '-')}`}>{reviewSchedule.status}</span></dd></div>
            </dl>
            {reviewSchedule.rejectionReason && <p className="approval-review-note">Rejection reason: {reviewSchedule.rejectionReason}</p>}
            {approvalConflicts.length > 0 && <ul className="schedule-conflict-list" role="alert">{approvalConflicts.map((item, index) => <li key={`${item.type}-${item.entryId ?? index}`}><strong>{item.type.replaceAll('_', ' ')}</strong><span>{item.message}</span></li>)}</ul>}
            <div className="admin-modal-actions">
              <button className="admin-secondary-button" type="button" onClick={() => setReviewSchedule(null)}>Close</button>
              <button className="admin-primary-button" type="button" onClick={approveReviewedSchedule}>Approve timetable</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

export default AdminDashboardPage