// Punto de entrada. El primer argumento elige qué hace el contenedor:
//   archivos            servicio de adjuntos (gh_archivos)
//   copias              servicio de copias de seguridad (gh_copias)
//   copia [etiqueta]    hace una copia ahora y termina
//   probar <fichero>    comprueba una copia restaurándola en una base temporal
//   restaurar <fichero> restaura una copia (¡sustituye los datos actuales!)
import path from 'node:path'

const [modo, arg] = process.argv.slice(2)
const ruta = (f) => path.isAbsolute(f) ? f : path.join(process.env.COPIAS_RAIZ || '/copias', f)

async function principal() {
  if (modo === 'archivos') return (await import('./archivos.js')).iniciar()
  const copias = await import('./copias.js')
  if (modo === 'copias') return copias.iniciar()
  let r
  if (modo === 'copia') r = await copias.hacerCopia({ etiqueta: arg })
  else if (modo === 'probar' && arg) {
    r = await copias.probarCopia(ruta(arg))
    delete r.manifiesto
  } else if (modo === 'restaurar' && arg) r = await copias.restaurar(ruta(arg))
  else {
    console.error('Uso: node src/index.js archivos|copias|copia [etiqueta]|probar <fichero>|restaurar <fichero>')
    process.exit(2)
  }
  console.log(JSON.stringify(r, null, 2))
  process.exit(r.ok === false || r.correcta === false ? 1 : 0)
}

principal().catch((e) => {
  console.error(`ERROR: ${e.message}`)
  process.exit(1)
})
