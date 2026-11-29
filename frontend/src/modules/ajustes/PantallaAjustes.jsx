import { useEffect, useState } from 'react'
import { api } from '../../core/api.js'
import { Aviso, Cargando, Interruptor } from '../../core/ui.jsx'
import { tamanoLegible } from '../../core/archivos.js'
import { IconoEscudo } from '../../core/iconos.jsx'

export default function PantallaAjustes() {
  const [ajustes, setAjustes] = useState(null)
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState(false)

  useEffect(() => {
    api.get('/ajustes_avisos?id=eq.true')
      .then((filas) => setAjustes(filas[0] ?? null))
      .catch((e) => setError(e.message))
  }, [])

  async function cambiar(campo, valor) {
    const anterior = ajustes
    setAjustes({ ...ajustes, [campo]: valor })   // respuesta inmediata
    setError('')
    setGuardado(false)
    try {
      const [fila] = await api.patch('/ajustes_avisos?id=eq.true', { [campo]: valor })
      setAjustes(fila)
      setGuardado(true)
    } catch (e) {
      setAjustes(anterior)
      setError(e.message)
    }
  }

  const ningunCanal = ajustes && !ajustes.correo && !ajustes.whatsapp

  return (
    <section className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Ajustes</h1>
      <Aviso>{error}</Aviso>
      {!ajustes && !error && <Cargando />}
      {ajustes && (
        <div className="rounded-2xl border border-stone-200 bg-white px-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="border-b border-stone-200 py-3 dark:border-stone-800">
            <h2 className="font-semibold">Avisos de caducidad</h2>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Cada día a las 08:00, un resumen con los documentos caducados o por renovar.
            </p>
          </div>
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            <Interruptor etiqueta="Correo electrónico" activo={ajustes.correo}
              descripcion="A la dirección configurada en n8n."
              onCambiar={(v) => cambiar('correo', v)} />
            <Interruptor etiqueta="WhatsApp" activo={false} deshabilitado
              descripcion="Disponible más adelante."
              extra={<span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-normal text-stone-500 dark:bg-stone-800">pronto</span>}
              onCambiar={() => {}} />
          </div>
          <p className="border-t border-stone-200 py-3 text-sm dark:border-stone-800" role="status">
            {ningunCanal
              ? <span className="text-amber-700 dark:text-amber-400">No recibirás avisos. Los verás solo al abrir la app.</span>
              : guardado ? <span className="text-marca-700 dark:text-marca-500">Guardado.</span>
              : <span className="text-stone-500">Para no recibir avisos de un documento concreto, desmarca «Avisarme» al editarlo.</span>}
          </p>
        </div>
      )}
      <Copias />
    </section>
  )
}

function fechaHora(iso) {
  return new Date(iso).toLocaleString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })
}

// Estado de la copia de seguridad semanal (la hace n8n cada domingo).
function Copias() {
  const [ultima, setUltima] = useState(undefined)
  const [buena, setBuena] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      api.get('/copias_seguridad?order=iniciada_en.desc&limit=1'),
      api.get('/copias_seguridad?correcta=is.true&order=iniciada_en.desc&limit=1'),
    ])
      .then(([[u], [b]]) => { setUltima(u ?? null); setBuena(b ?? null) })
      .catch((e) => setError(e.message))
  }, [])

  const dias = buena ? (Date.now() - new Date(buena.iniciada_en)) / 86400000 : null
  const vieja = dias !== null && dias > 8

  return (
    <div className="rounded-2xl border border-stone-200 bg-white px-4 dark:border-stone-800 dark:bg-stone-900">
      <div className="border-b border-stone-200 py-3 dark:border-stone-800">
        <h2 className="font-semibold">Copia de seguridad</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Cada domingo a las 03:00 se copian los datos y todas las fotos y PDF a una carpeta del PC,
          y se comprueba que la copia se puede restaurar.
        </p>
      </div>
      <div className="py-3 text-sm">
        {error ? <Aviso>{error}</Aviso>
          : ultima === undefined ? <p className="text-stone-500">Cargando…</p>
          : ultima === null ? <p className="text-stone-500">Aún no se ha hecho ninguna copia.</p>
          : (
            <div className="space-y-2">
              <p className="flex items-start gap-2">
                <IconoEscudo className={`size-5 shrink-0 ${ultima.correcta && !vieja ? 'text-marca-700 dark:text-marca-500' : 'text-amber-600'}`} />
                <span>
                  <span className="font-medium">
                    {ultima.correcta ? 'Última copia correcta' : 'La última copia falló'}
                  </span>
                  <span className="block text-stone-500 dark:text-stone-400">
                    {fechaHora(ultima.iniciada_en)}
                    {ultima.correcta && ` · ${tamanoLegible(ultima.tamano_bytes)} · ${ultima.num_archivos} ${ultima.num_archivos === 1 ? 'archivo' : 'archivos'}`}
                    {ultima.restauracion_probada && ' · restauración comprobada'}
                  </span>
                </span>
              </p>
              {!ultima.correcta && <Aviso>{ultima.mensaje}{buena && ` La última buena es del ${fechaHora(buena.iniciada_en)}.`}</Aviso>}
              {ultima.correcta && vieja && (
                <Aviso>Hace {Math.floor(dias)} días de la última copia. Revisa que n8n esté en marcha.</Aviso>
              )}
              {ultima.resumen?.carpeta && (
                <p className="text-xs text-stone-500 dark:text-stone-400">Carpeta: {ultima.resumen.carpeta.replace(/\//g, '\\')}</p>
              )}
            </div>
          )}
      </div>
    </div>
  )
}
