import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, configurarSesion } from './api.js'

const CLAVE = 'gestion-hogar.sesion'
const Contexto = createContext(null)

function leerGuardada() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE))
    if (s?.token && new Date(s.expira) > new Date()) return s
  } catch {
    /* sin sesión guardada */
  }
  return null
}

export function SesionProvider({ children }) {
  const [sesion, setSesion] = useState(() => {
    const s = leerGuardada()
    configurarSesion(s?.token ?? null)
    return s
  })

  const salir = useCallback(() => {
    try { localStorage.removeItem(CLAVE) } catch { /* nada */ }
    configurarSesion(null)
    setSesion(null)
  }, [])

  useEffect(() => {
    configurarSesion(sesion?.token ?? null, salir)
  }, [sesion, salir])

  const entrar = useCallback(async (usuario, clave) => {
    const r = await api.rpc('login', { usuario: usuario.trim().toLowerCase(), clave })
    const nueva = { token: r.token, expira: r.expira, usuario: usuario.trim().toLowerCase() }
    try { localStorage.setItem(CLAVE, JSON.stringify(nueva)) } catch { /* nada */ }
    configurarSesion(nueva.token, salir)
    setSesion(nueva)
  }, [salir])

  const valor = useMemo(() => ({ sesion, entrar, salir }), [sesion, entrar, salir])
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useSesion() {
  return useContext(Contexto)
}
