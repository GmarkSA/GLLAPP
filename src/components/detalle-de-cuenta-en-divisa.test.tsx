import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

/**
 * Ver una cuenta de banco en dólares.
 *
 * Caso real de LUUM, cuenta 114001 «Banco USD — Industrial-69», enero 2026.
 * El detalle solo se presentaba en quetzales —que es lo que va al balance— y
 * para cuadrarlo contra el estado de cuenta hacía falta verlo en dólares.
 *
 * Lo que vigila esta prueba:
 *  · que el interruptor aparezca SOLO donde hay otra moneda que mirar;
 *  · que al cambiar, cambien los movimientos Y los cuatro totales de arriba;
 *  · y que la revaluación de fin de mes valga cero en dólares, que es lo que
 *    hace que el saldo coincida con el del banco.
 */

const EN_DOLARES = {
  account: { id: 'acc-114001', code: '114001', name: 'Banco USD — Industrial-69', balanceType: 'Deudor' },
  period: { from: '2026-01-01', to: '2026-01-31' },
  monedaOriginal: 'USD',
  openingBalance: 525.33,
  totalDebit: 119720.02,
  totalCredit: 117975.31,
  closingBalance: 2270.04,
  openingBalanceFx: 68.52,
  totalDebitFx: 15615.20,
  totalCreditFx: 15387.67,
  closingBalanceFx: 296.05,
  movements: [
    {
      date: '2026-01-29', entryNumber: 'POL-2026-00192', docNumber: 'POL-2026-00192',
      sourceType: 'bank_transfer', sourceId: 'tr-1', entryType: null,
      reference: '9657', contactName: null,
      description: 'Traslado de Luum, S.A. USD a Luum, S.A. GTQ',
      debit: 0, credit: 27340.90, balance: 2271.08,
      debitFx: 0, creditFx: 3665.00, balanceFx: 296.19,
      exchangeRate: 7.46, currency: 'USD',
    },
    {
      date: '2026-01-31', entryNumber: 'POL-2026-00155', docNumber: 'POL-2026-00155',
      sourceType: 'currency_adjustment', sourceId: 'ca-1', entryType: null,
      reference: 'REVALUACION-USD', contactName: null,
      description: 'Revaluación USD 2026-01-31',
      debit: 0, credit: 1.04, balance: 2270.04,
      // La revaluación mueve quetzales sin mover un solo dólar.
      debitFx: 0, creditFx: 0, balanceFx: 296.05,
      exchangeRate: 7.667770, currency: 'USD',
    },
  ],
}

/** Una cuenta corriente de toda la vida: nada que mirar en otra moneda. */
const SOLO_QUETZALES = {
  ...EN_DOLARES,
  account: { id: 'acc-113001', code: '113001', name: 'Banco GTQ — Industrial-83', balanceType: 'Deudor' },
  monedaOriginal: null,
}

const getLibroMayor = vi.fn(async (..._a: any[]) => EN_DOLARES)

vi.mock('../api/reportes', async (original) => ({
  ...(await original<any>()),
  getLibroMayor: (...a: any[]) => getLibroMayor(...a),
}))

describe('el detalle de una cuenta en moneda extranjera', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getLibroMayor.mockClear()
    getLibroMayor.mockResolvedValue(EN_DOLARES as any)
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
    const { default: Panel } = await import('./AccountDrilldownDrawer')
    await act(async () => {
      root.render(
        <MemoryRouter>
          <Panel
            target={{
              accountId: 'acc-114001', accountName: 'Banco USD — Industrial-69',
              fromDate: '2026-01-01', toDate: '2026-01-31',
            }}
            onClose={() => {}}
          />
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })
  }

  const texto = () => document.body.textContent ?? ''

  const boton = (etiqueta: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('.ant-drawer button')]
      .find(b => (b.textContent ?? '').includes(etiqueta))

  const cambiarMoneda = async (etiqueta: string) => {
    const b = boton(etiqueta)
    expect(b, `no está el botón «${etiqueta}»`).toBeTruthy()
    await act(async () => { b!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 80)) })
  }

  it('ofrece verla en su moneda', async () => {
    await dibujar()
    expect(boton('Ver en USD')).toBeTruthy()
  })

  it('arranca en quetzales, que es la moneda de los libros', async () => {
    await dibujar()
    expect(texto()).toContain('27,340.90')
    expect(texto()).not.toContain('3,665.00')
  })

  it('al cambiar, los movimientos salen en dólares', async () => {
    await dibujar()
    await cambiarMoneda('Ver en USD')

    expect(texto()).toContain('3,665.00')
    expect(texto()).toContain('USD')
  })

  it('y los cuatro totales de arriba también', async () => {
    await dibujar()
    await cambiarMoneda('Ver en USD')

    expect(texto()).toContain('296.05')    // saldo final en dólares
    expect(texto()).toContain('68.52')     // saldo inicial en dólares
    expect(texto()).not.toContain('2,270.04')
  })

  it('y se puede volver a quetzales', async () => {
    await dibujar()
    await cambiarMoneda('Ver en USD')
    await cambiarMoneda('Ver en quetzales')

    expect(texto()).toContain('2,270.04')
    expect(texto()).toContain('27,340.90')
  })

  /**
   * La revaluación de fin de mes es lo que hace cuadrar el saldo: mueve
   * quetzales sin mover un dólar. Si se contara, el saldo en dólares nunca
   * coincidiría con el del estado de cuenta.
   */
  it('la revaluación no mueve dólares', async () => {
    await dibujar()
    expect(texto()).toContain('1.04')      // en quetzales sí se ve

    await cambiarMoneda('Ver en USD')
    // En dólares la fila sigue ahí, pero su importe es cero —se pinta como «—».
    expect(texto()).toContain('Revaluación USD')
    expect(texto()).not.toContain('0.14')  // lo que daría si se hubiera dividido
  })

  /**
   * El cierre del círculo, que es para lo que sirve todo esto: el saldo en
   * dólares por el tipo de cambio del cierre da el saldo en quetzales que
   * muestra el Balance General.
   */
  it('el saldo en dólares, revalorizado, da el del Balance', async () => {
    const saldoFx = EN_DOLARES.closingBalanceFx
    const tcCierre = 7.667770
    expect(Math.round(saldoFx * tcCierre * 100) / 100).toBe(2270.04)
    expect(EN_DOLARES.closingBalance).toBe(2270.04)
  })

  describe('una cuenta que solo tiene quetzales', () => {
    it('no ofrece cambiar de moneda', async () => {
      getLibroMayor.mockResolvedValue(SOLO_QUETZALES as any)
      await dibujar()
      expect(boton('Ver en')).toBeUndefined()
    })
  })
})
