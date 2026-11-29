import ListaDocumentos from './ListaDocumentos.jsx'
import FormularioDocumento from './FormularioDocumento.jsx'

// #/documentos            -> lista
// #/documentos/nuevo      -> alta
// #/documentos/<uuid>     -> edición
export default function PantallaDocumentos({ ruta }) {
  const [, id] = ruta
  if (id === 'nuevo') return <FormularioDocumento />
  if (id) return <FormularioDocumento id={id} />
  return <ListaDocumentos />
}
