import { describe, it, expect } from 'vitest'

/**
 * Un cobro a varias facturas, desde la pantalla de pagos y desde bancos.
 *
 * Tres problemas que se corrigieron aquí:
 *  - Cada factura se cobraba con su propia llamada. Si la segunda fallaba,
 *    la primera quedaba cobrada; y en bancos cada una se medía contra el
 *    depósito completo, así que la suma podía pasar de lo que entró.
 *  - La retención de ISR, que es una sola, se mandaba completa con cada
 *    factura.
 *  - Un cobro en dólares sin tasa cargada se mandaba con la del día anterior.
 *
 * Se mira el código porque son pantallas grandes con muchas llamadas; la
 * lógica de fondo tiene sus pruebas en `repartirEnProporcion`,
 * `useTasaDelDia` y, en el servidor, `un-deposito-varias-facturas`.
 */
const fuente = (glob: Record<string, unknown>) => (Object.values(glob)[0] ?? '') as string
const COBRO = fuente(import.meta.glob('./PagoRecibidoFormPage.tsx', { query: '?raw', import: 'default', eager: true }))
const BANCOS = fuente(import.meta.glob('../../bancos/CategorizarDrawer.tsx', { query: '?raw', import: 'default', eager: true }))
const PAGO = fuente(import.meta.glob('../../compras/pagos-realizados/PagoRealizadoFormPage.tsx', { query: '?raw', import: 'default', eager: true }))

describe('cobro a varias facturas desde la pantalla de pagos', () => {
  it('va en una sola operación', () => {
    expect(COBRO).toContain('createPagosRecibidosLote(')
    expect(COBRO).not.toMatch(/for \(const inv of invoicesToPay\)[\s\S]{0,200}createPagoRecibido\(/)
  })

  it('reparte el ISR entre las facturas en vez de mandarlo completo', () => {
    expect(COBRO).toContain('repartirEnProporcion(isrEnabled ? isrAmount : 0, pesos)')
    expect(COBRO).toContain('isrRetentionAmount: retenciones[i]')
    expect(COBRO).not.toContain('isrRetentionAmount: isrAmount')
  })

  it('el anticipo por el excedente no lleva la retención', () => {
    const base = COBRO.slice(COBRO.indexOf('const baseDto = {'), COBRO.indexOf('const pesos'))
    expect(base).not.toContain('isrRetentionAmount')
  })

  it('no guarda un cobro en divisa sin tasa del día', () => {
    expect(COBRO).toContain('useTasaDelDia(')
    expect(COBRO.match(/if \(faltaLaTasa\(\)\) return/g)?.length).toBe(2)
  })
})

describe('pago a proveedor', () => {
  it('usa la misma tasa del día que se borra al cambiar la fecha', () => {
    expect(PAGO).toContain('useTasaDelDia(')
    expect(PAGO).not.toContain('tasaDelPago > 1')
  })

  /** Si Banguat no tiene la tasa del día, se escribe a mano en vez de quedar bloqueado. */
  it('deja escribir la tasa a mano', () => {
    expect(PAGO).toContain('aria-label="Tipo de cambio del pago"')
    expect(PAGO).toContain('onChange={(v: number | null) => setTasaDelPago(Number(v) || 0)}')
  })
})

describe('cobro a varias facturas desde bancos', () => {
  it('varias facturas, de uno o varios clientes, van en una sola operación con el movimiento', () => {
    const bloque = BANCOS.slice(BANCOS.indexOf('const applyAllInvoices'), BANCOS.indexOf('// Fallback: construir póliza'))
    expect(bloque).toContain('createPagosRecibidosLote(')
    expect(bloque).toContain('bankTransactionId: transaction.id')
    expect(bloque).toContain('const unaSolaOperacion = selectedInvoices.length > 1')
  })
})
