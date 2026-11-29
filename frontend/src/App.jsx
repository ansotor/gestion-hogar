import { useSesion } from './core/sesion.jsx'
import { useRuta } from './core/router.js'
import { MODULOS, moduloDeRuta } from './core/modulos.js'
import Layout from './core/Layout.jsx'
import Login from './core/Login.jsx'

export default function App() {
  const { sesion } = useSesion()
  const ruta = useRuta()

  if (!sesion) return <Login />

  const modulo = moduloDeRuta(ruta) ?? MODULOS.find((m) => m.activo)
  const Pantalla = modulo.Pantalla

  return (
    <Layout moduloActual={modulo.id}>
      <Pantalla ruta={ruta} />
    </Layout>
  )
}
