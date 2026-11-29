// Componentes de interfaz compartidos por todos los módulos.
import { useEffect, useId } from 'react'

export function Boton({ variante = 'primario', className = '', ...props }) {
  const estilos = {
    primario: 'bg-marca-700 text-white hover:bg-marca-800 active:bg-marca-900 disabled:bg-stone-400',
    secundario: 'bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800',
    peligro: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800',
    fantasma: 'text-stone-700 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800',
  }
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-medium transition-colors disabled:cursor-not-allowed ${estilos[variante]} ${className}`}
      {...props}
    />
  )
}

const estiloEntrada =
  'w-full min-h-11 rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-900 outline-none ' +
  'focus:border-marca-600 focus:ring-2 focus:ring-marca-600/25 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'

export function Campo({ etiqueta, ayuda, error, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-300">{etiqueta}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-sm text-red-600 dark:text-red-400">{error}</span>
      ) : ayuda ? (
        <span className="mt-1 block text-xs text-stone-500 dark:text-stone-400">{ayuda}</span>
      ) : null}
    </label>
  )
}

export const Entrada = (props) => <input className={estiloEntrada} {...props} />
export const Selector = (props) => <select className={estiloEntrada} {...props} />
export const Texto = (props) => <textarea className={`${estiloEntrada} min-h-24`} {...props} />

export function Aviso({ tipo = 'error', children }) {
  if (!children) return null
  const estilos = {
    error: 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/50 dark:text-red-200 dark:ring-red-900',
    info: 'bg-marca-50 text-marca-900 ring-marca-100 dark:bg-marca-900/30 dark:text-marca-100 dark:ring-marca-800',
  }
  return <div role="alert" className={`rounded-xl px-4 py-3 text-sm ring-1 ${estilos[tipo]}`}>{children}</div>
}

export function Cargando({ texto = 'Cargando…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-stone-500" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-stone-300 border-t-marca-600" />
      {texto}
    </div>
  )
}

export function Dialogo({ abierto, titulo, children, acciones, onCerrar }) {
  const id = useId()
  useEffect(() => {
    if (!abierto) return
    const esc = (e) => e.key === 'Escape' && onCerrar?.()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [abierto, onCerrar])
  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCerrar}>
      <div
        role="dialog" aria-modal="true" aria-labelledby={id}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={id} className="text-lg font-semibold">{titulo}</h2>
        <div className="mt-2 text-stone-600 dark:text-stone-300">{children}</div>
        <div className="mt-5 flex justify-end gap-2">{acciones}</div>
      </div>
    </div>
  )
}

export function Interruptor({ activo, onCambiar, deshabilitado, etiqueta, descripcion, extra }) {
  const id = useId()
  return (
    <div className={`flex items-center gap-4 py-3 ${deshabilitado ? 'opacity-60' : ''}`}>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="flex items-center gap-2 font-medium">{etiqueta}{extra}</label>
        {descripcion && <p className="text-sm text-stone-500 dark:text-stone-400">{descripcion}</p>}
      </div>
      <button
        id={id} type="button" role="switch" aria-checked={activo} disabled={deshabilitado}
        onClick={() => onCambiar(!activo)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed ${
          activo ? 'bg-marca-700' : 'bg-stone-300 dark:bg-stone-700'}`}
      >
        <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${activo ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </div>
  )
}
