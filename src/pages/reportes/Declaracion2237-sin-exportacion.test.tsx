import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import dayjs from 'dayjs'

/**
 * Un contribuyente que NO exporta no ve los cuadros 4 y 6.
 *
 * El formulario 2237 pregunta antes de nada «¿Realiza operaciones de
 * exportación y/o transferencia?», y de esa casilla depende que se habiliten
 * los cuadros de exportación. Lucía los dibujaba siempre, en ceros, ocupando
 * media hoja de una declaración que no los lleva — y el contador los compara
 * renglón por renglón contra el formulario oficial antes de presentar.
 *
 * LUUM exporta; la mayoría de los clientes no. Esta prueba es por ellos.
 */
const HOY = dayjs()

/** La misma declaración de la prueba hermana, pero sin una sola exportación. */
const SIN_EXPORTACION = {
  id: 'decl-2', mes: HOY.month() + 1, anio: HOY.year(), status: 'borrador',
  baseVentas: 10000, ivaDebitoFiscal: 1200,
  baseCompras: 4000, ivaCreditoFiscal: 480,
  ivaNeto: 720, retencionIva: 0, polizaId: null,
  updatedAt: '2026-09-16T00:00:00.000Z',
  snapshot: {
    notasCredito: { emitidas: 0, recibidas: 0 },
    realizaExportaciones: false,
    ventasDesglose:  { bienes: { base: 10000, iva: 1200 }, exportacion: { base: 0, iva: 0 } },
    comprasDesglose: { bienes: { base: 4000,  iva: 480 } },
  },
  ventasDesglose:  { bienes: { base: 10000, iva: 1200 } },
  comprasDesglose: { bienes: { base: 4000,  iva: 480 } },
}

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

vi.mock('../../store/companyStore', () => ({
  useCompanyStore: (selector: (s: unknown) => unknown) =>
    selector({ activeCompany: { taxId: '4677003-9', legalName: 'PROARTE, S.A.' } }),
}))

vi.mock('../../api/reportes', () => ({
  getDeclaracionesIva:      vi.fn(async () => [SIN_EXPORTACION]),
  generarBorradorIva:       vi.fn(async () => SIN_EXPORTACION),
  generarPolizaBorradorIva: vi.fn(async () => SIN_EXPORTACION),
  marcarIvaPresentada:      vi.fn(async () => SIN_EXPORTACION),
  actualizarDeclaracionIva: vi.fn(async () => SIN_EXPORTACION),
  sincronizarEstadoIva:     vi.fn(async () => SIN_EXPORTACION),
}))

const { default: Declaracion2237 } = await import('./Declaracion2237')

describe('Declaración 2237 de quien no exporta', () => {
  let contenedor: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    root = createRoot(contenedor)
    await act(async () => { root.render(<Declaracion2237 />) })
  })

  afterEach(() => {
    act(() => root.unmount())
    contenedor.remove()
  })

  const texto = () => contenedor.textContent ?? ''

  it('pregunta lo que pregunta el formulario del SAT', () => {
    expect(texto()).toContain('¿Realiza operaciones de exportación y/o transferencia?')
  })

  it('y dice que no, porque el período no tuvo exportaciones', () => {
    expect(texto()).toContain('Los cuadros 4 y 6 no se presentan')
    expect(texto()).not.toContain('Se habilitan los cuadros 4 y 6')
  })

  it('el cuadro 4 no se dibuja', () => {
    expect(texto()).not.toContain('4. DÉBITO FISCAL POR OPERACIONES DE EXPORTACIÓN')
    expect(texto()).not.toContain('Sumatoria BASE y DÉBITOS de exportación')
  })

  it('el cuadro 6 tampoco', () => {
    expect(texto()).not.toContain('6. CRÉDITO FISCAL POR OPERACIONES DE EXPORTACIÓN')
    expect(texto()).not.toContain('Factor de proporcionalidad')
  })

  /** Y el resto del formulario queda intacto: solo se quitan esos dos. */
  it('los cuadros que sí le tocan siguen ahí', () => {
    for (const seccion of [
      '1. NIT DEL CONTRIBUYENTE',
      '2. PERÍODO DE IMPOSICIÓN',
      '3. DÉBITO FISCAL POR OPERACIONES LOCALES',
      '5. CRÉDITO FISCAL POR OPERACIONES LOCALES',
      '7. DETERMINACIÓN DEL CRÉDITO FISCAL O IMPUESTO A PAGAR',
    ]) expect(texto()).toContain(seccion)
  })

  it('y sus cifras no cambian', () => {
    expect(texto()).toContain('10,000.00')   // base de débitos locales
    expect(texto()).toContain('1,200.00')    // débito fiscal
    expect(texto()).toContain('IMPUESTO A PAGAR')
  })

  /** Sin los dos cuadros, el formulario es más corto. */
  it('tiene menos renglones que el de un exportador', () => {
    const renglones = contenedor.querySelectorAll('tbody tr').length
    expect(renglones).toBeLessThan(68)
    expect(renglones).toBeGreaterThan(50)
  })
})
