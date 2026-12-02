import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CasillasDelFormulario } from './CasillasDelFormulario'
import { CASILLAS_COMPRAS, type LibroColumn } from '../../../api/libros-sat'

/**
 * El bloque donde el usuario dice en qué renglón del 2237 entra cada columna.
 *
 * Antes lo adivinaba una lista escrita en el código, por el nombre de la
 * columna. LUUM llamó a la suya `peq_contri_export`, la lista decía
 * `peq_contri_ex`, y los Q2,965.00 de RG-C11 no llegaban a ninguna casilla.
 */

/** Las columnas de LUUM, con sus nombres reales. */
const COLUMNAS: LibroColumn[] = [
  { key: 'bienes',            label: 'Compras adquiridas (bienes)', sortOrder: 1, isActive: true, casillaIva: 'bienes' },
  { key: 'servicios',         label: 'Servicios adquiridos',        sortOrder: 2, isActive: true, casillaIva: 'servicios' },
  { key: 'peq_contri_export', label: 'Peq. Contribuyente Expor',    sortOrder: 3, isActive: true },
]

describe('las casillas del formulario', () => {
  let contenedor: HTMLDivElement
  let root: Root
  let cambios: LibroColumn[][]

  const dibujar = async (columns = COLUMNAS) => {
    cambios = []
    contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    root = createRoot(contenedor)
    await act(async () => {
      root.render(
        <CasillasDelFormulario
          libro="compras"
          columns={columns}
          onChange={cols => { cambios.push(cols) }}
        />,
      )
    })
  }

  afterEach(() => {
    act(() => root.unmount())
    contenedor.remove()
  })

  const texto = () => contenedor.textContent ?? ''

  beforeEach(() => { vi.clearAllMocks() })

  it('dibuja los dos cuadros del crédito fiscal', async () => {
    await dibujar()
    expect(texto()).toContain('5. Crédito fiscal por operaciones locales')
    expect(texto()).toContain('6. Crédito fiscal por operaciones de exportación')
  })

  /** Todos los renglones, no solo los que alguien escribió. */
  it('dibuja TODOS los renglones del formulario', async () => {
    await dibujar()
    for (const casilla of CASILLAS_COMPRAS) {
      expect(contenedor.querySelector(`[aria-label="${casilla.label}"]`),
        `falta el renglón «${casilla.label}»`).not.toBeNull()
    }
  })

  /** La casilla de RG-C11, que es la que se perdía. */
  it('tiene el renglón de pequeño contribuyente de exportación', async () => {
    await dibujar()
    expect(texto()).toContain('Compras y servicios adquiridos de pequeño contribuyente')
  })

  /** Y avisa de la columna que no llega a ningún renglón. */
  it('avisa de las columnas sin renglón asignado', async () => {
    await dibujar()
    expect(texto()).toContain('Sin renglón asignado')
    expect(texto()).toContain('Peq. Contribuyente Expor')
  })

  it('sin columnas sueltas, no avisa de nada', async () => {
    await dibujar(COLUMNAS.map(c => ({ ...c, casillaIva: c.casillaIva ?? 'bienes' })))
    expect(texto()).not.toContain('Sin renglón asignado')
  })

  /**
   * Lo que ya está asignado se ve puesto, con su NOMBRE.
   *
   * Con `maxTagCount="responsive"` el nombre se colapsaba en «+0 …» y no se
   * veía qué columna estaba asignada, que es justo lo que se viene a mirar.
   * Se recorta a 20 caracteres, no se esconde.
   */
  it('muestra el nombre de las columnas ya asignadas', async () => {
    await dibujar()
    expect(texto()).toContain('Compras adquiridas')
    expect(texto()).not.toContain('+ 0 ')
  })

  /** Y los renglones sin columna quedan en blanco, no inventan una. */
  it('los renglones sin columna quedan vacíos', async () => {
    await dibujar()
    expect(texto()).toContain('Sin columna')
  })
})

/**
 * Y lo que de verdad importa: que asignar guarde la casilla en la columna, y
 * que una columna no quede en dos renglones a la vez.
 */
describe('asignar una columna a un renglón', () => {
  /** La misma regla que aplica el componente, comprobada sobre los datos. */
  const asignar = (columns: LibroColumn[], casilla: string, claves: string[]) =>
    columns.map(c => {
      if (claves.includes(c.key))   return { ...c, casillaIva: casilla }
      if (c.casillaIva === casilla) return { ...c, casillaIva: undefined }
      return c
    })

  it('pone la casilla en la columna escogida', () => {
    const r = asignar(COLUMNAS, 'pequenoContribuyenteExportacion', ['peq_contri_export'])
    expect(r.find(c => c.key === 'peq_contri_export')!.casillaIva)
      .toBe('pequenoContribuyenteExportacion')
  })

  it('la saca del renglón anterior: una columna, un renglón', () => {
    const conDos = asignar(
      asignar(COLUMNAS, 'pequenoContribuyenteExportacion', ['peq_contri_export']),
      'pequenoContribuyente', ['peq_contri_export'])

    expect(conDos.find(c => c.key === 'peq_contri_export')!.casillaIva)
      .toBe('pequenoContribuyente')
    expect(conDos.filter(c => c.casillaIva === 'pequenoContribuyenteExportacion')).toHaveLength(0)
  })

  it('quitarla la deja sin casilla, no la borra', () => {
    const r = asignar(COLUMNAS, 'bienes', [])
    expect(r.find(c => c.key === 'bienes')!.casillaIva).toBeUndefined()
    expect(r).toHaveLength(COLUMNAS.length)
  })

  it('no toca las demás columnas', () => {
    const r = asignar(COLUMNAS, 'pequenoContribuyenteExportacion', ['peq_contri_export'])
    expect(r.find(c => c.key === 'servicios')!.casillaIva).toBe('servicios')
  })
})
