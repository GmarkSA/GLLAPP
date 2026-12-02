import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import dayjs from 'dayjs'

/**
 * Un mes sin ventas se quedaba en Borrador para siempre.
 *
 * «Generar Póliza Borrador» devolvía 400 —el asiento no puede tener las dos
 * líneas en cero— y «Marcar como Presentada» solo aparecía después de
 * generarla. Sin débito no hay nada que compensar, así que la póliza no hace
 * falta: lo que faltaba era poder cerrar el mes sin ella.
 *
 * Aquí se comprueba que el botón aparece y que el motivo se explica.
 */
const HOY = dayjs()

const SIN_POLIZA = {
  id: 'decl-1', mes: HOY.month() + 1, anio: HOY.year(), status: 'borrador',
  baseVentas: 0, ivaDebitoFiscal: 0,
  baseCompras: 1200000, ivaCreditoFiscal: 326756,
  ivaNeto: -326756, retencionIva: 0, polizaId: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  snapshot: {
    notasCredito: { emitidas: 0, recibidas: 0 },
    ventasDesglose:  {},
    comprasDesglose: { bienes: { base: 1200000, iva: 326756 } },
    polizaNoRequerida: true,
    polizaNoRequeridaMotivo:
      'El período no tiene débito fiscal que compensar: el crédito del mes queda como remanente.',
  },
}

/** La misma declaración, pero con ventas: aquí la póliza sí hace falta. */
const CON_VENTAS = {
  ...SIN_POLIZA,
  ivaDebitoFiscal: 50000, baseVentas: 416666,
  snapshot: { ...SIN_POLIZA.snapshot, polizaNoRequerida: false, polizaNoRequeridaMotivo: undefined },
}

let declaracion: any = SIN_POLIZA

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

vi.mock('../../store/companyStore', () => ({
  useCompanyStore: (selector: (s: unknown) => unknown) =>
    selector({ activeCompany: { taxId: '9663968-7', legalName: 'LUUM, S.A.' } }),
}))

const marcarIvaPresentada = vi.fn(async () => ({ ...declaracion, status: 'presentada' }))

vi.mock('../../api/reportes', () => ({
  getDeclaracionesIva:      vi.fn(async () => [declaracion]),
  generarBorradorIva:       vi.fn(async () => declaracion),
  generarPolizaBorradorIva: vi.fn(async () => declaracion),
  marcarIvaPresentada:      (...a: unknown[]) => marcarIvaPresentada(...(a as [])),
  actualizarDeclaracionIva: vi.fn(async () => declaracion),
  sincronizarEstadoIva:     vi.fn(async () => declaracion),
}))

const { default: Declaracion2237 } = await import('./Declaracion2237')

describe('un mes que no necesita póliza', () => {
  let contenedor: HTMLDivElement
  let root: Root

  const dibujar = async () => {
    contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    root = createRoot(contenedor)
    await act(async () => { root.render(<Declaracion2237 />) })
  }

  const texto = () => contenedor.textContent ?? ''
  const botones = () => [...contenedor.querySelectorAll('button')]
    .map(b => b.textContent?.trim() ?? '')

  beforeEach(() => { declaracion = SIN_POLIZA })

  afterEach(() => {
    act(() => root.unmount())
    contenedor.remove()
    marcarIvaPresentada.mockClear()
  })

  it('ofrece cerrar el mes sin póliza', async () => {
    await dibujar()
    expect(botones().some(b => b.includes('Cerrar mes sin póliza'))).toBe(true)
  })

  it('dice por qué no hace falta la póliza', async () => {
    await dibujar()
    expect(texto()).toContain('no tiene débito fiscal que compensar')
  })

  /** Y el botón cierra el mes de verdad. */
  it('al pulsarlo, marca la declaración como presentada', async () => {
    await dibujar()
    const boton = [...contenedor.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').includes('Cerrar mes sin póliza'))!
    await act(async () => { boton.click() })

    expect(marcarIvaPresentada).toHaveBeenCalledWith('decl-1')
  })

  /** Con ventas vuelve a exigirse la póliza: no se puede saltar el paso. */
  it('con débito fiscal, el botón de cerrar no aparece', async () => {
    declaracion = CON_VENTAS
    await dibujar()

    expect(botones().some(b => b.includes('Cerrar mes sin póliza'))).toBe(false)
    expect(botones().some(b => b.includes('Generar Póliza Borrador'))).toBe(true)
  })

  /** Y una vez presentada, ya no se ofrece cerrar otra vez. */
  it('presentada, ya no ofrece cerrar el mes', async () => {
    declaracion = { ...SIN_POLIZA, status: 'presentada' }
    await dibujar()

    expect(botones().some(b => b.includes('Cerrar mes sin póliza'))).toBe(false)
  })
})
