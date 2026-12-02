import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import dayjs from 'dayjs'

/**
 * «No veo la NCV-00001 por ningún lado.»
 *
 * Existía, estaba emitida y ya afectaba la declaración de IVA. Pero el
 * listado de notas de crédito hacía esto:
 *
 *     catch { setData([]); setTotal(0) }
 *
 * Un 403 por permisos, un 400 o una caída del servidor se veían EXACTAMENTE
 * IGUAL que «no hay notas de crédito». Y encima la pantalla abre mostrando
 * solo el mes en curso, así que un documento de febrero es invisible en
 * diciembre sin que nada lo diga.
 *
 * Vacío y fallido son dos cosas distintas y tienen que verse distintas.
 */
let respuesta: () => Promise<any> = async () => ({ data: [], total: 0 })

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../../../auth/can', () => ({ useCan: () => () => true }))

vi.mock('../../../api/notas-credito', () => ({
  getNotasCredito:     () => respuesta(),
  deleteNotaCredito:   vi.fn(async () => null),
  emitirNotaCredito:   vi.fn(async () => null),
  anularNotaCredito:   vi.fn(async () => null),
  aplicarNotaCredito:  vi.fn(async () => null),
  reembolsarNotaCredito: vi.fn(async () => null),
  recomputeJournalNC:  vi.fn(async () => null),
  getNotaCredito:      vi.fn(async () => null),
  createNotaCredito:   vi.fn(async () => null),
  NC_STATUS_CONFIG: {
    draft:   { label: 'Borrador',         color: 'default' },
    sent:    { label: 'Emitida',          color: '#1faec2' },
    partial: { label: 'Aplicada parcial', color: '#1faec2' },
    paid:    { label: 'Aplicada total',   color: '#2ea172' },
    voided:  { label: 'Anulada',          color: 'volcano' },
  },
}))

const { default: NotasCreditoPage } = await import('./NotasCreditoPage')

describe('el listado de notas de crédito', () => {
  let contenedor: HTMLDivElement
  let root: Root

  const dibujar = async () => {
    contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    root = createRoot(contenedor)
    await act(async () => { root.render(<NotasCreditoPage />) })
  }

  const texto = () => contenedor.textContent ?? ''

  beforeEach(() => { respuesta = async () => ({ data: [], total: 0 }) })

  afterEach(() => {
    act(() => root.unmount())
    contenedor.remove()
  })

  /** Un 403 ya no se disfraza de «no hay nada». */
  it('dice que es un permiso cuando el servidor responde 403', async () => {
    respuesta = async () => { throw { response: { status: 403 } } }
    await dibujar()

    expect(texto()).toContain('No se pudo cargar el listado')
    expect(texto()).toContain('permiso')
    expect(texto()).toContain('ventas:notas-credito:read')
  })

  /** Y cualquier otro error enseña su mensaje, no uno inventado. */
  it('enseña el mensaje real de cualquier otro error', async () => {
    respuesta = async () => { throw { response: { status: 500, data: { message: 'La base no responde' } } } }
    await dibujar()

    expect(texto()).toContain('No se pudo cargar el listado')
    expect(texto()).toContain('La base no responde')
  })

  /** Sin error y sin datos, se dice que es por el RANGO. */
  it('cuando no hay nada, dice entre qué fechas buscó', async () => {
    await dibujar()
    const desde = dayjs().startOf('year').format('YYYY-MM-DD')

    expect(texto()).toContain('No hay notas de crédito entre')
    expect(texto()).toContain(desde)
    expect(texto()).toContain('amplíe el rango')
  })

  /** Y ofrece ampliarlo, que es lo que hacía falta para ver la de febrero. */
  it('ofrece ver todo el año', async () => {
    await dibujar()
    const botones = [...contenedor.querySelectorAll('button')].map(b => b.textContent ?? '')
    expect(botones.some(b => b.includes('Ver todo el año'))).toBe(true)
  })

  /** Con datos no molesta con ningún aviso. */
  it('con datos no avisa de nada', async () => {
    respuesta = async () => ({
      data: [{
        id: 'nc-1', invoiceNumber: 'NCV-00001', customerName: 'The Concious Home LLC',
        invoiceDate: '2026-02-25', status: 'sent', total: 2688, balance: 0,
        currency: 'USD', exchangeRate: 7.666070, items: [],
      }],
      total: 1,
    })
    await dibujar()

    expect(texto()).toContain('NCV-00001')
    expect(texto()).not.toContain('No hay notas de crédito entre')
    expect(texto()).not.toContain('No se pudo cargar el listado')
  })

  /** Un error no se queda pegado: al reintentar con éxito desaparece. */
  it('el aviso de error desaparece cuando la carga funciona', async () => {
    respuesta = async () => { throw { response: { status: 403 } } }
    await dibujar()
    expect(texto()).toContain('No se pudo cargar el listado')

    respuesta = async () => ({ data: [], total: 0 })
    const reintentar = [...contenedor.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').includes('Reintentar'))!
    await act(async () => { reintentar.click() })

    expect(texto()).not.toContain('No se pudo cargar el listado')
  })
  /**
   * El total viene en `meta.total`. Leyendo `res.total` daba siempre cero: el
   * contador decía «Total NCs: 0» y el aviso de «no hay ninguna» salía ENCIMA
   * del listado que sí mostraba la nota.
   */
  it('cuenta el total desde meta, no desde un campo que no existe', async () => {
    respuesta = async () => ({
      data: [{
        id: 'nc-1', invoiceNumber: 'NCV-00001', customerName: 'The Concious Home LLC',
        invoiceDate: '2026-02-25', status: 'sent', total: 2688, balance: 0,
        currency: 'USD', exchangeRate: 7.666070, items: [],
      }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    })
    await dibujar()

    expect(texto()).toContain('NCV-00001')
    expect(texto()).not.toContain('No hay notas de crédito entre')
  })

  /** Y aunque el total venga mal, si hay filas no se dice que no hay. */
  it('con filas en la tabla nunca dice que no hay ninguna', async () => {
    respuesta = async () => ({
      data: [{
        id: 'nc-1', invoiceNumber: 'NCV-00001', customerName: 'The Concious Home LLC',
        invoiceDate: '2026-02-25', status: 'sent', total: 2688, balance: 0,
        currency: 'USD', exchangeRate: 7.666070, items: [],
      }],
      total: 0,
    })
    await dibujar()

    expect(texto()).toContain('NCV-00001')
    expect(texto()).not.toContain('No hay notas de crédito entre')
  })
  /**
   * Y abre con el AÑO, no con el mes.
   *
   * El 1 de diciembre la pantalla mostraba del 01-12 al 02-12: una nota de
   * febrero quedaba invisible y parecía no existir.
   */
  it('abre mostrando el año completo', async () => {
    await dibujar()
    const desde = dayjs().startOf('year').format('YYYY-MM-DD')
    const hasta = dayjs().endOf('year').format('YYYY-MM-DD')

    expect(texto()).toContain(desde)
    expect(texto()).toContain(hasta)
  })

  /** Con eso, una nota de febrero se ve en diciembre sin tocar el filtro. */
  it('una nota de febrero se ve sin cambiar el rango', async () => {
    respuesta = async () => ({
      data: [{
        id: 'nc-1', invoiceNumber: 'NCV-00001', customerName: 'The Concious Home LLC',
        invoiceDate: '2026-02-25', status: 'sent', total: 2688, balance: 0,
        currency: 'USD', exchangeRate: 7.666070, items: [],
      }],
      meta: { total: 1 },
    })
    await dibujar()

    expect(texto()).toContain('NCV-00001')
  })
})
