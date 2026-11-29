import { useCallback, useEffect, useMemo, useState } from 'react'
import { enlace } from '../../core/router.js'
import { formatearFecha, textoDias } from '../../core/fechas.js'
import { Aviso, Boton, Cargando, Entrada, Selector } from '../../core/ui.jsx'
import { IconoBuscar, IconoCampanaOff, IconoClip, IconoMas, IconoRecargar } from '../../core/iconos.jsx'
import { listarDocumentos } from './datos.js'
import { ESTADOS, estadoVisual } from './estados.js'

const normalizar = (t) => (t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export default function ListaDocumentos() {
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState(null)       // clave de ESTADOS o null
  const [categoria, setCategoria] = useState('')
  const [busqueda, setBusqueda] = useState('')

  const cargar = useCallback(async () => {
    setError('')
    try {
      setDocs(await listarDocumentos())
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const conEstado = useMemo(
    () => (docs ?? []).map((d) => ({ ...d, visual: estadoVisual(d) })),
    [docs],
  )
  const recuento = useMemo(() => {
    const r = Object.fromEntries(Object.keys(ESTADOS).map((k) => [k, 0]))
    conEstado.forEach((d) => r[d.visual]++)
    return r
  }, [conEstado])
  const categorias = useMemo(
    () => [...new Set(conEstado.map((d) => d.categoria))].sort((a, b) => a.localeCompare(b, 'es')),
    [conEstado],
  )
  const visibles = useMemo(() => {
    const q = normalizar(busqueda)
    return conEstado
      .filter((d) => !filtro || d.visual === filtro)
      .filter((d) => !categoria || d.categoria === categoria)
      .filter((d) => !q || [d.titulo, d.titular, d.numero_referencia, d.notas, d.categoria].some((c) => normalizar(c).includes(q)))
      .sort((a, b) => ESTADOS[a.visual].orden - ESTADOS[b.visual].orden)
  }, [conEstado, filtro, categoria, busqueda])

  const alertas = recuento.caducado + recuento.urgente + recuento.por_renovar

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Documentos</h1>
          {docs && (
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {alertas === 0 ? 'Todo al día' : `${alertas} ${alertas === 1 ? 'necesita' : 'necesitan'} atención`}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Boton variante="fantasma" onClick={cargar} aria-label="Actualizar"><IconoRecargar /></Boton>
          <a href={enlace('documentos', 'nuevo')}
            className="hidden min-h-11 items-center gap-2 rounded-xl bg-marca-700 px-4 font-medium text-white hover:bg-marca-800 sm:inline-flex">
            <IconoMas /> Nuevo
          </a>
        </div>
      </div>

      <Aviso>{error}</Aviso>

      {docs === null && !error && <Cargando />}

      {docs && (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <Chip activo={!filtro} onClick={() => setFiltro(null)}>Todos · {docs.length}</Chip>
            {Object.entries(ESTADOS).map(([clave, e]) => recuento[clave] > 0 && (
              <Chip key={clave} activo={filtro === clave} onClick={() => setFiltro(filtro === clave ? null : clave)}>
                <span className={`size-2 rounded-full ${e.punto}`} /> {e.nombre} · {recuento[clave]}
              </Chip>
            ))}
          </div>

          {docs.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-[1fr_14rem]">
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-stone-400"><IconoBuscar /></span>
                <Entrada type="search" placeholder="Buscar por título, titular, referencia…" value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)} style={{ paddingLeft: '2.5rem' }} />
              </div>
              <Selector value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
                <option value="">Todas las categorías</option>
                {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
              </Selector>
            </div>
          )}

          {docs.length === 0 ? (
            <Vacio />
          ) : visibles.length === 0 ? (
            <p className="py-10 text-center text-stone-500">Ningún documento coincide con el filtro.</p>
          ) : (
            <ul className="space-y-2">
              {visibles.map((d) => <Tarjeta key={d.id} doc={d} />)}
            </ul>
          )}
        </>
      )}

      {/* Botón flotante en el móvil */}
      <a href={enlace('documentos', 'nuevo')} aria-label="Nuevo documento"
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-10 flex size-14 items-center justify-center rounded-2xl bg-marca-700 text-white shadow-lg active:bg-marca-900 sm:hidden">
        <IconoMas className="size-7" />
      </a>
    </section>
  )
}

function Chip({ activo, children, ...props }) {
  return (
    <button
      className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-sm ring-1 transition-colors ${
        activo
          ? 'bg-stone-900 text-white ring-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:ring-stone-100'
          : 'bg-white text-stone-700 ring-stone-300 dark:bg-stone-900 dark:text-stone-300 dark:ring-stone-700'
      }`}
      aria-pressed={activo}
      {...props}
    >{children}</button>
  )
}

function Tarjeta({ doc }) {
  const e = ESTADOS[doc.visual]
  const detalle = [doc.categoria, doc.titular, doc.numero_referencia].filter(Boolean).join(' · ')
  return (
    <li>
      <a href={enlace('documentos', doc.id)}
        className="flex items-stretch gap-3 rounded-xl border border-stone-200 bg-white p-3 pl-2 shadow-sm transition-colors hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800/60">
        <span className={`w-1 shrink-0 rounded-full ${e.punto}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 self-center">
          <p className="flex items-center gap-1.5 font-medium">
            <span className="truncate">{doc.titulo}</span>
            {doc.adjuntos > 0 && <span title={`${doc.adjuntos} adjunto(s)`} className="shrink-0 text-stone-400"><IconoClip className="size-4" /><span className="sr-only">({doc.adjuntos} adjuntos)</span></span>}
            {!doc.avisar && <span title="Sin avisos" className="shrink-0 text-stone-400"><IconoCampanaOff className="size-4" /><span className="sr-only">(sin avisos)</span></span>}
          </p>
          <p className="truncate text-sm text-stone-500 dark:text-stone-400">{detalle}</p>
        </div>
        <div className="shrink-0 text-right">
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${e.insignia}`}>
            {doc.estado === 'sin_caducidad' ? e.corto : textoDias(doc.dias_restantes)}
          </span>
          {doc.fecha_caducidad && (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">{formatearFecha(doc.fecha_caducidad)}</p>
          )}
        </div>
      </a>
    </li>
  )
}

function Vacio() {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
      <p className="font-medium">Aún no hay documentos</p>
      <p className="mt-1 text-sm text-stone-500">Empieza por el DNI, el pasaporte o el seguro del coche.</p>
      <a href={enlace('documentos', 'nuevo')}
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-marca-700 px-4 font-medium text-white">
        <IconoMas /> Añadir el primero
      </a>
    </div>
  )
}
