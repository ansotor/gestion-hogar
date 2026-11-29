// Servicio de archivos adjuntos (contenedor gh_archivos).
//
// Guarda los PDFs y fotos en una carpeta del PC, nunca en la nube:
//   <ARCHIVOS_RAIZ>/<cliente>/<usuario>/<año>/<mes>/<id>.<ext>
//
// nginx le pasa todo lo que empieza por /archivos/. Rutas:
//   POST   /archivos/documentos/<doc>           Sube un archivo (cuerpo = bytes)
//   DELETE /archivos/documentos/<doc>/<archivo> Lo quita del documento
//   POST   /archivos/enlaces  {"ids": [...]}    Enlaces temporales para verlos
//   GET    /archivos/ver/<archivo>?exp=&firma=  Sirve el archivo (enlace temporal)
//   GET    /archivos/salud
//
// Comprueba el token de sesión de la app y habla con PostgREST con un token
// propio del rol servicio_archivos, el único que puede dar de alta archivos.
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import {
  ErrorHttp, esUuid, firmarJwt, leerJson, limpiarId, log, responder, verificarJwt,
} from './comun.js'

const RAIZ = path.resolve(process.env.ARCHIVOS_RAIZ || '/datos/archivos')
const API = (process.env.API_URL || 'http://api:3000').replace(/\/$/, '')
const SECRETO = process.env.JWT_SECRET || ''
const CLIENTE = limpiarId(process.env.CLIENTE_ID, 'principal')
const MAX_BYTES = Number(process.env.ARCHIVOS_MAX_MB || 25) * 1024 * 1024
const PUERTO = Number(process.env.PUERTO || 8090)
const VIDA_ENLACE = 15 * 60          // segundos
const BARRIDO_CADA = 10 * 60 * 1000  // ms

// Tipos admitidos, reconocidos por su contenido (no por el nombre ni por lo
// que diga el navegador).
function detectarTipo(c) {
  const ascii = (desde, hasta) => c.subarray(desde, hasta).toString('latin1')
  if (ascii(0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' }
  if (c[0] === 0xff && c[1] === 0xd8 && c[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (c.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: 'image/png', ext: 'png' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(8, 12)))
    return { mime: 'image/heic', ext: 'heic' }
  return null
}

function nombreSeguro(cabecera, ext) {
  let n = ''
  try { n = decodeURIComponent(String(cabecera || '')) } catch { n = '' }
  n = n.replace(/[\\/]/g, '_').replace(/[\u0000-\u001f\u007f"]/g, '').trim().slice(0, 200)
  if (!n) n = `archivo.${ext}`
  return n
}

// Convierte una ruta relativa guardada en la base de datos en una ruta del
// disco, sin dejar que salga de la carpeta de archivos.
function rutaAbsoluta(relativa) {
  const abs = path.resolve(RAIZ, String(relativa))
  if (!abs.startsWith(RAIZ + path.sep)) throw new ErrorHttp(500, 'Ruta de archivo no válida')
  return abs
}

// ---------------------------------------------------------------------------
// Sesión y PostgREST
// ---------------------------------------------------------------------------

function sesion(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')
  const carga = m && verificarJwt(m[1], SECRETO)
  if (!carga || carga.role !== 'app_usuario' || !carga.usuario)
    throw new ErrorHttp(401, 'La sesión ha caducado. Vuelve a entrar.')
  // Hoy el token no lleva cliente: se usa el de la instalación. Cuando haya
  // varios clientes, el login incluirá "cliente" en el token y se usará ese.
  return { usuario: limpiarId(carga.usuario, ''), cliente: limpiarId(carga.cliente || CLIENTE) }
}

async function postgrest(ruta, { metodo = 'GET', cuerpo, quien } = {}) {
  const token = firmarJwt({
    role: 'servicio_archivos',
    usuario: quien?.usuario ?? 'sistema',
    cliente: quien?.cliente ?? CLIENTE,
    exp: Math.floor(Date.now() / 1000) + 60,
  }, SECRETO)
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  })
  const texto = await r.text()
  const datos = texto ? JSON.parse(texto) : null
  if (!r.ok) {
    const e = new ErrorHttp(r.status === 404 ? 404 : 502, datos?.message || `PostgREST respondió ${r.status}`)
    e.codigo = datos?.code
    throw e
  }
  return datos
}

async function archivoDe(id, quien) {
  const filtro = quien
    ? `&cliente=eq.${encodeURIComponent(quien.cliente)}&propietario=eq.${encodeURIComponent(quien.usuario)}`
    : ''
  const filas = await postgrest(
    `/archivos?id=eq.${id}${filtro}&select=id,ruta_local,tipo_mime,nombre_original,tamano_bytes`)
  return filas[0] ?? null
}

// ---------------------------------------------------------------------------
// Enlaces temporales firmados (para <img src> y para abrir PDFs en Chrome,
// que no pueden mandar la cabecera Authorization).
// ---------------------------------------------------------------------------

const firmaEnlace = (id, exp) =>
  crypto.createHmac('sha256', SECRETO).update(`ver:${id}:${exp}`).digest('base64url')

function enlace(id) {
  // Caducidad redondeada: el mismo enlace sirve un rato y el navegador lo cachea.
  const ahora = Math.floor(Date.now() / 1000)
  const exp = Math.ceil(ahora / 600) * 600 + VIDA_ENLACE
  return `/archivos/ver/${id}?exp=${exp}&firma=${firmaEnlace(id, exp)}`
}

// ---------------------------------------------------------------------------
// Operaciones
// ---------------------------------------------------------------------------

async function subir(req, res, documentoId) {
  const quien = sesion(req)
  if (!esUuid(documentoId)) throw new ErrorHttp(400, 'Documento no válido')
  const declarado = Number(req.headers['content-length'] || 0)
  if (declarado > MAX_BYTES) throw new ErrorHttp(413, `El archivo supera ${MAX_BYTES / 1048576} MB`)

  const temporales = path.join(RAIZ, '.subidas')
  await fsp.mkdir(temporales, { recursive: true })
  const id = crypto.randomUUID()
  const temporal = path.join(temporales, `${id}.part`)

  const hash = crypto.createHash('sha256')
  let total = 0
  let cabecera = Buffer.alloc(0)
  const salida = fs.createWriteStream(temporal, { flags: 'wx' })
  try {
    await pipeline(req, async function* (origen) {
      for await (const trozo of origen) {
        total += trozo.length
        if (total > MAX_BYTES) throw new ErrorHttp(413, `El archivo supera ${MAX_BYTES / 1048576} MB`)
        if (cabecera.length < 16) cabecera = Buffer.concat([cabecera, trozo.subarray(0, 16)])
        hash.update(trozo)
        yield trozo
      }
    }, salida)
  } catch (e) {
    await fsp.rm(temporal, { force: true })
    throw e instanceof ErrorHttp ? e : new ErrorHttp(400, 'La subida se interrumpió')
  }

  const tipo = total > 0 && detectarTipo(cabecera)
  if (!tipo) {
    await fsp.rm(temporal, { force: true })
    throw new ErrorHttp(415, 'Solo se admiten PDF y fotos (JPG, PNG, WEBP o HEIC).')
  }

  const ahora = new Date()
  const relativa = path.posix.join(
    quien.cliente, quien.usuario, String(ahora.getFullYear()),
    String(ahora.getMonth() + 1).padStart(2, '0'), `${id}.${tipo.ext}`)
  const final = rutaAbsoluta(relativa)
  await fsp.mkdir(path.dirname(final), { recursive: true })
  await fsp.rename(temporal, final)

  const nombre = nombreSeguro(req.headers['x-nombre-archivo'], tipo.ext)
  let r
  try {
    r = await postgrest('/rpc/registrar_archivo', {
      metodo: 'POST', quien,
      cuerpo: {
        id, documento_id: documentoId, cliente: quien.cliente, propietario: quien.usuario,
        nombre_original: nombre, tipo_mime: tipo.mime, tamano_bytes: total,
        sha256: hash.digest('hex'), ruta_local: relativa,
      },
    })
  } catch (e) {
    await fsp.rm(final, { force: true })
    if (e.codigo === 'P0002') throw new ErrorHttp(404, 'El documento ya no existe.')
    throw e
  }
  if (r.reutilizado) await fsp.rm(final, { force: true })   // ya lo teníamos
  log(`subido ${r.reutilizado ? '(repetido) ' : ''}${relativa} · ${total} bytes · documento ${documentoId}`)
  responder(res, 201, {
    id: r.id, nombre_original: nombre, tipo_mime: tipo.mime, tamano_bytes: total,
    reutilizado: r.reutilizado, enlace: enlace(r.id),
  })
}

async function quitar(req, res, documentoId, archivoId) {
  const quien = sesion(req)
  if (!esUuid(documentoId) || !esUuid(archivoId)) throw new ErrorHttp(400, 'Identificador no válido')
  if (!(await archivoDe(archivoId, quien))) throw new ErrorHttp(404, 'Ese archivo no existe.')
  await postgrest(`/documento_archivos?documento_id=eq.${documentoId}&archivo_id=eq.${archivoId}`,
    { metodo: 'DELETE', quien })
  await barrer()
  responder(res, 204)
}

async function enlaces(req, res) {
  const quien = sesion(req)
  const { ids } = await leerJson(req)
  if (!Array.isArray(ids) || ids.length > 500 || !ids.every(esUuid))
    throw new ErrorHttp(400, 'Lista de archivos no válida')
  if (ids.length === 0) return responder(res, 200, { enlaces: {} })
  const filas = await postgrest(
    `/archivos?id=in.(${ids.join(',')})&cliente=eq.${encodeURIComponent(quien.cliente)}` +
    `&propietario=eq.${encodeURIComponent(quien.usuario)}&select=id`)
  responder(res, 200, { enlaces: Object.fromEntries(filas.map((f) => [f.id, enlace(f.id)])) })
}

async function ver(req, res, id, parametros) {
  const exp = Number(parametros.get('exp'))
  const firma = String(parametros.get('firma') || '')
  const esperada = firmaEnlace(id, exp)
  const valida = esUuid(id) && Number.isFinite(exp) && exp > Date.now() / 1000 &&
    firma.length === esperada.length && crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))
  if (!valida) throw new ErrorHttp(403, 'Enlace caducado. Vuelve a abrir el documento.')

  const a = await archivoDe(id)
  if (!a?.ruta_local) throw new ErrorHttp(404, 'Ese archivo no existe.')
  const abs = rutaAbsoluta(a.ruta_local)
  let info
  try { info = await fsp.stat(abs) } catch { throw new ErrorHttp(404, 'El archivo no está en el disco.') }

  const descargar = parametros.get('descargar') === '1'
  const ascii = a.nombre_original.replace(/[^\x20-\x7e]/g, '_')
  const cabeceras = {
    'Content-Type': a.tipo_mime || 'application/octet-stream',
    'Content-Length': info.size,
    'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="${ascii}"; ` +
                           `filename*=UTF-8''${encodeURIComponent(a.nombre_original)}`,
    'Cache-Control': 'private, max-age=900',
    'X-Content-Type-Options': 'nosniff',
  }
  if (a.tipo_mime !== 'application/pdf') cabeceras['Content-Security-Policy'] = "default-src 'none'; img-src 'self'"
  res.writeHead(200, cabeceras)
  if (req.method === 'HEAD') return res.end()
  await pipeline(fs.createReadStream(abs), res)
}

// Borra del disco los ficheros que la base de datos ha marcado como sin uso.
let barriendo = false
async function barrer() {
  if (barriendo) return
  barriendo = true
  try {
    const rutas = await postgrest('/rpc/archivos_pendientes_borrar', { metodo: 'POST', cuerpo: {} })
    for (const r of rutas ?? []) {
      try {
        await fsp.rm(rutaAbsoluta(r), { force: true })
        log(`borrado ${r}`)
      } catch (e) {
        log(`no se pudo borrar ${r}: ${e.message}`)
      }
    }
  } finally {
    barriendo = false
  }
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------

export function iniciar() {
  if (SECRETO.length < 32) {
    console.error('Falta JWT_SECRET (mínimo 32 caracteres) en el entorno del contenedor.')
    process.exit(1)
  }
  fs.mkdirSync(RAIZ, { recursive: true })

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const p = url.pathname.split('/').filter(Boolean)   // ['archivos', ...]
    try {
      if (p[0] !== 'archivos') throw new ErrorHttp(404, 'No encontrado')
      if (req.method === 'GET' && p[1] === 'salud') return responder(res, 200, { ok: true })
      if (req.method === 'POST' && p[1] === 'documentos' && p.length === 3) return await subir(req, res, p[2])
      if (req.method === 'DELETE' && p[1] === 'documentos' && p.length === 4) return await quitar(req, res, p[2], p[3])
      if (req.method === 'POST' && p[1] === 'enlaces' && p.length === 2) return await enlaces(req, res)
      if ((req.method === 'GET' || req.method === 'HEAD') && p[1] === 'ver' && p.length === 3)
        return await ver(req, res, p[2], url.searchParams)
      throw new ErrorHttp(404, 'No encontrado')
    } catch (e) {
      const estado = e instanceof ErrorHttp ? e.estado : 500
      if (estado >= 500) log(`error ${req.method} ${url.pathname}: ${e.stack || e.message}`)
      responder(res, estado, { mensaje: estado >= 500 && !(e instanceof ErrorHttp) ? 'Error interno' : e.message })
    }
  })
  servidor.requestTimeout = 10 * 60 * 1000   // subidas lentas por datos móviles
  servidor.listen(PUERTO, () => log(`servicio de archivos en :${PUERTO} · carpeta ${RAIZ} · cliente ${CLIENTE}`))

  const barridoSeguro = () => barrer().catch((e) => log(`barrido pendiente (${e.message})`))
  setTimeout(barridoSeguro, 15 * 1000)
  setInterval(barridoSeguro, BARRIDO_CADA)
}
