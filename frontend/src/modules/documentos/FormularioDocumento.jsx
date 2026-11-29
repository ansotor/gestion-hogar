import { useEffect, useState } from 'react'
import { ir } from '../../core/router.js'
import { hoyIso, sumarAnios, textoDias } from '../../core/fechas.js'
import { Aviso, Boton, Campo, Cargando, Dialogo, Entrada, Interruptor, Selector, Texto } from '../../core/ui.jsx'
import { IconoAtras, IconoPapelera } from '../../core/iconos.jsx'
import {
  actualizarDocumento, borrarDocumento, crearDocumento, listarCategorias, obtenerDocumento,
} from './datos.js'
import Adjuntos, { subirPendientes } from './Adjuntos.jsx'

const VACIO = {
  titulo: '', categoria_id: '', titular: '', numero_referencia: '',
  fecha_emision: '', fecha_caducidad: '', dias_preaviso: 30, notas: '', avisar: true,
}
const PREAVISOS = [7, 15, 30, 60, 90]
const VALIDEZ = [1, 5, 10]

// Días entre hoy y una fecha ISO, en hora local (solo para la vista previa;
// el valor oficial lo calcula PostgreSQL).
function diasHasta(iso) {
  const [a, m, d] = iso.split('-').map(Number)
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  return Math.round((new Date(a, m - 1, d) - hoy) / 86400000)
}

export default function FormularioDocumento({ id }) {
  const editando = Boolean(id)
  const [form, setForm] = useState(editando ? null : VACIO)
  const [categorias, setCategorias] = useState([])
  const [error, setError] = useState('')
  const [errores, setErrores] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [confirmarBorrado, setConfirmarBorrado] = useState(false)
  const [pendientes, setPendientes] = useState([])     // fotos de un documento nuevo, aún sin subir
  const [progreso, setProgreso] = useState(null)

  useEffect(() => {
    let vivo = true
    Promise.all([listarCategorias(), editando ? obtenerDocumento(id) : null])
      .then(([cats, doc]) => {
        if (!vivo) return
        setCategorias(cats)
        if (editando) {
          if (!doc) { setError('Este documento ya no existe.'); return }
          setForm(Object.fromEntries(Object.keys(VACIO).map((k) => [k, doc[k] ?? VACIO[k]])))
        } else {
          // Por defecto, la categoría "Otro" si existe.
          const otro = cats.find((c) => c.nombre === 'Otro')
          setForm((f) => ({ ...f, categoria_id: f.categoria_id || otro?.id || '' }))
        }
      })
      .catch((e) => vivo && setError(e.message))
    return () => { vivo = false }
  }, [id, editando])

  const cambiar = (campo) => (e) => {
    setForm((f) => ({ ...f, [campo]: e.target.value }))
    setErrores((er) => ({ ...er, [campo]: undefined }))
  }

  function validar() {
    const er = {}
    if (!form.titulo.trim()) er.titulo = 'Escribe un título.'
    if (!form.categoria_id) er.categoria_id = 'Elige una categoría.'
    if (form.fecha_emision && form.fecha_caducidad && form.fecha_caducidad < form.fecha_emision)
      er.fecha_caducidad = 'No puede caducar antes de emitirse.'
    const p = Number(form.dias_preaviso)
    if (!Number.isInteger(p) || p < 0 || p > 3650) er.dias_preaviso = 'Entre 0 y 3650 días.'
    setErrores(er)
    return Object.keys(er).length === 0
  }

  async function guardar(e) {
    e.preventDefault()
    if (!validar()) return
    setGuardando(true)
    setError('')
    const nulo = (v) => (typeof v === 'string' && v.trim() === '' ? null : typeof v === 'string' ? v.trim() : v)
    const datos = {
      titulo: form.titulo.trim(),
      categoria_id: form.categoria_id,
      titular: nulo(form.titular),
      numero_referencia: nulo(form.numero_referencia),
      fecha_emision: nulo(form.fecha_emision),
      fecha_caducidad: nulo(form.fecha_caducidad),
      dias_preaviso: Number(form.dias_preaviso),
      notas: nulo(form.notas),
      avisar: form.avisar,
    }
    try {
      if (editando) {
        await actualizarDocumento(id, datos)
      } else {
        const creado = await crearDocumento(datos)
        if (pendientes.length > 0) {
          setProgreso(0)
          const fallos = await subirPendientes(creado.id, pendientes, setProgreso)
          if (fallos.length > 0) {
            // El documento ya existe: se abre en edición para reintentar.
            setPendientes([])
            setProgreso(null)
            setGuardando(false)
            setError(`El documento se ha guardado, pero no se pudieron subir algunos archivos. ${fallos.join(' ')} Vuelve a añadirlos.`)
            ir('documentos', creado.id)
            return
          }
        }
      }
      ir('documentos')
    } catch (err) {
      setProgreso(null)
      setError(err.message)
      setGuardando(false)
    }
  }

  async function borrar() {
    try {
      await borrarDocumento(id)
      ir('documentos')
    } catch (err) {
      setConfirmarBorrado(false)
      setError(err.codigo === '23503'
        ? 'No se puede borrar: hay objetos del inventario o gastos que lo usan como factura o recibo.'
        : err.message)
    }
  }

  const vistaPrevia = form?.fecha_caducidad ? diasHasta(form.fecha_caducidad) : null
  const avisoDesde = form?.fecha_caducidad && vistaPrevia !== null
    ? vistaPrevia - Number(form.dias_preaviso || 0) : null

  return (
    <section className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <Boton variante="fantasma" className="-ml-3 px-2" onClick={() => ir('documentos')} aria-label="Volver">
          <IconoAtras />
        </Boton>
        <h1 className="text-2xl font-semibold">{editando ? 'Editar documento' : 'Nuevo documento'}</h1>
      </div>

      <Aviso>{error}</Aviso>

      {!form ? (!error && <Cargando />) : (
        <form onSubmit={guardar} className="space-y-4" noValidate>
          <Campo etiqueta="Título *" error={errores.titulo}>
            <Entrada value={form.titulo} onChange={cambiar('titulo')} placeholder="DNI, pasaporte, ITV del coche…"
              maxLength={200} autoFocus={!editando} />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Categoría *" error={errores.categoria_id}>
              <Selector value={form.categoria_id} onChange={cambiar('categoria_id')}>
                <option value="" disabled>Elige…</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </Selector>
            </Campo>
            <Campo etiqueta="Titular" ayuda="De quién es (si no es tuyo).">
              <Entrada value={form.titular} onChange={cambiar('titular')} maxLength={120} />
            </Campo>
          </div>

          <Campo etiqueta="Número o referencia" ayuda="Nº de documento, de póliza, matrícula…">
            <Entrada value={form.numero_referencia} onChange={cambiar('numero_referencia')}
              autoCapitalize="characters" maxLength={120} />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Fecha de emisión">
              <Entrada type="date" value={form.fecha_emision} onChange={cambiar('fecha_emision')} />
            </Campo>
            <Campo etiqueta="Fecha de caducidad" error={errores.fecha_caducidad}
              ayuda={vistaPrevia !== null ? textoDias(vistaPrevia) : 'Déjala vacía si no caduca.'}>
              <Entrada type="date" value={form.fecha_caducidad} onChange={cambiar('fecha_caducidad')} />
            </Campo>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-stone-500">Caduca a los</span>
            {VALIDEZ.map((a) => (
              <button type="button" key={a}
                className="min-h-9 rounded-full px-3 ring-1 ring-stone-300 hover:bg-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800"
                onClick={() => {
                  const desde = form.fecha_emision || hoyIso()
                  setForm((f) => ({ ...f, fecha_emision: desde, fecha_caducidad: sumarAnios(desde, a) }))
                  setErrores((er) => ({ ...er, fecha_caducidad: undefined }))
                }}>
                {a} {a === 1 ? 'año' : 'años'}
              </button>
            ))}
            <span className="text-stone-500">de la emisión</span>
          </div>

          <Interruptor etiqueta="Avisarme de este documento" activo={form.avisar}
            descripcion={form.avisar ? 'Entrará en el aviso diario cuando esté por renovar o caducado.'
              : 'No aparecerá en los avisos. En la app seguirás viendo su estado.'}
            onCambiar={(v) => setForm((f) => ({ ...f, avisar: v }))} />

          {form.avisar && <Campo etiqueta="Avisar con antelación" error={errores.dias_preaviso}
            ayuda={avisoDesde === null ? 'Días antes de la caducidad en que empieza el aviso.'
              : avisoDesde <= 0 ? 'Ya está en periodo de aviso.'
              : `El aviso empezará dentro de ${avisoDesde} ${avisoDesde === 1 ? 'día' : 'días'}.`}>
            <div className="flex gap-2">
              <Selector value={PREAVISOS.includes(Number(form.dias_preaviso)) ? form.dias_preaviso : 'otro'}
                onChange={(e) => e.target.value !== 'otro' && cambiar('dias_preaviso')(e)}>
                {PREAVISOS.map((p) => <option key={p} value={p}>{p} días antes</option>)}
                <option value="otro">Otro…</option>
              </Selector>
              <div className="w-28 shrink-0">
                <Entrada type="number" inputMode="numeric" min={0} max={3650}
                  value={form.dias_preaviso} onChange={cambiar('dias_preaviso')} aria-label="Días de preaviso" />
              </div>
            </div>
          </Campo>}

          <Adjuntos documentoId={editando ? id : null} pendientes={pendientes} setPendientes={setPendientes} />

          <Campo etiqueta="Notas">
            <Texto value={form.notas} onChange={cambiar('notas')} placeholder="Dónde está el original, cómo se renueva…" />
          </Campo>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-between">
            {editando ? (
              <Boton type="button" variante="fantasma" className="text-red-600 dark:text-red-400"
                onClick={() => setConfirmarBorrado(true)}>
                <IconoPapelera /> Borrar
              </Boton>
            ) : <span />}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Boton type="button" variante="secundario" onClick={() => ir('documentos')}>Cancelar</Boton>
              <Boton type="submit" disabled={guardando}>{progreso !== null ? `Subiendo fotos… ${Math.round(progreso * 100)}%`
                : guardando ? 'Guardando…' : 'Guardar'}</Boton>
            </div>
          </div>
        </form>
      )}

      <Dialogo abierto={confirmarBorrado} titulo="¿Borrar este documento?" onCerrar={() => setConfirmarBorrado(false)}
        acciones={<>
          <Boton variante="secundario" onClick={() => setConfirmarBorrado(false)}>Cancelar</Boton>
          <Boton variante="peligro" onClick={borrar}>Borrar</Boton>
        </>}>
        Se borrará «{form?.titulo}» junto con sus fotos y PDF. No se puede deshacer
        (salvo restaurando una copia de seguridad).
      </Dialogo>
    </section>
  )
}
