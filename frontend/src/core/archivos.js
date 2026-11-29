// Cliente del servicio de archivos (fotos y PDFs adjuntos). Los archivos se
// guardan en el PC de casa; aquí solo se suben y se piden enlaces temporales.
import { ErrorApi, tokenActual } from './api.js'

export const ARCHIVOS_URL = '/archivos'
export const TIPOS_ADMITIDOS = 'application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif'
export const MAX_MB = 25

function cabeceras(extra = {}) {
  const t = tokenActual()
  return { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra }
}

async function leer(respuesta) {
  const texto = await respuesta.text()
  let datos = null
  try { datos = texto ? JSON.parse(texto) : null } catch { /* no JSON */ }
  if (!respuesta.ok) {
    const mensaje = datos?.mensaje ||
      (respuesta.status === 413 ? `El archivo es demasiado grande (máximo ${MAX_MB} MB).` : `Error ${respuesta.status}`)
    throw new ErrorApi(mensaje, { estado: respuesta.status })
  }
  return datos
}

// Sube un archivo a un documento. alProgreso recibe un número de 0 a 1.
export function subirArchivo(documentoId, archivo, alProgreso = () => {}) {
  return new Promise((resolver, rechazar) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${ARCHIVOS_URL}/documentos/${documentoId}`)
    Object.entries(cabeceras({
      'Content-Type': archivo.type || 'application/octet-stream',
      'X-Nombre-Archivo': encodeURIComponent(archivo.name || 'archivo'),
    })).forEach(([k, v]) => xhr.setRequestHeader(k, v))
    xhr.upload.onprogress = (e) => e.lengthComputable && alProgreso(e.loaded / e.total)
    xhr.onload = () => leer(new Response(xhr.responseText, { status: xhr.status })).then(resolver, rechazar)
    xhr.onerror = () => rechazar(new ErrorApi('No hay conexión con el servidor. ¿Está Tailscale conectado?', { estado: 0 }))
    xhr.send(archivo)
  })
}

export async function quitarArchivo(documentoId, archivoId) {
  const r = await fetch(`${ARCHIVOS_URL}/documentos/${documentoId}/${archivoId}`, {
    method: 'DELETE', headers: cabeceras(),
  })
  if (r.status !== 204) await leer(r)
}

// Enlaces temporales (15-25 min) para ver los archivos: { id: url }
export async function pedirEnlaces(ids) {
  if (ids.length === 0) return {}
  let r
  try {
    r = await fetch(`${ARCHIVOS_URL}/enlaces`, {
      method: 'POST', headers: cabeceras({ 'Content-Type': 'application/json' }), body: JSON.stringify({ ids }),
    })
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. ¿Está Tailscale conectado?', { estado: 0 })
  }
  return (await leer(r)).enlaces
}

export const esImagen = (tipo) => String(tipo).startsWith('image/')

export function tamanoLegible(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`
}
