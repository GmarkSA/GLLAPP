import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

/**
 * La pantalla que confirma los traslados entre cuentas.
 *
 * Los montos son los de la operación real de LUUM: salen USD 3,665.00 y
 * entran Q 27,340.90, lo que da una tasa de 7.46 exacta.
 *
 * El caso: tres traslados entre la cuenta en dólares y la de quetzales
 * —referencias 9657, 4328 y 4371—. Cada uno llega dos veces, una por estado de
 * cuenta, y conciliarlos por separado los contabilizaba dos veces.
 *
 * Lo que se vigila aquí:
 *  · que el tipo de cambio de la operación esté A LA VISTA, porque es lo que
 *    el usuario aprueba;
 *  · que al confirmar se manden las DOS líneas ya importadas;
 *  · que lo dudoso se muestre aparte con su motivo, y sin botón de confirmar.
 */

const TRASLADOS = [
  {
    referencia: '9657',
    tipoDeCambio: 7.460000,
    montoEnQuetzales: 27340.90,
    diasDeDiferencia: 0,
    salida: {
      id: 'tx-usd-9657', bankAccountId: 'ba-usd', transactionDate: '2026-01-29',
      amount: 3665.00, currency: 'USD', type: 'debit' as const,
      reference: '9657', description: 'BBWEB Traslado de fondo',
    },
    entrada: {
      id: 'tx-gtq-9657', bankAccountId: 'ba-gtq', transactionDate: '2026-01-29',
      amount: 27340.90, currency: 'GTQ', type: 'credit' as const,
      reference: '9657', description: 'BBWEB Traslado de fondo',
    },
    cuentaOrigen:  { id: 'ba-usd', nombre: 'Banco Industrial USD', moneda: 'USD' },
    cuentaDestino: { id: 'ba-gtq', nombre: 'Banco Industrial GTQ', moneda: 'GTQ' },
  },
  {
    referencia: '4371',
    tipoDeCambio: 7.723737,
    montoEnQuetzales: 7646.50,
    diasDeDiferencia: 1,
    salida: {
      id: 'tx-usd-4371', bankAccountId: 'ba-usd', transactionDate: '2026-01-15',
      amount: 990.00, currency: 'USD', type: 'debit' as const,
      reference: '4371', description: 'BANCA ELECTRONICA',
    },
    entrada: {
      id: 'tx-gtq-4371', bankAccountId: 'ba-gtq', transactionDate: '2026-01-16',
      amount: 7646.50, currency: 'GTQ', type: 'credit' as const,
      reference: '4371', description: 'BANCA ELECTRONICA',
    },
    cuentaOrigen:  { id: 'ba-usd', nombre: 'Banco Industrial USD', moneda: 'USD' },
    cuentaDestino: { id: 'ba-gtq', nombre: 'Banco Industrial GTQ', moneda: 'GTQ' },
  },
]

/** El «Ref. 1» que se repite cinco veces: no se empareja solo. */
const DUDOSOS = [
  {
    referencia: '2222',
    motivo: '3 movimientos comparten esta referencia: no se puede saber cuáles dos son el traslado.',
    movimientos: [
      { id: 'd1', bankAccountId: 'ba-gtq', cuenta: 'Banco Industrial GTQ', transactionDate: '2026-01-29', amount: 5486.22, currency: 'GTQ', type: 'debit' as const, reference: '2222', description: 'PAGO ELECTRONICO BCA.TOTAL' },
      { id: 'd2', bankAccountId: 'ba-usd', cuenta: 'Banco Industrial USD', transactionDate: '2026-01-29', amount: 710.00, currency: 'USD', type: 'credit' as const, reference: '2222', description: 'PAGO ELECTRONICO BCA.TOTAL' },
      { id: 'd3', bankAccountId: 'ba-gtq', cuenta: 'Banco Industrial GTQ', transactionDate: '2026-01-29', amount: 4358.00, currency: 'GTQ', type: 'debit' as const, reference: '2222', description: 'Pago Proveedores' },
    ],
  },
]

const getTrasladosDetectados = vi.fn(async () => ({ traslados: TRASLADOS, dudosos: DUDOSOS }))
const confirmarTraslado      = vi.fn(async (_dto: { salidaId: string; entradaId: string }) => ({ id: 'transfer-1' }))

vi.mock('../../api/bancos', async (original) => ({
  ...(await original<any>()),
  getTrasladosDetectados: () => getTrasladosDetectados(),
  confirmarTraslado: (dto: any) => confirmarTraslado(dto),
}))

vi.mock('../../auth/can', () => ({ useCan: () => () => true }))

describe('la pantalla de traslados entre cuentas', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getTrasladosDetectados.mockClear()
    confirmarTraslado.mockClear()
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
    const { default: Pagina } = await import('./TrasladosDetectadosPage')
    await act(async () => { root.render(<MemoryRouter><Pagina /></MemoryRouter>) })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })
  }

  const texto = () => document.body.textContent ?? ''

  const boton = (etiqueta: string) =>
    [...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => (b.textContent ?? '').includes(etiqueta))

  it('muestra cada traslado con sus dos lados', async () => {
    await dibujar()
    expect(texto()).toContain('9657')
    expect(texto()).toContain('4371')
    expect(texto()).toContain('Banco Industrial USD')
    expect(texto()).toContain('Banco Industrial GTQ')
    // El monto de cada lado, en su moneda.
    expect(texto()).toContain('USD 3,665.00')
    expect(texto()).toContain('Q 27,340.90')
  })

  /**
   * La tasa es lo que el usuario aprueba: tiene que verse, y con sus seis
   * decimales, que es como se cuadra contra el estado de cuenta.
   */
  it('pone a la vista el tipo de cambio de la operación', async () => {
    await dibujar()
    expect(texto()).toContain('7.460000')
    expect(texto()).toContain('de la operación')
  })

  it('dice que no se registra diferencial, que es la decisión de fondo', async () => {
    await dibujar()
    expect(texto()).toContain('diferencial')
    expect(texto()).toContain('una sola póliza')
  })

  it('el traslado que se acreditó al día siguiente lo avisa', async () => {
    await dibujar()
    expect(texto()).toContain('+1d')
  })

  /** Al confirmar van las DOS líneas ya importadas: ahí muere el duplicado. */
  it('confirma mandando los dos movimientos', async () => {
    await dibujar()

    const confirmar = boton('Confirmar')
    expect(confirmar, 'no está el botón de confirmar').toBeTruthy()
    await act(async () => { confirmar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })

    // El modal explica qué se va a asentar antes de hacerlo.
    expect(texto()).toContain('Debe')
    expect(texto()).toContain('Haber')

    const aceptar = [...document.body.querySelectorAll<HTMLButtonElement>('.ant-modal button')]
      .find(b => (b.textContent ?? '').includes('Confirmar traslado'))
    expect(aceptar, 'el modal no ofrece confirmar').toBeTruthy()
    await act(async () => { aceptar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 180)) })

    expect(confirmarTraslado).toHaveBeenCalledWith({
      salidaId:  'tx-usd-9657',
      entradaId: 'tx-gtq-9657',
    })
    // Y se vuelve a leer la lista: lo confirmado ya no debe aparecer.
    expect(getTrasladosDetectados.mock.calls.length).toBeGreaterThan(1)
  })

  describe('lo que no se puede emparejar solo', () => {
    it('se muestra aparte, con el motivo escrito', async () => {
      await dibujar()
      expect(texto()).toContain('no se pueden emparejar solos')
      expect(texto()).toContain('3 movimientos comparten esta referencia')
      expect(texto()).toContain('PAGO ELECTRONICO BCA.TOTAL')
    })

    it('y sin botón para confirmarlo', async () => {
      await dibujar()
      // Dos traslados reconocidos ⇒ exactamente dos botones de confirmar.
      const confirmables = [...document.body.querySelectorAll<HTMLButtonElement>('button')]
        .filter(b => (b.textContent ?? '').trim() === 'Confirmar')
      expect(confirmables).toHaveLength(2)
    })
  })

  it('sin traslados explica por qué, en vez de dejar la tabla muda', async () => {
    getTrasladosDetectados.mockResolvedValueOnce({ traslados: [], dudosos: [] } as any)
    await dibujar()
    expect(texto()).toContain('No se reconoció ningún traslado')
    expect(texto()).toContain('sin conciliar')
  })

  it('si el servidor falla lo dice, y no deja la pantalla a medias', async () => {
    getTrasladosDetectados.mockRejectedValueOnce(new Error('500'))
    await dibujar()
    expect(texto()).toContain('No se reconoció ningún traslado')
  })
})
