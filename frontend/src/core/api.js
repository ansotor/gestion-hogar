// Cliente HTTP para PostgREST. Añade el token, traduce los errores de
// PostgreSQL a mensajes en español y cierra la sesión si el token caduca.

export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

let token = null
let alCaducar = () => {}

export const tokenActual = () => token

export function configurarSesion(nuevoToken, callbackCaducada) {
  token = nuevoToken
  if (callbackCaducada) alCaducar = callbackCaducada
}

export class ErrorApi extends Error {
  constructor(mensaje, { estado, codigo, detalle } = {}) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
    this.detalle = detalle
  }
}

const MENSAJES = {
  '23505': 'Ya existe un registro con esos datos.',
  '23503': 'No se puede: hay otros registros que dependen de este.',
  '23514': 'Algún dato no es válido (revisa las fechas y los campos obligatorios).',
  '23502': 'Falta un campo obligatorio.',
  '22P02': 'Algún dato tiene un formato incorrecto.',
  '22007': 'Alguna fecha no es válida.',
  '22008': 'Alguna fecha no es válida.',
}

async function peticion(ruta, { metodo = 'GET', cuerpo, cabeceras = {} } = {}) {
  const opciones = {
    method: metodo,
    headers: { Accept: 'application/json', ...cabeceras },
  }
  if (token) opciones.headers.Authorization = `Bearer ${token}`
  if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json'
    opciones.body = JSON.stringify(cuerpo)
  }

  let respuesta
  try {
    respuesta = await fetch(API_URL + ruta, opciones)
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. ¿Está Tailscale conectado?', { estado: 0 })
  }

  const texto = await respuesta.text()
  const datos = texto ? JSON.parse(texto) : null

  if (!respuesta.ok) {
    const codigo = datos?.code
    // Token caducado o firmado con otro secreto.
    if (respuesta.status === 401 && token && codigo !== '28P01') {
      alCaducar()
      throw new ErrorApi('La sesión ha caducado. Vuelve a entrar.', { estado: 401, codigo })
    }
    const mensaje = MENSAJES[codigo] || datos?.message || `Error ${respuesta.status}`
    throw new ErrorApi(mensaje, { estado: respuesta.status, codigo, detalle: datos?.details })
  }
  return datos
}

export const api = {
  get: (ruta) => peticion(ruta),
  post: (ruta, cuerpo) =>
    peticion(ruta, { metodo: 'POST', cuerpo, cabeceras: { Prefer: 'return=representation' } }),
  patch: (ruta, cuerpo) =>
    peticion(ruta, { metodo: 'PATCH', cuerpo, cabeceras: { Prefer: 'return=representation' } }),
  delete: (ruta) => peticion(ruta, { metodo: 'DELETE' }),
  rpc: (funcion, args = {}) => peticion(`/rpc/${funcion}`, { metodo: 'POST', cuerpo: args }),
}
