// Enrutado mínimo por hash (#/documentos/123). Sin dependencias y compatible
// con la PWA instalada: el servidor solo tiene que servir index.html.
import { useEffect, useState } from 'react'

function leer() {
  const limpio = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  return limpio.split('/').filter(Boolean).map(decodeURIComponent)
}

export function useRuta() {
  const [ruta, setRuta] = useState(leer)
  useEffect(() => {
    const alCambiar = () => setRuta(leer())
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return ruta
}

export function ir(...partes) {
  window.location.hash = '/' + partes.map(encodeURIComponent).join('/')
}

export function enlace(...partes) {
  return '#/' + partes.map(encodeURIComponent).join('/')
}
