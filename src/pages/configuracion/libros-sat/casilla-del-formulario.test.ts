import { describe, it, expect } from 'vitest'
import {
  CASILLAS_COMPRAS, CASILLAS_VENTAS, type LibroColumn,
} from '../../../api/libros-sat'

/**
 * Qué casilla del formulario de IVA le toca a cada columna del libro.
 *
 * El libro es una tabla: una columna más y listo. El 2237 no — tiene
 * renglones fijos, así que una columna creada por el usuario necesita que
 * alguien diga en cuál va. Eso vivía en una lista escrita en el código, y por
 * eso las columnas de exportación de LUUM —`servicios_ex`, `bienes_expo`,
 * `peq_contri_ex`— se declaraban como compras LOCALES.
 *
 * Ahora se asigna desde la pantalla y el servidor la respeta.
 */

const CLAVES_DEL_FORMULARIO_COMPRAS = [
  // Cuadro 5 — operaciones locales
  'pequenoContribuyente', 'exento', 'combustibles', 'bienes', 'servicios',
  'fyduca', 'importacion', 'activosFijos', 'activosFijosImportados',
  // Cuadro 6 — operaciones de exportación
  'pequenoContribuyenteExportacion', 'combustiblesExportacion', 'bienesExportacion',
  'serviciosExportacion', 'importacionCAExportacion', 'fyducaExportacion',
  'importacionRestoExportacion', 'activosFijosExportacion',
  'activosFijosImpExportacion', 'facturasEspecialesExportacion',
  'retencionesExportacion',
]

describe('el catálogo de casillas de COMPRAS', () => {
  it('ofrece todos los renglones de los cuadros 5 y 6', () => {
    const ofrecidas = CASILLAS_COMPRAS.map(c => c.value).sort()
    expect(ofrecidas).toEqual([...CLAVES_DEL_FORMULARIO_COMPRAS].sort())
  })

  /** Las claves tienen que ser las que el formulario lee, no otras. */
  it('las claves son las que el formulario usa para leer el desglose', () => {
    for (const c of CASILLAS_COMPRAS) {
      expect(CLAVES_DEL_FORMULARIO_COMPRAS).toContain(c.value)
    }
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

  /** Los tres códigos que el dueño asignó tienen su casilla. */
  it('tiene las tres casillas de las compras de exportación', () => {
    for (const clave of ['serviciosExportacion', 'bienesExportacion', 'pequenoContribuyenteExportacion']) {
      expect(CASILLAS_COMPRAS.find(c => c.value === clave)).toBeDefined()
    }
  })
})

describe('el catálogo de casillas de VENTAS', () => {
  it('cubre los cuadros 3 y 4', () => {
    const grupos = new Set(CASILLAS_VENTAS.map(c => c.grupo))
    expect([...grupos].some(g => g.startsWith('3.'))).toBe(true)
    expect([...grupos].some(g => g.startsWith('4.'))).toBe(true)
  })

  it('incluye los destinos de exportación', () => {
    for (const clave of ['exportacionCA', 'exportacionResto', 'transferenciasFyduca']) {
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
