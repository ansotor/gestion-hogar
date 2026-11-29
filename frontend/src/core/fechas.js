// Utilidades de fechas. Las fechas de la API llegan como "AAAA-MM-DD".

export function formatearFecha(iso) {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export function hoyIso() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Suma años a una fecha ISO (29/02 pasa a 28/02 si el año no es bisiesto).
export function sumarAnios(iso, anios) {
  const [a, m, d] = iso.split('-').map(Number)
  const ultimo = new Date(a + anios, m, 0).getDate()
  const p = (n) => String(n).padStart(2, '0')
  return `${a + anios}-${p(m)}-${p(Math.min(d, ultimo))}`
}

export function textoDias(dias) {
  if (dias === null || dias === undefined) return 'Sin caducidad'
  if (dias === 0) return 'Caduca hoy'
  if (dias === 1) return 'Caduca mañana'
  if (dias === -1) return 'Caducó ayer'
  if (dias < 0) return `Caducó hace ${plural(-dias)}`
  return `Faltan ${plural(dias)}`
}

function plural(dias) {
  if (dias >= 730) return `${Math.floor(dias / 365)} años`
  if (dias >= 60) return `${Math.floor(dias / 30)} meses`
  return `${dias} días`
}
