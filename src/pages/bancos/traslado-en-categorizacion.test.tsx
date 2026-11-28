import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'

/**
 * «Esto es un traslado», dicho dentro del panel de categorizar.
 *
 * El traslado se descubre categorizando: aparece una línea «BBWEB Traslado de
 * fondo» y hay que decidir qué hacer con ella. Una pantalla aparte no sirve —
 * nadie se sale de la cuenta que está conciliando para buscarla, y quien no
 * encuentra la opción termina categorizando la línea contra la cuenta
 * contable del otro banco, que es exactamente lo que contabiliza la operación
 * dos veces.
 *
 * Los montos son los de la operación real de LUUM: salen USD 3,665.00 de la
 * cuenta en dólares y entran Q 27,340.90 en la de quetzales, referencia 9657.
 * La tasa que sale de dividirlos es 7.46 exacta —lo que el banco cobró—,
 * mientras Banguat marcaba 7.667770 ese día. Con Banguat la póliza diría
 * Q 28,102.38: Q 761.48 que nunca entraron.
 */

const TRASLADO = {
  referencia: '9657',
  tipoDeCambio: 7.460000,
  montoEnQuetzales: 27340.90,
  diasDeDiferencia: 0,
  salida: {
    id: 'tx-usd', bankAccountId: 'ba-usd', transactionDate: '2026-01-29',
    amount: 3665.00, currency: 'USD', type: 'debit' as const,
    reference: '9657', description: 'BBWEB Traslado de fondo',
  },
  entrada: {
    id: 'tx-gtq', bankAccountId: 'ba-gtq', transactionDate: '2026-01-29',
    amount: 27340.90, currency: 'GTQ', type: 'credit' as const,
    reference: '9657', description: 'BBWEB Traslado de fondo',
  },
  cuentaOrigen:  { id: 'ba-usd', nombre: 'Luum, S.A. USD', moneda: 'USD' },
  cuentaDestino: { id: 'ba-gtq', nombre: 'Luum, S.A. GTQ', moneda: 'GTQ' },
}

const getTrasladosDetectados = vi.fn(async () => ({ traslados: [TRASLADO], dudosos: [] }))
const confirmarTraslado = vi.fn(async (_dto: { salidaId: string; entradaId: string }) => ({ id: 't-1' }))

vi.mock('../../api/bancos', async (original) => ({
  ...(await original<any>()),
  getTrasladosDetectados: () => getTrasladosDetectados(),
  confirmarTraslado: (dto: any) => confirmarTraslado(dto),
}))

describe('el traslado, reconocido dentro de la categorización', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getTrasladosDetectados.mockClear()
    confirmarTraslado.mockClear()
    getTrasladosDetectados.mockResolvedValue({ traslados: [TRASLADO], dudosos: [] } as any)
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const onRegistrado = vi.fn()

  const dibujar = async (transaction: any) => {
    const { default: Bloque } = await import('./TrasladoEnCategorizacion')
    await act(async () => {
      root.render(<Bloque transaction={transaction} onRegistrado={onRegistrado} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })
  }

  const texto = () => document.body.textContent ?? ''

  const boton = (etiqueta: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => (b.textContent ?? '').includes(etiqueta))

  describe('mirando la línea en dólares', () => {
    it('avisa que es un traslado y hacia dónde va', async () => {
      await dibujar({ id: 'tx-usd' })
      expect(texto()).toContain('Esto es un traslado')
      expect(texto()).toContain('hacia')
      expect(texto()).toContain('Luum, S.A. GTQ')
      expect(texto()).toContain('9657')
    })

    it('muestra la contraparte que está en la otra cuenta', async () => {
      await dibujar({ id: 'tx-usd' })
      expect(texto()).toContain('Q 27,340.90')
    })

    /** La tasa real de la operación: 27,340.90 ÷ 3,665.00 = 7.46 exacta. */
    it('muestra el tipo de cambio de la operación, no el de Banguat', async () => {
      await dibujar({ id: 'tx-usd' })
      expect(texto()).toContain('7.460000')
      expect(texto()).toContain('no de Banguat')
    })

    it('dice que no hay que elegir cuenta contable', async () => {
      await dibujar({ id: 'tx-usd' })
      expect(texto()).toContain('No hace falta elegir cuenta contable')
    })
  })

  describe('mirando la línea en quetzales', () => {
    it('lo dice al revés: viene desde la cuenta en dólares', async () => {
      await dibujar({ id: 'tx-gtq' })
      expect(texto()).toContain('desde')
      expect(texto()).toContain('Luum, S.A. USD')
      expect(texto()).toContain('USD 3,665.00')
    })
  })

  it('registra el traslado con las dos líneas, desde cualquiera de los dos lados', async () => {
    await dibujar({ id: 'tx-gtq' })

    const registrar = boton('Registrar como traslado')
    expect(registrar, 'no está el botón de registrar').toBeTruthy()
    await act(async () => { registrar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })

    const aceptar = [...document.body.querySelectorAll<HTMLButtonElement>('.ant-modal button')]
      .find(b => (b.textContent ?? '').includes('Registrar traslado'))
    expect(aceptar, 'el modal no ofrece registrar').toBeTruthy()
    await act(async () => { aceptar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 180)) })

    expect(confirmarTraslado).toHaveBeenCalledWith({
      salidaId: 'tx-usd', entradaId: 'tx-gtq',
    })
    expect(onRegistrado).toHaveBeenCalled()
  })

  /**
   * Y lo que no es traslado no se entera de nada: el panel de categorizar
   * sigue exactamente como estaba.
   */
  describe('cuando el movimiento no es un traslado', () => {
    it('no dibuja nada', async () => {
      await dibujar({ id: 'tx-pago-proveedor' })
      expect(document.body.querySelector('[data-traslado-detectado]')).toBeNull()
    })

    it('y si la consulta falla, tampoco estorba', async () => {
      getTrasladosDetectados.mockRejectedValueOnce(new Error('500'))
      await dibujar({ id: 'tx-usd' })
      expect(document.body.querySelector('[data-traslado-detectado]')).toBeNull()
    })

    it('sin movimiento no consulta nada', async () => {
      await dibujar(null)
      expect(document.body.querySelector('[data-traslado-detectado]')).toBeNull()
    })
  })
})
