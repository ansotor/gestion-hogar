import { useEffect, useState } from 'react'
import { api } from '../../core/api.js'
import { Aviso, Cargando, Interruptor } from '../../core/ui.jsx'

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
    </section>
  )
}
