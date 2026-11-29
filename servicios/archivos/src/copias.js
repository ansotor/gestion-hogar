// Copias de seguridad (contenedor gh_copias). No se publica: solo n8n lo llama
// por la red interna de Docker.
//
//   POST /copia   Hace la copia semanal y la prueba restaurándola. Devuelve el resumen.
//   GET  /estado  Resultado de la última copia.
//   GET  /salud
//
// Cada copia es UN archivo:  gestion-hogar-AAAAMMDD-HHMMSS.tar.gz  con
//   base.dump        pg_dump completo de la base de datos (formato custom)
//   manifiesto.json  fecha, huellas SHA-256 de todo y recuento de filas
//   archivos/        todos los PDFs y fotos, tal cual están en el PC
//
// Además se usa desde la línea de comandos (scripts/restaurar.ps1):
//   node src/index.js copia [etiqueta]
//   node src/index.js probar <archivo.tar.gz>
//   node src/index.js restaurar <archivo.tar.gz>
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import os from 'node:os'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { log, responder, sello } from './comun.js'

const ejecutar = promisify(execFile)

const DATOS = path.resolve(process.env.DATOS_RAIZ || '/datos')
const ARCHIVOS = path.join(DATOS, 'archivos')
const COPIAS = path.resolve(process.env.COPIAS_RAIZ || '/copias')
const CONSERVAR = Math.max(1, Number(process.env.COPIAS_CONSERVAR || 8))
const BASE = process.env.PGDATABASE || 'gestion_hogar'
const BASE_PRUEBA = 'gh_prueba_restauracion'
const PUERTO = Number(process.env.PUERTO || 8091)
// Trabajo temporal dentro del contenedor (Linux), no en la carpeta de Windows.
const TEMPORAL = path.join(os.tmpdir(), 'gestion-hogar')
const PATRON_SEMANAL = /^gestion-hogar-\d{8}-\d{6}\.tar\.gz$/

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

async function cmd(programa, args, opciones = {}) {
  try {
    return (await ejecutar(programa, args, { maxBuffer: 64 * 1024 * 1024, ...opciones })).stdout
  } catch (e) {
    const detalle = (e.stderr || e.message || '').toString().trim().split('\n').slice(-5).join(' | ')
    throw new Error(`${programa} falló: ${detalle}`)
  }
}

// El SQL va por la entrada estándar: así psql sustituye las variables :'x'
// (con -c no lo hace) y los valores nunca se mezclan con el texto del SQL.
function psql(sql, { base = BASE, variables = {} } = {}) {
  const args = ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', base,
    ...Object.entries(variables).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', '-']
  return new Promise((resolver, rechazar) => {
    const p = spawn('psql', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = '', err = ''
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', rechazar)
    p.on('close', (codigo) => codigo === 0 ? resolver(out)
      : rechazar(new Error(`psql falló: ${err.trim().split('\n').slice(-3).join(' | ')}`)))
    p.stdin.end(sql)
  })
}

async function huella(fichero) {
  const h = crypto.createHash('sha256')
  for await (const t of fs.createReadStream(fichero)) h.update(t)
  return h.digest('hex')
}

// Lista todos los ficheros bajo una carpeta: [{ruta relativa, bytes}].
async function listar(raiz, relativa = '') {
  const salida = []
  let entradas
  try { entradas = await fsp.readdir(path.join(raiz, relativa), { withFileTypes: true }) } catch { return salida }
  for (const e of entradas) {
    if (!relativa && e.name.startsWith('.')) continue   // .subidas (temporales)
    const r = path.posix.join(relativa, e.name)
    if (e.isDirectory()) salida.push(...await listar(raiz, r))
    else if (e.isFile()) salida.push({ ruta: r, bytes: (await fsp.stat(path.join(raiz, r))).size })
  }
  return salida
}

async function recuento(base) {
  const sql = `SELECT COALESCE(json_object_agg(table_name,
      (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM api.%I', table_name), false, true, '')))[1]::text::bigint
      ORDER BY table_name), '{}')
    FROM information_schema.tables
    WHERE table_schema = 'api' AND table_type = 'BASE TABLE' AND table_name <> 'copias_seguridad'`
  return JSON.parse((await psql(sql, { base })).trim())
}

const mb = (b) => `${(b / 1048576).toFixed(1)} MB`

async function limpiarRestos() {
  await fsp.rm(TEMPORAL, { recursive: true, force: true })
  for (const e of await fsp.readdir(COPIAS).catch(() => [])) {
    if (e.endsWith('.part')) await fsp.rm(path.join(COPIAS, e), { force: true })
  }
}

// ---------------------------------------------------------------------------
// Prueba de restauración: descomprime la copia, comprueba cada huella y
// restaura la base de datos en una base temporal para ver que se puede leer.
// ---------------------------------------------------------------------------

export async function probarCopia(fichero, { conservar = false } = {}) {
  const tmp = path.join(TEMPORAL, `prueba-${crypto.randomBytes(4).toString('hex')}`)
  await fsp.mkdir(tmp, { recursive: true })
  const errores = []
  try {
    await cmd('tar', ['-xzf', fichero, '-C', tmp])
    const man = JSON.parse(await fsp.readFile(path.join(tmp, 'manifiesto.json'), 'utf8'))

    if (await huella(path.join(tmp, 'base.dump')) !== man.base.sha256)
      errores.push('La copia de la base de datos está dañada (huella distinta).')

    let comprobados = 0
    for (const a of man.archivos) {
      const f = path.join(tmp, 'archivos', a.ruta)
      const ok = await huella(f).then((h) => h === a.sha256, () => false)
      if (ok) comprobados++
      else errores.push(`Archivo dañado o ausente en la copia: ${a.ruta}`)
    }

    await psql(`DROP DATABASE IF EXISTS ${BASE_PRUEBA} WITH (FORCE)`, { base: 'postgres' })
    await psql(`CREATE DATABASE ${BASE_PRUEBA} TEMPLATE template0`, { base: 'postgres' })
    let restaurado = {}
    try {
      await cmd('pg_restore', ['--exit-on-error', '--no-comments', '-d', BASE_PRUEBA, path.join(tmp, 'base.dump')])
      restaurado = await recuento(BASE_PRUEBA)
    } catch (e) {
      errores.push(`No se pudo restaurar la base de datos: ${e.message}`)
    } finally {
      await psql(`DROP DATABASE IF EXISTS ${BASE_PRUEBA} WITH (FORCE)`, { base: 'postgres' }).catch(() => {})
    }
    for (const [tabla, n] of Object.entries(man.recuento || {})) {
      if (restaurado[tabla] === undefined && errores.length === 0) errores.push(`Falta la tabla ${tabla} al restaurar.`)
      else if (restaurado[tabla] !== undefined && restaurado[tabla] < n)
        errores.push(`La tabla ${tabla} tiene ${restaurado[tabla]} filas al restaurar y se esperaban ${n}.`)
    }
    return {
      ok: errores.length === 0, errores, archivos_comprobados: comprobados,
      filas_restauradas: restaurado, manifiesto: man, carpeta: conservar ? tmp : null,
    }
  } finally {
    if (!conservar) await fsp.rm(tmp, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------------------
// Copia
// ---------------------------------------------------------------------------

let enCurso = null
let ultima = null

export function hacerCopia(opciones) {
  if (!enCurso) enCurso = copiar(opciones).finally(() => { enCurso = null })
  return enCurso
}

async function copiar({ etiqueta = '' } = {}) {
  const inicio = new Date()
  const s = sello(inicio)
  const nombre = `gestion-hogar-${s}${etiqueta ? `-${etiqueta.replace(/[^a-z0-9-]/gi, '')}` : ''}.tar.gz`
  const destino = path.join(COPIAS, nombre)
  const trabajo = path.join(TEMPORAL, `copia-${s}`)
  let resumen

  try {
    await fsp.mkdir(COPIAS, { recursive: true })
    await limpiarRestos()
    await fsp.mkdir(trabajo, { recursive: true })
    log(`copia ${nombre}: empezando`)

    // 1. Base de datos
    const filas = await recuento(BASE)
    const dump = path.join(trabajo, 'base.dump')
    await cmd('pg_dump', ['-Fc', '--create', '-d', BASE, '-f', dump])

    // 2. Archivos, con su huella
    const archivos = await listar(ARCHIVOS)
    for (const a of archivos) a.sha256 = await huella(path.join(ARCHIVOS, a.ruta))
    const enBase = (await psql('SELECT ruta_local FROM api.archivos WHERE ruta_local IS NOT NULL'))
      .split('\n').filter(Boolean)
    const enDisco = new Set(archivos.map((a) => a.ruta))
    const faltan = enBase.filter((r) => !enDisco.has(r))

    const manifiesto = {
      formato: 1, app: 'gestion-hogar', creada: inicio.toISOString(),
      base: { fichero: 'base.dump', bytes: (await fsp.stat(dump)).size, sha256: await huella(dump) },
      recuento: filas, archivos,
      avisos: { faltan_en_disco: faltan },
    }
    await fsp.writeFile(path.join(trabajo, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2))

    // 3. Un solo archivo comprimido
    //    (la carpeta de archivos entra por un enlace simbólico que tar sigue: -h)
    const entradas = ['base.dump', 'manifiesto.json']
    if (fs.existsSync(ARCHIVOS)) {
      await fsp.symlink(ARCHIVOS, path.join(trabajo, 'archivos'))
      entradas.push('archivos')
    }
    await cmd('tar', ['-czhf', `${destino}.part`, '-C', trabajo, '--exclude=archivos/.subidas', ...entradas])
    await fsp.rename(`${destino}.part`, destino)
    await fsp.rm(trabajo, { recursive: true, force: true })
    const tamano = (await fsp.stat(destino)).size
    log(`copia ${nombre}: ${mb(tamano)}, probando restauración`)

    // 4. Prueba de restauración
    const prueba = await probarCopia(destino)

    // 5. Retención: solo las semanales; las de "antes de restaurar" se quedan.
    const semanales = (await fsp.readdir(COPIAS)).filter((f) => PATRON_SEMANAL.test(f)).sort().reverse()
    const borradas = semanales.slice(CONSERVAR)
    for (const f of borradas) await fsp.rm(path.join(COPIAS, f), { force: true })

    resumen = {
      correcta: prueba.ok, restauracion_probada: prueba.ok, nombre_archivo: nombre,
      tamano_bytes: tamano, num_archivos: archivos.length,
      bytes_archivos: archivos.reduce((t, a) => t + a.bytes, 0),
      documentos: filas.documentos ?? 0, filas, conservadas: Math.min(semanales.length, CONSERVAR),
      borradas, avisos: faltan.length ? [`${faltan.length} archivo(s) registrados no están en el disco`] : [],
      errores: prueba.errores,
      mensaje: prueba.ok
        ? `Copia correcta y restauración comprobada (${mb(tamano)}, ${archivos.length} archivos).`
        : `La copia se hizo pero la prueba de restauración falló: ${prueba.errores.slice(0, 3).join(' ')}`,
    }
  } catch (e) {
    await fsp.rm(trabajo, { recursive: true, force: true }).catch(() => {})
    await fsp.rm(`${destino}.part`, { force: true }).catch(() => {})
    resumen = {
      correcta: false, restauracion_probada: false, nombre_archivo: null, tamano_bytes: null,
      num_archivos: null, errores: [e.message], mensaje: `No se pudo hacer la copia: ${e.message}`,
    }
  }

  resumen.iniciada_en = inicio.toISOString()
  resumen.terminada_en = new Date().toISOString()
  resumen.duracion_s = Math.round((Date.now() - inicio) / 1000)
  resumen.carpeta = process.env.COPIAS_CARPETA_HOST || COPIAS
  log(`copia ${nombre}: ${resumen.mensaje}`)

  await psql(`INSERT INTO api.copias_seguridad
      (iniciada_en, terminada_en, correcta, restauracion_probada, nombre_archivo, tamano_bytes, num_archivos, resumen, mensaje)
    VALUES (:'ini'::timestamptz, :'fin'::timestamptz, :'ok'::boolean, :'rest'::boolean, NULLIF(:'nom', ''),
            NULLIF(:'tam', '')::bigint, NULLIF(:'num', '')::integer, :'res'::jsonb, :'msg')`, {
    variables: {
      ini: resumen.iniciada_en, fin: resumen.terminada_en, ok: resumen.correcta,
      rest: resumen.restauracion_probada, nom: resumen.nombre_archivo ?? '',
      tam: resumen.tamano_bytes ?? '', num: resumen.num_archivos ?? '',
      res: JSON.stringify(resumen), msg: resumen.mensaje,
    },
  }).catch((e) => log(`no se pudo registrar la copia en la base de datos: ${e.message}`))

  ultima = resumen
  return resumen
}

// ---------------------------------------------------------------------------
// Restauración real (solo desde scripts/restaurar.ps1, con la app parada)
// ---------------------------------------------------------------------------

export async function restaurar(fichero) {
  log(`restaurar: comprobando ${fichero}`)
  const prueba = await probarCopia(fichero, { conservar: true })
  try {
    if (!prueba.ok) throw new Error(`La copia no supera la prueba: ${prueba.errores.slice(0, 3).join(' ')}`)
    const s = sello()

    log('restaurar: base de datos')
    await psql(`DROP DATABASE IF EXISTS ${BASE} WITH (FORCE)`, { base: 'postgres' })
    await cmd('pg_restore', ['--create', '--exit-on-error', '-d', 'postgres', path.join(prueba.carpeta, 'base.dump')])
    // Si se restaura en un PC nuevo con otro .env, el login debe firmar con el secreto actual.
    if ((process.env.JWT_SECRET || '').length >= 32)
      await psql(`UPDATE auth.secretos SET valor = :'s' WHERE clave = 'jwt_secret'`, { variables: { s: process.env.JWT_SECRET } })

    log('restaurar: archivos')
    let apartados = null
    if (fs.existsSync(ARCHIVOS)) {
      apartados = path.join(DATOS, `archivos-antes-de-restaurar-${s}`)
      await cmd('mv', [ARCHIVOS, apartados])
    }
    const origen = path.join(prueba.carpeta, 'archivos')
    if (fs.existsSync(origen)) await cmd('mv', [origen, ARCHIVOS])
    else await fsp.mkdir(ARCHIVOS, { recursive: true })

    const filas = await recuento(BASE)
    log(`restaurar: hecho. Documentos: ${filas.documentos ?? 0}, archivos: ${prueba.archivos_comprobados}`)
    return { ok: true, filas, archivos: prueba.archivos_comprobados, apartados }
  } finally {
    await fsp.rm(prueba.carpeta, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------------------
// Servidor interno
// ---------------------------------------------------------------------------

export function iniciar() {
  fs.mkdirSync(COPIAS, { recursive: true })
  limpiarRestos().catch(() => {})
  const servidor = http.createServer(async (req, res) => {
    const ruta = new URL(req.url, 'http://localhost').pathname
    try {
      if (req.method === 'GET' && ruta === '/salud') return responder(res, 200, { ok: true })
      if (req.method === 'GET' && ruta === '/estado') return responder(res, 200, ultima ?? { mensaje: 'Aún no se ha hecho ninguna copia desde que arrancó el servicio.' })
      if (req.method === 'POST' && ruta === '/copia') return responder(res, 200, await hacerCopia())
      responder(res, 404, { mensaje: 'No encontrado' })
    } catch (e) {
      log(`error ${ruta}: ${e.stack || e.message}`)
      responder(res, 500, { correcta: false, mensaje: e.message })
    }
  })
  servidor.requestTimeout = 0
  servidor.listen(PUERTO, () => log(`servicio de copias en :${PUERTO} · ${COPIAS} · se conservan ${CONSERVAR}`))
}
