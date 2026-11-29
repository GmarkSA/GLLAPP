import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

/**
 * El sobrante se calcula sobre lo que QUEDA del movimiento.
 *
 * Caso real: un pago de Q366 se repartió entre dos facturas de proveedores
 * distintos —Q116 a PATSY y Q160 a La Panería— y el sobrante de Q90 debía ir
 * a una cuenta de gasto.
 *
 * La pantalla calculaba el remanente como «monto del movimiento menos lo que
 * estoy aplicando AHORA», sin saber nada de lo aplicado antes. Al volver a
 * abrir el movimiento ofrecía repartir los Q366 enteros, dejaba aplicar más
 * de lo que quedaba, y el sobrante que proponía no era Q90.
 */

const MOVIMIENTO = {
  id: 'tx-366', bankAccountId: 'ba-gtq', transactionDate: '2026-01-29',
  description: 'Pago Proveedores', reference: '2',
  type: 'debit' as const, amount: 366, currency: 'GTQ',
  status: 'reconciled', rawData: {},
}

const CUENTA = {
  id: 'ba-gtq', name: 'Luum, S.A. GTQ', currency: 'GTQ',
  glAccountId: 'acc-113001', glAccountCode: '113001', glAccountName: 'Banco GTQ',
}

const getAplicadoDelMovimiento = vi.fn(async (_id: string, _tx: string) => ({
  aplicado: 276,
  polizas: [
    { id: 'je-157', entryNumber: 'POL-00157', monto: 116 },
    { id: 'je-158', entryNumber: 'POL-00158', monto: 160 },
  ],
}))

vi.mock('../../api/bancos', async (original) => ({
  ...(await original<any>()),
  getAplicadoDelMovimiento: (id: string, tx: string) => getAplicadoDelMovimiento(id, tx),
  updateTransaction: vi.fn(),
}))

vi.mock('../../api/compras', async (original) => ({
  ...(await original<any>()),
  getBills: vi.fn(async () => ({ data: [] })),
  getAccountDefaults: vi.fn(async () => ({})),
  getVendors: vi.fn(async () => ({ data: [] })),
  getVendorAdvances: vi.fn(async () => ({ data: [] })),
}))

vi.mock('../../api/facturas', async (original) => ({
  ...(await original<any>()),
  getInvoices: vi.fn(async () => ({ data: [] })),
}))

vi.mock('../../api/monedas', async (original) => ({
  ...(await original<any>()),
  getExchangeRateForDate: vi.fn(async () => null),
  tipoDeCambioOficial: vi.fn(async () => null),
}))

vi.mock('./TrasladoEnCategorizacion', () => ({ __esModule: true, default: () => null }))

describe('categorizar un movimiento ya trabajado', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getAplicadoDelMovimiento.mockClear()
    getAplicadoDelMovimiento.mockResolvedValue({
      aplicado: 276,
      polizas: [
        { id: 'je-157', entryNumber: 'POL-00157', monto: 116 },
        { id: 'je-158', entryNumber: 'POL-00158', monto: 160 },
      ],
    } as any)
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async () => {
    const { default: Drawer } = await import('./CategorizarDrawer')
    await act(async () => {
      root.render(
        <MemoryRouter>
          <Drawer
            open transaction={MOVIMIENTO as any} account={CUENTA as any}
            onClose={() => {}} onSaved={() => {}}
          />
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 180)) })
  }

  const texto = () => document.body.textContent ?? ''

  it('pregunta cuánto lleva contabilizado el movimiento', async () => {
    await dibujar()
    expect(getAplicadoDelMovimiento).toHaveBeenCalledWith('ba-gtq', 'tx-366')
  })

  it('lo dice antes de empezar a repartir', async () => {
    await dibujar()
    expect(texto()).toContain('Ya contabilizado')
    expect(texto()).toContain('276.00')
  })

  /** El número que importa: de Q366 quedan Q90, no Q366 ni Q206. */
  it('muestra lo que queda por repartir: Q 90.00', async () => {
    await dibujar()
    expect(texto()).toContain('Queda por repartir')
    expect(texto()).toContain('90.00')
  })

  describe('un movimiento sin tocar', () => {
    it('no muestra el aviso, porque no hay nada que descontar', async () => {
      getAplicadoDelMovimiento.mockResolvedValue({ aplicado: 0, polizas: [] } as any)
      await dibujar()
      expect(document.body.querySelector('[data-ya-aplicado]')).toBeNull()
    })
  })

  describe('un movimiento ya repartido del todo', () => {
    it('lo dice, en vez de ofrecer un sobrante que no existe', async () => {
      getAplicadoDelMovimiento.mockResolvedValue({ aplicado: 366, polizas: [] } as any)
      await dibujar()
      expect(texto()).toContain('Movimiento completo')
      expect(texto()).not.toContain('Queda por repartir')
    })
  })

  /**
   * Si no se puede saber lo aplicado, categorizar tiene que poder hacerse
   * igual: se sigue con cero, que es como funcionaba antes.
   */
  it('si la consulta falla, la pantalla sigue sirviendo', async () => {
    getAplicadoDelMovimiento.mockRejectedValue(new Error('500'))
    await dibujar()
    expect(texto()).toContain('Pago Proveedores')
    expect(document.body.querySelector('[data-ya-aplicado]')).toBeNull()
  })
})
