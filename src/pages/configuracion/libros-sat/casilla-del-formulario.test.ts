import { describe, it, expect } from 'vitest'
import {
  CASILLAS_COMPRAS, CASILLAS_VENTAS, type LibroColumn,
} from '../../../api/libros-sat'
// El formulario en crudo: de ahí sale la lista esperada, no de una copia a mano.
import FUENTE_2237 from '../../reportes/Declaracion2237.tsx?raw'

/**
 * Qué casilla del formulario de IVA le toca a cada columna del libro.
 *
 * El libro es una tabla: una columna más y listo. El 2237 no — tiene
 * renglones fijos, así que una columna creada por el usuario necesita que
 * alguien diga en cuál va. Eso vivía en una lista escrita en el código, y por
 * eso la columna `peq_contri_export` de LUUM no llegaba a ninguna casilla: la
 * lista decía `peq_contri_ex` y los Q2,965.00 se perdían de vista.
 *
 * Ahora lo asigna el usuario. Para que eso sirva, el catálogo de casillas
 * tiene que ser EXACTAMENTE el del formulario: ofrecer una casilla que el
 * formulario no lee —o callarse una que sí— vuelve a perder el monto.
 *
 * Por eso la lista esperada no se escribe aquí: se lee del formulario.
 */

/** Las claves que el formulario declara para su desglose, leídas de él. */
const clavesDelFormulario = (interfaz: 'EditVentas' | 'EditCompras'): string[] => {
  const bloque = FUENTE_2237.split(`interface ${interfaz} {`)[1]?.split('\n}')[0] ?? ''
  const claves = [...bloque.matchAll(/^\s{2}(\w+)\s*:/gm)].map(m => m[1])
  // Si el formulario cambia de forma y esto deja de encontrar nada, la prueba
  // pasaría comparando dos listas vacías. No vale.
  expect(claves.length).toBeGreaterThan(4)
  return claves
}

describe('el catálogo de casillas de COMPRAS', () => {
  it('ofrece exactamente los renglones de los cuadros 5 y 6', () => {
    const delFormulario = clavesDelFormulario('EditCompras')
      // `retencionIva` no es una casilla de desglose sino un total aparte.
      .filter(k => k !== 'retencionIva')
    expect(CASILLAS_COMPRAS.map(c => c.value).sort()).toEqual(delFormulario.sort())
  })

  it('ninguna se repite', () => {
    const vistas = new Set(CASILLAS_COMPRAS.map(c => c.value))
    expect(vistas.size).toBe(CASILLAS_COMPRAS.length)
  })

  /** Agrupadas por cuadro, para no tener que adivinar dónde cae cada una. */
  it('van agrupadas por cuadro del formulario', () => {
    const grupos = new Set(CASILLAS_COMPRAS.map(c => c.grupo))
    expect(grupos.size).toBe(2)
    expect([...grupos].some(g => g.startsWith('5.'))).toBe(true)
    expect([...grupos].some(g => g.startsWith('6.'))).toBe(true)
  })

  /** Las tres casillas de exportación, que son las que faltaban. */
  it('tiene las tres casillas de las compras de exportación', () => {
    for (const clave of ['serviciosExportacion', 'bienesExportacion', 'pequenoContribuyenteExportacion']) {
      expect(CASILLAS_COMPRAS.find(c => c.value === clave)).toBeDefined()
    }
  })

  it('cada casilla tiene su etiqueta', () => {
    for (const c of CASILLAS_COMPRAS) expect(c.label.trim().length).toBeGreaterThan(3)
  })
})

describe('el catálogo de casillas de VENTAS', () => {
  it('ofrece exactamente los renglones de los cuadros 3 y 4', () => {
    expect(CASILLAS_VENTAS.map(c => c.value).sort())
      .toEqual(clavesDelFormulario('EditVentas').sort())
  })

  it('cubre los cuadros 3 y 4', () => {
    const grupos = new Set(CASILLAS_VENTAS.map(c => c.grupo))
    expect([...grupos].some(g => g.startsWith('3.'))).toBe(true)
    expect([...grupos].some(g => g.startsWith('4.'))).toBe(true)
  })

  /**
   * `exportacion` es la que el sistema sí calcula sola, y era la única que
   * NO se podía escoger: el catálogo ofrecía los destinos pero no el total.
   */
  it('incluye el total de exportación y sus destinos', () => {
    for (const clave of ['exportacion', 'exportacionCA', 'exportacionResto', 'transferenciasFyduca']) {
      expect(CASILLAS_VENTAS.find(c => c.value === clave)).toBeDefined()
    }
  })

  it('ninguna se repite', () => {
    const vistas = new Set(CASILLAS_VENTAS.map(c => c.value))
    expect(vistas.size).toBe(CASILLAS_VENTAS.length)
  })
})

/**
 * La columna guarda su casilla, y sin asignar sigue funcionando como antes:
 * cae donde su nombre coincida con los de serie.
 */
describe('la columna del libro', () => {
  it('puede llevar su casilla', () => {
    const col: LibroColumn = {
      key: 'servicios_ex', label: 'Servicios Exportación',
      sortOrder: 8, isActive: true, casillaIva: 'serviciosExportacion',
    }
    expect(col.casillaIva).toBe('serviciosExportacion')
  })

  it('y sin asignar sigue siendo válida', () => {
    const col: LibroColumn = {
      key: 'bienes', label: 'Compra Bienes', sortOrder: 1, isActive: true,
    }
    expect(col.casillaIva).toBeUndefined()
  })
})
