import { useState } from 'react'
import { useSesion } from './sesion.jsx'
import { Aviso, Boton, Campo, Entrada } from './ui.jsx'

export default function Login() {
  const { entrar } = useSesion()
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      await entrar(usuario, clave)
    } catch (err) {
      setError(err.codigo === '28P01' ? 'Usuario o contraseña incorrectos.' : err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={enviar} className="w-full max-w-sm space-y-5">
        <div className="text-center">
          <img src="/icono.svg" alt="" className="mx-auto size-16" />
          <h1 className="mt-3 text-2xl font-semibold">Gestión Hogar</h1>
          <p className="text-stone-500 dark:text-stone-400">Entra con tu usuario de la aplicación</p>
        </div>
        <Aviso>{error}</Aviso>
        <Campo etiqueta="Usuario">
          <Entrada value={usuario} onChange={(e) => setUsuario(e.target.value)}
            autoComplete="username" autoCapitalize="none" autoCorrect="off" required autoFocus />
        </Campo>
        <Campo etiqueta="Contraseña">
          <Entrada type="password" value={clave} onChange={(e) => setClave(e.target.value)}
            autoComplete="current-password" required />
        </Campo>
        <Boton type="submit" className="w-full" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Boton>
      </form>
    </main>
  )
}
