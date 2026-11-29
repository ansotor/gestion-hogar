// Reduce las fotos del móvil antes de subirlas. La cámara del Galaxy S25 Ultra
// saca fotos de 3-12 MB (y de 50 MB en modo 200 MP); para leer un documento
// basta con unos 2.500 píxeles de lado, que ocupan 0,5-1,5 MB.
const LADO_MAXIMO = 2560
const CALIDAD = 0.85
const NO_TOCAR_HASTA = 1.5 * 1024 * 1024

export async function prepararImagen(archivo) {
  if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return archivo   // PDF, HEIC…: tal cual
  let mapa
  try {
    mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  } catch {
    return archivo
  }
  const escala = Math.min(1, LADO_MAXIMO / Math.max(mapa.width, mapa.height))
  if (escala === 1 && archivo.size <= NO_TOCAR_HASTA) { mapa.close?.(); return archivo }

  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(mapa.width * escala)
  lienzo.height = Math.round(mapa.height * escala)
  const ctx = lienzo.getContext('2d')
  ctx.fillStyle = '#fff'                       // fondo blanco para PNG con transparencia
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height)
  mapa.close?.()
  const blob = await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', CALIDAD))
  if (!blob || blob.size >= archivo.size) return archivo
  const nombre = (archivo.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], nombre, { type: 'image/jpeg', lastModified: archivo.lastModified })
}
