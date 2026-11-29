// Estados que calcula la vista api.documentos_estado, con su presentación.
// "urgente" es solo visual: por renovar y a 7 días o menos.

export const DIAS_URGENTE = 7

export const ESTADOS = {
  caducado:      { nombre: 'Caducados',     corto: 'Caducado',      orden: 0, punto: 'bg-red-500',
                   insignia: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200' },
  urgente:       { nombre: 'Urgentes',      corto: 'Urgente',       orden: 1, punto: 'bg-orange-500',
                   insignia: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200' },
  por_renovar:   { nombre: 'Por renovar',   corto: 'Por renovar',   orden: 2, punto: 'bg-amber-400',
                   insignia: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  vigente:       { nombre: 'Vigentes',      corto: 'Vigente',       orden: 3, punto: 'bg-emerald-500',
                   insignia: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  sin_caducidad: { nombre: 'Sin caducidad', corto: 'Sin caducidad', orden: 4, punto: 'bg-stone-400',
                   insignia: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300' },
}

export function estadoVisual(doc) {
  if (doc.estado === 'por_renovar' && doc.dias_restantes <= DIAS_URGENTE) return 'urgente'
  return doc.estado
}
