import { useState } from 'react'
import { MODULOS } from './modulos.js'
import { useSesion } from './sesion.jsx'
import { enlace } from './router.js'
import { Boton, Dialogo } from './ui.jsx'
import { IconoSalir } from './iconos.jsx'

export default function Layout({ moduloActual, children }) {
  const { sesion, salir } = useSesion()
  const [confirmarSalida, setConfirmarSalida] = useState(false)

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col sm:flex-row sm:max-w-5xl">
      {/* Navegación lateral en pantallas anchas */}
      <nav className="hidden w-56 shrink-0 flex-col gap-1 border-r border-stone-200 p-4 sm:flex dark:border-stone-800">
        <a href="#/" className="mb-4 flex items-center gap-2 px-2 font-semibold">
          <img src="/icono.svg" alt="" className="size-8" /> Gestión Hogar
        </a>
        {MODULOS.map((m) => <ElementoNav key={m.id} modulo={m} actual={m.id === moduloActual} ancho />)}
        <div className="mt-auto">
          <p className="px-2 pb-2 text-sm text-stone-500">Sesión: {sesion.usuario}</p>
          <Boton variante="fantasma" className="w-full justify-start" onClick={() => setConfirmarSalida(true)}>
            <IconoSalir /> Salir
          </Boton>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-stone-50/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur sm:hidden dark:border-stone-800 dark:bg-stone-950/90">
          <a href="#/" className="flex h-14 items-center gap-2 font-semibold">
            <img src="/icono.svg" alt="" className="size-7" /> Gestión Hogar
          </a>
          <button className="rounded-lg p-2 text-stone-600 dark:text-stone-300" aria-label="Salir"
            onClick={() => setConfirmarSalida(true)}>
            <IconoSalir />
          </button>
        </header>

        <main className="flex-1 px-4 pb-28 pt-4 sm:px-8 sm:pb-8 sm:pt-8">{children}</main>

        {/* Barra inferior en el móvil */}
        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden dark:border-stone-800 dark:bg-stone-900/95">
          {MODULOS.map((m) => <ElementoNav key={m.id} modulo={m} actual={m.id === moduloActual} />)}
        </nav>
      </div>

      <Dialogo abierto={confirmarSalida} titulo="¿Cerrar la sesión?" onCerrar={() => setConfirmarSalida(false)}
        acciones={<>
          <Boton variante="secundario" onClick={() => setConfirmarSalida(false)}>Cancelar</Boton>
          <Boton onClick={salir}>Salir</Boton>
        </>}>
        Tendrás que volver a escribir tu usuario y contraseña.
      </Dialogo>
    </div>
  )
}

function ElementoNav({ modulo, actual, ancho }) {
  const { Icono, nombre, activo } = modulo
  const color = actual
    ? 'text-marca-700 dark:text-marca-500'
    : activo ? 'text-stone-600 dark:text-stone-300' : 'text-stone-400 dark:text-stone-600'

  const contenido = ancho ? (
    <><Icono /> <span>{nombre}</span>{!activo && <Pronto />}</>
  ) : (
    <><Icono className="size-6" /><span className="text-xs">{nombre}</span>{!activo && <span className="text-[10px] leading-none">pronto</span>}</>
  )
  const clases = ancho
    ? `flex min-h-11 items-center gap-3 rounded-xl px-2 ${actual ? 'bg-marca-50 font-medium dark:bg-marca-900/30' : ''} ${color}`
    : `flex flex-1 flex-col items-center justify-center gap-0.5 py-2 ${color}`

  if (!activo) return <span className={clases} aria-disabled="true">{contenido}</span>
  return <a href={enlace(modulo.id)} className={clases} aria-current={actual ? 'page' : undefined}>{contenido}</a>
}

const Pronto = () => (
  <span className="ml-auto rounded-full bg-stone-200 px-2 py-0.5 text-[10px] text-stone-500 dark:bg-stone-800">pronto</span>
)
