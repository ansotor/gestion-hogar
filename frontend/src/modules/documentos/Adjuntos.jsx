// Fotos y PDFs de un documento. Se guardan en el PC de casa (servicio de
// archivos), nunca en la nube.
//
//  - Con documentoId: muestra y sube al momento.
//  - Sin documentoId (documento nuevo): guarda la lista en "pendientes" y el
//    formulario la sube al guardar (ver subirPendientes).
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../core/api.js'
import {
  MAX_MB, TIPOS_ADMITIDOS, esImagen, pedirEnlaces, quitarArchivo, subirArchivo, tamanoLegible,
} from '../../core/archivos.js'
import { prepararImagen } from '../../core/imagen.js'
import { Aviso, Boton } from '../../core/ui.jsx'
import {
  IconoCamara, IconoCerrar, IconoDescargar, IconoPapelera, IconoPdf, IconoSubir,
} from '../../core/iconos.jsx'

const RENOVAR_ENLACES_MS = 10 * 60 * 1000

export async function subirPendientes(documentoId, pendientes, alProgreso = () => {}) {
  const fallos = []
  for (let i = 0; i < pendientes.length; i++) {
    try {
      await subirArchivo(documentoId, pendientes[i].archivo, (p) => alProgreso((i + p) / pendientes.length))
    } catch (e) {
      fallos.push(`${pendientes[i].archivo.name}: ${e.message}`)
    }
  }
  return fallos
}

export default function Adjuntos({ documentoId, pendientes = [], setPendientes }) {
  const nuevo = !documentoId
  const [adjuntos, setAdjuntos] = useState(nuevo ? [] : null)
  const [enlaces, setEnlaces] = useState({})
  const pedidos = useRef(0)
  const [subiendo, setSubiendo] = useState([])     // [{clave, nombre, progreso}]
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState(null)      // adjunto que se está viendo
  const [quitando, setQuitando] = useState(false)
  const camara = useRef(null)
  const selector = useRef(null)

  const renovarEnlaces = useCallback(async (lista) => {
    const ids = lista.map((a) => a.id)
    const nuevos = await pedirEnlaces(ids)
    pedidos.current = Date.now()
    setEnlaces(nuevos)
    return nuevos
  }, [])

  useEffect(() => {
    if (nuevo) return
    let vivo = true
    api.get(`/documento_adjuntos?documento_id=eq.${encodeURIComponent(documentoId)}&order=creado_en`)
      .then(async (lista) => {
        if (!vivo) return
        setAdjuntos(lista)
        await renovarEnlaces(lista)
      })
      .catch((e) => vivo && setError(e.message))
    return () => { vivo = false }
  }, [documentoId, nuevo, renovarEnlaces])

  // Libera las vistas previas de los pendientes al salir.
  const vivos = useRef(pendientes)
  vivos.current = pendientes
  useEffect(() => () => vivos.current.forEach((p) => URL.revokeObjectURL(p.vista)), [])

  async function elegidos(e) {
    const archivos = [...(e.target.files ?? [])]
    e.target.value = ''
    if (archivos.length === 0) return
    setError('')
    const errores = []

    for (const original of archivos) {
      const archivo = await prepararImagen(original)
      if (archivo.size > MAX_MB * 1024 * 1024) {
        errores.push(`«${original.name}» ocupa ${tamanoLegible(archivo.size)} y el máximo es ${MAX_MB} MB.`)
        continue
      }
      if (nuevo) {
        setPendientes((p) => [...p, {
          clave: crypto.randomUUID(), archivo, vista: URL.createObjectURL(archivo),
          nombre_original: archivo.name, tipo_mime: archivo.type, tamano_bytes: archivo.size,
        }])
        continue
      }
      const clave = crypto.randomUUID()
      setSubiendo((s) => [...s, { clave, nombre: archivo.name, progreso: 0 }])
      try {
        const r = await subirArchivo(documentoId, archivo, (progreso) =>
          setSubiendo((s) => s.map((x) => (x.clave === clave ? { ...x, progreso } : x))))
        setAdjuntos((l) => (l.some((a) => a.id === r.id) ? l : [...l, r]))
        setEnlaces((m) => ({ ...m, [r.id]: r.enlace }))
        if (r.reutilizado) errores.push(`«${archivo.name}» ya estaba guardado: no se ha duplicado.`)
      } catch (err) {
        errores.push(`«${archivo.name}»: ${err.message}`)
      } finally {
        setSubiendo((s) => s.filter((x) => x.clave !== clave))
      }
    }
    if (errores.length) setError(errores.join(' '))
  }

  async function abrir(adjunto) {
    if (!nuevo && Date.now() - pedidos.current > RENOVAR_ENLACES_MS) {
      try { await renovarEnlaces(adjuntos) } catch (e) { setError(e.message); return }
    }
    setAbierto(adjunto)
  }

  async function quitar() {
    const a = abierto
    if (nuevo) {
      URL.revokeObjectURL(a.vista)
      setPendientes((p) => p.filter((x) => x.clave !== a.clave))
      setAbierto(null)
      return
    }
    setQuitando(true)
    try {
      await quitarArchivo(documentoId, a.id)
      setAdjuntos((l) => l.filter((x) => x.id !== a.id))
      setAbierto(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setQuitando(false)
    }
  }

  const lista = nuevo ? pendientes : adjuntos ?? []
  const urlDe = (a) => (nuevo ? a.vista : enlaces[a.id])

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Fotos y PDF{lista.length > 0 && ` · ${lista.length}`}</h2>
        <span className="text-xs text-stone-500 dark:text-stone-400">Se guardan en tu PC, no en la nube</span>
      </div>

      {error && <div className="mt-3"><Aviso>{error}</Aviso></div>}

      {adjuntos === null ? (
        <p className="py-4 text-sm text-stone-500">Cargando…</p>
      ) : (lista.length > 0 || subiendo.length > 0) && (
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {lista.map((a) => (
            <li key={a.clave ?? a.id}>
              <button type="button" onClick={() => abrir(a)}
                className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700"
                aria-label={`Ver ${a.nombre_original}`}>
                {esImagen(a.tipo_mime) && urlDe(a) && a.tipo_mime !== 'image/heic' ? (
                  <img src={urlDe(a)} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <span className="flex size-full flex-col items-center justify-center gap-1 p-2 text-stone-500">
                    <IconoPdf className="size-8 text-red-600 dark:text-red-400" />
                    <span className="line-clamp-2 break-all text-center text-[11px] leading-tight">{a.nombre_original}</span>
                  </span>
                )}
                {nuevo && (
                  <span className="absolute left-1 top-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-medium text-amber-900">
                    sin subir
                  </span>
                )}
              </button>
            </li>
          ))}
          {subiendo.map((s) => (
            <li key={s.clave} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-stone-100 p-2 ring-1 ring-stone-200 dark:bg-stone-800 dark:ring-stone-700">
              <span className="size-5 animate-spin rounded-full border-2 border-stone-300 border-t-marca-600" />
              <span className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
                <span className="block h-full bg-marca-600 transition-[width]" style={{ width: `${Math.round(s.progreso * 100)}%` }} />
              </span>
              <span className="text-[11px] text-stone-500">Subiendo…</span>
            </li>
          ))}
        </ul>
      )}

      {lista.length === 0 && subiendo.length === 0 && adjuntos !== null && (
        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
          Haz una foto del documento (por las dos caras si hace falta) o adjunta el PDF.
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Boton type="button" variante="secundario" onClick={() => camara.current?.click()}>
          <IconoCamara /> Hacer foto
        </Boton>
        <Boton type="button" variante="secundario" onClick={() => selector.current?.click()}>
          <IconoSubir /> Subir archivo
        </Boton>
      </div>
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onChange={elegidos} />
      <input ref={selector} type="file" accept={TIPOS_ADMITIDOS} multiple className="hidden" onChange={elegidos} />

      {abierto && (
        <Visor adjunto={abierto} url={urlDe(abierto)} nuevo={nuevo} quitando={quitando}
          onQuitar={quitar} onCerrar={() => setAbierto(null)} />
      )}
    </div>
  )
}

function Visor({ adjunto, url, nuevo, quitando, onQuitar, onCerrar }) {
  const [confirmar, setConfirmar] = useState(false)
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCerrar])

  const imagen = esImagen(adjunto.tipo_mime) && adjunto.tipo_mime !== 'image/heic'
  const descarga = nuevo ? url : url && `${url}&descargar=1`

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-stone-950 text-white" role="dialog" aria-modal="true"
      aria-label={adjunto.nombre_original}>
      <div className="flex items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        <p className="min-w-0 flex-1 truncate py-3 text-sm">
          {adjunto.nombre_original}
          <span className="text-white/60"> · {tamanoLegible(adjunto.tamano_bytes)}</span>
        </p>
        <button type="button" onClick={onCerrar} className="rounded-lg p-2 hover:bg-white/10" aria-label="Cerrar">
          <IconoCerrar className="size-6" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center p-2" onClick={onCerrar}>
        {imagen ? (
          <img src={url} alt={adjunto.nombre_original} className="max-h-full max-w-full object-contain"
            onClick={(e) => e.stopPropagation()} />
        ) : (
          <div className="flex flex-col items-center gap-4 text-center" onClick={(e) => e.stopPropagation()}>
            <IconoPdf className="size-20 text-red-400" />
            {url && (
              <a href={url} target="_blank" rel="noopener"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 font-medium text-stone-900">
                Abrir {adjunto.tipo_mime === 'application/pdf' ? 'el PDF' : 'el archivo'}
              </a>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2">
        {descarga && (
          <a href={descarga} download={adjunto.nombre_original}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 font-medium hover:bg-white/20">
            <IconoDescargar /> Descargar
          </a>
        )}
        {confirmar ? (
          <button type="button" disabled={quitando} onClick={onQuitar}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 font-medium hover:bg-red-700">
            {quitando ? 'Quitando…' : '¿Seguro? Quitar'}
          </button>
        ) : (
          <button type="button" onClick={() => setConfirmar(true)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 font-medium text-red-300 hover:bg-white/20">
            <IconoPapelera /> Quitar
          </button>
        )}
      </div>
    </div>
  )
}
