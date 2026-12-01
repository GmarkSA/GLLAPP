import { describe, it, expect } from 'vitest'

/**
 * La integración de inventario se lee de corrido, como las demás.
 *
 * Tenía `scroll={{ x: 'max-content', y: 260 }}`: con un inventario de
 * cualquier tamaño se veían tres artículos y el resto quedaba detrás de una
 * barra de desplazamiento de 260 píxeles, con el panel medio vacío debajo.
 * Ninguna otra integración lleva tope de alto —cartera, activo fijo y las
 * líneas del mayor crecen y lo que se desplaza es la columna entera—, así que
 * era el único panel que se leía distinto.
 *
 * Se mira el código porque lo que falla aquí es una prop de la tabla, no el
 * cálculo: montar el panel en jsdom no diría nada del alto, que lo resuelve
 * el navegador.
 */

const FUENTE = (Object.values(
  import.meta.glob('./IntegracionesContablesPage.tsx', {
    query: '?raw', import: 'default', eager: true,
  }),
)[0] ?? '') as string

/** El bloque del panel de inventario. */
const PANEL = (() => {
  const desde = FUENTE.indexOf('function InventarioPanel')
  const hasta = FUENTE.indexOf('function ActivoFijoPanel')
  return FUENTE.slice(desde, hasta)
})()

describe('el panel de inventario', () => {
  it('existe el bloque que se está revisando', () => {
    expect(PANEL.length).toBeGreaterThan(200)
    expect(PANEL).toContain('dataSource={data.articulos}')
  })

  it('no lleva tope de alto', () => {
    expect(PANEL).not.toMatch(/scroll=\{\{[^}]*\by\s*:/)
  })

  /** El desplazamiento horizontal sí se queda: la tabla tiene cinco columnas. */
  it('conserva el desplazamiento horizontal', () => {
    expect(PANEL).toContain("scroll={{ x: 'max-content' }}")
  })

  /** Y sigue mostrando todo lo que llega: nada de paginar la lista. */
  it('no pagina', () => {
    expect(PANEL).toContain('pagination={false}')
  })

  /**
   * La comparación que da sentido al cambio: ningún otro panel tiene tope, y
   * si alguien le pone uno a inventario otra vez, esto lo detiene.
   */
  it('ninguna integración de esta pantalla tiene tope de alto', () => {
    const conTope = FUENTE.match(/scroll=\{\{[^}]*\by\s*:/g) ?? []
    expect(conTope).toHaveLength(0)
  })
})
