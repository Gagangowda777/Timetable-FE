import { useState } from 'react'
import { apiRequest } from '../api.js'
import './LoginPage.css'

const roles = [
  { id: 'student', label: 'Student', identity: 'Student email', email: 'student@demo.edu' },
  { id: 'faculty', label: 'Faculty', identity: 'Faculty email', email: 'faculty@demo.edu' },
  { id: 'department-admin', label: 'Dept admin', identity: 'Department admin email', email: 'department.admin@demo.edu' },
  { id: 'academic-admin', label: 'Academic admin', identity: 'Academic admin email', email: 'academic.admin@demo.edu' },
  { id: 'super-admin', label: 'Super admin', identity: 'Super admin email', email: 'super.admin@demo.edu' },
]

// Development only: seeded demo password. A production build starts with empty fields.
const DEV_PASSWORD = 'CampusDemo!2026'
const DEV_LOGIN = import.meta.env.DEV

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.7" />
      <path d="M6.3 7.9A16.8 16.8 0 0 0 2 12s3.5 6 10 6a9.6 9.6 0 0 0 3.6-.7" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="10" width="16" height="10" rx="2.5" />
      <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
    </svg>
  )
}

function LoginPage({ onLogin }) {
  const [role, setRole] = useState('student')
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [emailValue, setEmailValue] = useState(DEV_LOGIN ? roles[0].email : '')
  const [passwordValue, setPasswordValue] = useState(DEV_LOGIN ? DEV_PASSWORD : '')

  function handleRoleClick(item) {
    setRole(item.id)
    setNotice('')
    if (DEV_LOGIN) {
      setEmailValue(item.email)
      setPasswordValue(DEV_PASSWORD)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setNotice('')
    try {
      const { token, user } = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email: emailValue, password: passwordValue },
      })
      onLogin({ token, user, remember: false })
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand">
        <span className="login-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </span>
        <span>Timetable Allocation &amp; Management</span>
      </div>

      <section className="login-card" aria-labelledby="login-heading">
        <p className="login-badge">TIMETABLE · CAMPUS PORTAL</p>
        <h1 id="login-heading" className="login-title">Sign in</h1>
        <p className="login-intro">Sign in with your institutional account to continue</p>

        <form className="login-form" onSubmit={handleSubmit}>
          <p className="login-label" id="role-label">SIGN IN AS</p>
          <div className="role-picker" role="group" aria-labelledby="role-label">
            {roles.map((item) => (
              <button
                className={`role-option${role === item.id ? ' is-selected' : ''}`}
                key={item.id}
                type="button"
                aria-pressed={role === item.id}
                onClick={() => handleRoleClick(item)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="login-label" htmlFor="identity">EMAIL</label>
          <input
            className="login-input"
            id="identity"
            name="identity"
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder="you@campus.edu"
            value={emailValue}
            onChange={(event) => setEmailValue(event.target.value)}
            required
          />

          <label className="login-label" htmlFor="password">PASSWORD</label>
          <div className="password-field">
            <input
              className="login-input"
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={passwordValue}
              onChange={(event) => setPasswordValue(event.target.value)}
              required
            />
            <button
              className="password-toggle"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeIcon /> : <EyeOffIcon />}
            </button>
          </div>

          <button className="submit-button" type="submit" disabled={submitting}>
            <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
            <span aria-hidden="true">&#8594;</span>
          </button>
          <p className="form-notice" role="status" aria-live="polite">{notice}</p>
        </form>

        {DEV_LOGIN && (
          <div className="demo-access">
            <span className="demo-access-label"><LockIcon /> Demo access</span>
            <code className="demo-access-code">{DEV_PASSWORD}</code>
          </div>
        )}

        <p className="login-footer">© 2026 Timetable Allocation &amp; Management</p>
      </section>
    </main>
  )
}

export default LoginPage
