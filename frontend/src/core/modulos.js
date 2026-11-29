// Registro central de módulos. Para añadir uno nuevo (vehículos, salud...):
// crea src/modules/<nombre>/index.js con la misma forma y añádelo aquí.
import documentos from '../modules/documentos/index.js'
import inventario from '../modules/inventario/index.js'
import gastos from '../modules/gastos/index.js'

export const MODULOS = [documentos, inventario, gastos]

export function moduloDeRuta(ruta) {
  return MODULOS.find((m) => m.activo && m.id === ruta[0])
}
