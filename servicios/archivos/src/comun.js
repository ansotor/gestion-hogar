// Utilidades compartidas por el servicio de archivos y el de copias.
import crypto from 'node:crypto'

export function log(...partes) {
  console.log(new Date().toISOString(), ...partes)
}

// Identificadores que acaban formando parte de una ruta en disco: solo
// minúsculas, números, punto, guion y guion bajo. Nunca "..".
export function limpiarId(texto, porDefecto = 'principal') {
  const t = String(texto ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^\.+/, '').slice(0, 40)
  return t || porDefecto
}

export const esUuid = (t) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(t))

// ---------------------------------------------------------------------------
// JWT HS256 (el mismo formato que firma PostgreSQL en auth.firmar_jwt)
// ---------------------------------------------------------------------------

const b64url = (buf) => Buffer.from(buf).toString('base64url')

export function firmarJwt(carga, secreto) {
  const cabecera = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const cuerpo = b64url(JSON.stringify(carga))
  const firma = crypto.createHmac('sha256', secreto).update(`${cabecera}.${cuerpo}`).digest('base64url')
  return `${cabecera}.${cuerpo}.${firma}`
}

export function verificarJwt(token, secreto) {
  const partes = String(token || '').split('.')
  if (partes.length !== 3) return null
  const [cabecera, cuerpo, firma] = partes
  let cab
  try { cab = JSON.parse(Buffer.from(cabecera, 'base64url')) } catch { return null }
  if (cab?.alg !== 'HS256') return null
  const esperada = crypto.createHmac('sha256', secreto).update(`${cabecera}.${cuerpo}`).digest()
  const recibida = Buffer.from(firma, 'base64url')
  if (recibida.length !== esperada.length || !crypto.timingSafeEqual(recibida, esperada)) return null
  let carga
  try { carga = JSON.parse(Buffer.from(cuerpo, 'base64url')) } catch { return null }
  if (typeof carga.exp === 'number' && carga.exp < Date.now() / 1000) return null
  return carga
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

export function responder(res, estado, datos, cabeceras = {}) {
  if (res.headersSent) { res.destroy(); return }
  const cuerpo = datos === undefined ? '' : JSON.stringify(datos)
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...cabeceras,
  })
  res.end(cuerpo)
}

export class ErrorHttp extends Error {
  constructor(estado, mensaje) {
    super(mensaje)
    this.estado = estado
  }
}

export async function leerJson(req, limite = 64 * 1024) {
  let total = 0
  const trozos = []
  for await (const t of req) {
    total += t.length
    if (total > limite) throw new ErrorHttp(413, 'Petición demasiado grande')
    trozos.push(t)
  }
  try { return JSON.parse(Buffer.concat(trozos).toString('utf8') || '{}') } catch {
    throw new ErrorHttp(400, 'JSON no válido')
  }
}

export function sello(fecha = new Date()) {
  const d = (n) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}${d(fecha.getMonth() + 1)}${d(fecha.getDate())}-` +
         `${d(fecha.getHours())}${d(fecha.getMinutes())}${d(fecha.getSeconds())}`
}
