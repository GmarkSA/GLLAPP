import { describe, it, expect } from 'vitest'

/**
 * Categorizar en lote no puede tragarse una diferencia.
 *
 * El caso real: un ACH de **USD 403.20** entró al banco y la factura
 * INV-000123 era por **USD 403.09**. El botón de categorizar en lote aplicó
 * el movimiento contra la factura sin compararlos, y los once centavos se
 * perdieron: el pago quedó por 403.09, el banco por 403.20, y la cuenta en
 * dólares no cuadró —USD 164.95 contra 165.06— hasta que alguien buscó la
 * diferencia a mano, meses después.
 *
 * En los egresos el sistema sí pregunta —«el pago excede el saldo de la
 * factura en Q 90.00, ¿dónde registro la diferencia?»— y por eso aquel caso
 * se pudo resolver. Este camino no preguntaba nada.
 *
 * Ahora el lote se aparta cuando los importes no coinciden: no adivina dónde
 * va la diferencia —puede ser una comisión, un ajuste, un cobro de más— y
 * deja el movimiento para el panel de categorizar, que es donde se decide.
 *
 * Se mira el código porque la ruta es un bucle de llamadas a la API dentro de
 * una pantalla grande; lo que importa es que la comparación exista y que la
 * diferencia se cuente y se diga.
 */

const FUENTE = (Object.values(
  import.meta.glob('./TransaccionesPage.tsx', { query: '?raw', import: 'default', eager: true }),
)[0] ?? '') as string

/** El bloque del botón de categorizar en lote. */
const LOTE = (() => {
  const desde = FUENTE.indexOf('const handleBulkApply')
  const hasta = FUENTE.indexOf('const handleAutoMatch')
  return FUENTE.slice(desde, hasta)
})()

describe('categorizar en lote', () => {
  it('existe el bloque que se está revisando', () => {
    expect(LOTE.length).toBeGreaterThan(200)
  })

  it('compara lo que movió el banco contra el saldo de la factura', () => {
    expect(LOTE).toContain('saldoFactura')
    expect(LOTE).toContain('Math.abs(Number(tx.amount) - saldoFactura)')
  })

  /** Un centavo de tolerancia: la misma que usa el resto de la pantalla. */
  it('tolera el redondeo, no la diferencia', () => {
    expect(LOTE).toContain('> 0.005')
  })

  it('cuando no coinciden, no lo aplica', () => {
    const corte = LOTE.indexOf('saldoFactura')
    const despues = LOTE.slice(corte, corte + 400)
    expect(despues).toContain('conDiferencia++')
    expect(despues).toContain('continue')
  })

  /**
   * Y se dice. Un movimiento apartado en silencio es el mismo problema con
   * otra cara: el usuario creería que quedó categorizado.
   */
  it('avisa cuántos quedaron sin categorizar y por qué', () => {
    expect(FUENTE).toContain('no coincide')
    expect(FUENTE).toContain('dónde va la diferencia')
  })

  it('no toca los que sí coinciden', () => {
    // El camino normal sigue existiendo: crear el pago con el monto del banco.
    expect(LOTE).toContain('createPagoRecibido')
    expect(LOTE).toContain('amount:            Number(tx.amount)')
  })
})
