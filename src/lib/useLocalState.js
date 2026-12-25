import { useEffect, useState } from 'react'
import { api, cachedUser, setCachedUser, setToken, getToken, clearSession } from './api'

export function useLocalState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw !== null ? JSON.parse(raw) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage may be unavailable */
    }
  }, [key, value])
  return [value, setValue]
}

/* Applies theme / motion / lite preferences to the document root. */
export function useAppearance() {
  const [theme, setTheme] = useLocalState('mt-theme-v2', 'light')
  const [motion, setMotion] = useLocalState('mt-motion', 'full')
  const [lite, setLite] = useLocalState('mt-lite', false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => {
    document.documentElement.dataset.motion = motion === 'reduced' ? 'reduced' : 'full'
  }, [motion])
  useEffect(() => {
    document.documentElement.dataset.lite = String(!!lite)
  }, [lite])

  return { theme, setTheme, motion, setMotion, lite, setLite }
}

/* Shared session store. The server owns the data; this keeps every component in step. */
const listeners = new Set()
let currentUser = cachedUser()
let booted = false
let booting = null

function publish(next) {
  currentUser = next
  setCachedUser(next)
  listeners.forEach((fn) => fn(next))
}

async function bootstrap() {
  if (booted) return
  booted = true
  if (!getToken()) {
    clearSession()
    publish(null)
    return
  }
  try {
    const { user } = await api('/auth/me')
    publish(user)
  } catch {
    publish(null)
  }
}

export function useAuth() {
  const [user, setUser] = useState(currentUser)
  const [ready, setReady] = useState(booted)

  useEffect(() => {
    let alive = true
    const fn = (u) => alive && setUser(u)
    listeners.add(fn)
    setUser(currentUser)
    if (!booting) {
      booting = bootstrap().finally(() => {
        booting = null
        if (alive) setReady(true)
      })
    } else {
      booting.then(() => alive && setReady(true))
    }
    const onSignedOut = () => publish(null)
    window.addEventListener('mt:signed-out', onSignedOut)
    return () => {
      alive = false
      listeners.delete(fn)
      window.removeEventListener('mt:signed-out', onSignedOut)
    }
  }, [])

  const apply = (payload) => {
    clearSession()
    setToken(payload.token)
    publish(payload.user)
    booted = true
    return payload.user
  }

  return {
    user,
    ready,
    signIn: async (email, password) => {
      /* A new sign-in never carries the previous account's token or cached user. */
      clearSession()
      publish(null)
      return apply(await api('/auth/login', { method: 'POST', body: { email, password } }))
    },
    signUp: async (name, email, password) => {
      clearSession()
      publish(null)
      return apply(await api('/auth/signup', { method: 'POST', body: { name, email, password } }))
    },
    signOut: async () => {
      try {
        if (getToken()) await api('/auth/logout', { method: 'POST' })
      } catch {
        /* the local session still clears */
      }
      clearSession()
      publish(null)
      booted = true
    },
    updateUser: (u) => publish(u),
    refresh: async () => {
      try {
        const { user: u } = await api('/auth/me')
        publish(u)
        return u
      } catch {
        return null
      }
    },
  }
}
