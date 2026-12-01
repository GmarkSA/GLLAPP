import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import type { BancoEspecifico, DetalleResult } from '../../api/integraciones'

/**
 * La conciliación bancaria tiene que decir si cuadra.
 *
 * El panel ya traía las dos cifras —el saldo del mayor en el encabezado y el
 * del estado de cuenta en la última fila— y nunca las comparaba. Una
 * conciliación que no dice si cuadra deja de ser una conciliación.
 *
 * El caso real: Q 6,576.46 en el mayor contra Q 6,486.46 en el banco. Los
 * Q 90.00 de diferencia eran el sobrante de un movimiento de Q 366 que se
 * repartió entre dos proveedores y cuyo resto nunca acreditó la cuenta
 * bancaria. Estuvieron a la vista, en la misma pantalla, sin que nada lo
 * señalara — y los encontró el usuario, no el sistema.
 */

const BANCO: BancoEspecifico = {
  bankAccount: {
    id: 'ba-1', name: 'Banco GTQ — Industrial-83', bankName: 'Banco Industrial (BI)',
    accountNumber: '0930005483', currency: 'GTQ',
    currentBalance: 6486.46, saldoSistema: 6486.46,
  },
  transactions: [
    { date: '2026-01-29', description: 'Pago Proveedores', reference: '2',
      type: 'debit', amount: 366, runningBalance: 6486.46 },
  ],
  reconciliation: {
    id: 'rec-1', year: 2026, month: 1, status: 'open',
    saldoBanco: 6486.46, saldoSistema: 6486.46, diferencia: 0, notes: '',
  },
}

const detalleCon = (saldoGl: number): DetalleResult => ({
  cuenta: { id: 'acc-113001', code: '113001', name: 'Banco GTQ — Industrial-83', balanceType: 'Activo' },
  integrationType: 'banco',
  mes: 1, anio: 2026,
  firstDay: '2026-01-01', lastDay: '2026-01-31',
  saldoFinal: saldoGl,
  monthlyHistory: [],
  lineas: [],
  especifico: BANCO,
})

describe('la conciliación bancaria del panel de integraciones', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async (saldoGl: number) => {
    const { DetallePanel } = await import('./IntegracionesContablesPage')
    await act(async () => {
      root.render(<DetallePanel detalle={detalleCon(saldoGl)} mes={1} anio={2026} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  }

  const texto = () => document.body.textContent ?? ''

  /** El caso de LUUM, con sus cifras. */
  describe('cuando el mayor y el banco no coinciden', () => {
    it('lo dice, y dice cuánto', async () => {
      await dibujar(6576.46)
      expect(texto()).toContain('NO cuadran')
      expect(texto()).toContain('90.00')
    })

    it('muestra las dos cifras, para no tener que buscarlas', async () => {
      await dibujar(6576.46)
      expect(texto()).toContain('6,576.46')
      expect(texto()).toContain('6,486.46')
    })

    /** Y orienta hacia dónde mirar, según de qué lado sobra. */
    it('dice qué significa que sobre en el mayor', async () => {
      await dibujar(6576.46)
      expect(texto()).toContain('El mayor tiene de más')
    })

    it('y qué significa que sobre en el banco', async () => {
      await dibujar(6396.46)
      expect(texto()).toContain('El banco tiene de más')
    })
  })

  describe('cuando cuadran', () => {
    it('lo confirma en vez de callarse', async () => {
      await dibujar(6486.46)
      expect(texto()).toContain('cuadran')
      expect(texto()).not.toContain('NO cuadran')
    })

    /** Un centavo de redondeo no es un descuadre. */
    it('tolera el medio centavo', async () => {
      await dibujar(6486.464)
      expect(texto()).not.toContain('NO cuadran')
    })

    it('un centavo entero sí se avisa', async () => {
      await dibujar(6486.47)
      expect(texto()).toContain('NO cuadran')
    })
  })

  it('los movimientos del banco se siguen viendo', async () => {
    await dibujar(6576.46)
    expect(texto()).toContain('Pago Proveedores')
  })
})
