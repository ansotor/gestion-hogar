import { api } from '../../core/api.js'

export const listarDocumentos = () =>
  api.get('/documentos_estado?select=*&order=fecha_caducidad.asc.nullslast,titulo.asc')

export const obtenerDocumento = async (id) => {
  const filas = await api.get(`/documentos?id=eq.${encodeURIComponent(id)}`)
  return filas[0] ?? null
}

export const listarCategorias = () =>
  api.get('/categorias?ambito=eq.documento&activa=is.true&select=id,nombre&order=nombre')

export const crearDocumento = async (datos) => (await api.post('/documentos', datos))[0]
export const actualizarDocumento = async (id, datos) =>
  (await api.patch(`/documentos?id=eq.${encodeURIComponent(id)}`, datos))[0]
export const borrarDocumento = (id) => api.delete(`/documentos?id=eq.${encodeURIComponent(id)}`)
