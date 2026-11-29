// Iconos SVG en línea (estilo trazo, 24x24). Sin dependencias externas.
const base = {
  width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
}

const Icono = ({ children, className = 'size-5' }) => (
  <svg {...base} className={className}>{children}</svg>
)

export const IconoDocumento = (p) => (
  <Icono {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Icono>
)
export const IconoCaja = (p) => (
  <Icono {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></Icono>
)
export const IconoEuro = (p) => (
  <Icono {...p}><path d="M17 6.5A6 6 0 0 0 7.5 9M7.5 15a6 6 0 0 0 9.5 2.5M5 10h8M5 14h8" /></Icono>
)
export const IconoMas = (p) => (<Icono {...p}><path d="M12 5v14M5 12h14" /></Icono>)
export const IconoAtras = (p) => (<Icono {...p}><path d="m15 18-6-6 6-6" /></Icono>)
export const IconoSalir = (p) => (
  <Icono {...p}><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h11" /></Icono>
)
export const IconoBuscar = (p) => (<Icono {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Icono>)
export const IconoPapelera = (p) => (
  <Icono {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></Icono>
)
export const IconoReloj = (p) => (<Icono {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icono>)
export const IconoRecargar = (p) => (
  <Icono {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></Icono>
)
export const IconoAjustes = (p) => (
  <Icono {...p}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></Icono>
)
export const IconoCampanaOff = (p) => (
  <Icono {...p}><path d="M9 18a3 3 0 0 0 6 0M6 8a6 6 0 0 1 10.3-4.2M18 9.5V13l2 3H8M4 4l16 16M6 8v5l-2 3h2" /></Icono>
)
export const IconoClip = (p) => (
  <Icono {...p}><path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l8-8" /></Icono>
)
export const IconoCamara = (p) => (
  <Icono {...p}><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></Icono>
)
export const IconoSubir = (p) => (
  <Icono {...p}><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Icono>
)
export const IconoDescargar = (p) => (
  <Icono {...p}><path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Icono>
)
export const IconoCerrar = (p) => (<Icono {...p}><path d="M6 6l12 12M18 6 6 18" /></Icono>)
export const IconoPdf = (p) => (
  <Icono {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M8.5 16.5v-4h1.2a1.2 1.2 0 0 1 0 2.4H8.5M13 12.5v4h.8a1.6 1.6 0 0 0 1.6-1.6v-.8a1.6 1.6 0 0 0-1.6-1.6zM17.5 12.5H16v4M16 14.5h1.2" /></Icono>
)
export const IconoEscudo = (p) => (
  <Icono {...p}><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></Icono>
)
