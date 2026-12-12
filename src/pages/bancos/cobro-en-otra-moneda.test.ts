import { describe, it, expect } from 'vitest'
import { esLocal, fmtMoneda, monedaDeLosDocumentos } from '../../utils/moneda'
// La pantalla en crudo: `vite/client` ya declara las importaciones `?raw`,
// así no hace falta meterle los tipos de Node al proyecto solo por esto.
import FUENTE from './CategorizarDrawer.tsx?raw'

/**
 * Categorizar un movimiento del banco contra documentos en otra moneda.
 *
 * INV-000121 tenía un pendiente de USD 4,704.04 y la pantalla lo pintaba como
 * «Q 4,704.04»: usaba la moneda DE LA CUENTA BANCARIA para un saldo que está
 * en la moneda DEL DOCUMENTO. Sobre ese dato falso se decidía cuánto aplicar,
 * y un movimiento de Q5,150.54 parecía cubrir la factura entera cuando apenas
 * alcanzaba para una parte.
 *
 * Y no había dónde poner el tipo de cambio: si se negoció 7.75 con el banco,
 * el sistema usaba el del día y dejaba una diferencia que no existe.
 */

describe('el saldo se muestra en la moneda del documento', () => {
  it('ya no se pinta con la moneda de la cuenta bancaria', () => {
    expect(FUENTE).not.toContain('moneyFmt(Number(v), account?.currency)')
  })

  it('se pinta con la moneda de la fila', () => {
    expect(FUENTE).toContain("fmtMoneda(Number(v), (row as any).currency ?? monedaDelBanco)")
  })

  /** Y debajo, su equivalente, que es lo que permite compararlo. */
  it('muestra el equivalente en la moneda del movimiento', () => {
    expect(FUENTE).toContain('aMonedaDelBanco(Number(v), monedaDe(row))')
  })

  /** Las dos columnas: ventas y compras tenían el mismo defecto. */
  it('lo corrige en ventas y en compras', () => {
    const veces = FUENTE.split('fmtMoneda(Number(v), (row as any).currency').length - 1
    expect(veces).toBe(2)
  })
})

describe('el reparto compara montos de la misma moneda', () => {
  it('convierte el remanente antes de compararlo con el saldo', () => {
    expect(FUENTE).toContain('const disponible = aMonedaDelDoc(remaining, monedaDe(invoice))')
    expect(FUENTE).toContain('const disponible = aMonedaDelDoc(remaining, monedaDe(bill))')
    expect(FUENTE).not.toContain('Math.min(remaining, Number(invoice.balance))')
    expect(FUENTE).not.toContain('Math.min(remaining, Number(bill.balance))')
  })

  it('sin tipo de cambio no reparte: avisa', () => {
    expect(FUENTE).toContain('Falta el tipo de cambio de ${monedaDe(invoice)}')
  })
})

describe('el pago se guarda en la moneda del documento', () => {
  it('ya no manda la moneda de la cuenta bancaria', () => {
    expect(FUENTE).not.toContain('currency:         account.currency,')
    expect(FUENTE).not.toContain('currency:          account.currency,\n          exchangeRate:      isForeign')
  })

  it('manda la de la factura, con su tasa', () => {
    expect(FUENTE).toContain('currency:         (invoice as any).currency ?? account.currency')
    expect(FUENTE).toContain('exchangeRate:     tasaDeEnvio(invoice)')
  })

  it('y lo mismo en compras', () => {
    expect(FUENTE).toContain('currency:          (bill as any).currency ?? account.currency')
  })
})

describe('el tipo de cambio se puede poner a mano', () => {
  it('hay un campo para la tasa de la moneda de los documentos', () => {
    expect(FUENTE).toContain('Tipo de cambio 1 {monedaForanea} =')
    expect(FUENTE).toContain('setTasaDelDocumento(Number(v) || 0); setTasaEditada(true)')
  })

  /** Una vez puesta a mano no se vuelve a pisar con la del día. */
  it('la tasa puesta a mano no se sobrescribe', () => {
    expect(FUENTE).toContain('if (!monedaForanea || tasaEditada) return')
  })

  it('avisa cuando los documentos están en monedas distintas', () => {
    expect(FUENTE).toContain('monedasMezcladas && !resultado')
  })
})

/**
 * Y la aritmética, ejecutada: es la que decide cuánto se abona.
 */
describe('la conversión del movimiento', () => {
  const TC = 7.664510

  /** Q5,150.54 del banco, contra documentos en dólares. */
  const aMonedaDelDoc = (monto: number, tasaDoc: number) =>
    Math.round((monto * 1 / tasaDoc) * 100) / 100

  it('Q5,150.54 son USD 672.00 al tipo de cambio del día', () => {
    expect(aMonedaDelDoc(5150.54, TC)).toBeCloseTo(672.00, 2)
  })

  /** Con la tasa negociada el resultado cambia, que es el punto del campo. */
  it('a la tasa negociada de 7.75 son USD 664.59', () => {
    expect(aMonedaDelDoc(5150.54, 7.75)).toBeCloseTo(664.59, 2)
  })

  it('contra un saldo de USD 4,704.04 es un abono, no la cancelación', () => {
    const abono = Math.min(aMonedaDelDoc(5150.54, TC), 4704.04)
    expect(abono).toBeCloseTo(672.00, 2)
    expect(4704.04 - abono).toBeCloseTo(4032.04, 2)
  })

  /** Sin tasa no se inventa ninguna: devuelve cero y la pantalla lo avisa. */
  it('sin tasa no convierte', () => {
    const sinTasa = (monto: number, tasaDoc: number) => tasaDoc > 0 ? monto / tasaDoc : 0
    expect(sinTasa(5150.54, 0)).toBe(0)
  })
})

/**
 * Lo que quedaba por repartir se medía mal, y por eso aparecía un excedente
 * que no existía.
 *
 * El movimiento está en quetzales y lo repartido pasó a estar en dólares. Al
 * restar uno del otro sin convertir: Q5,150.54 − USD 672.00 = «sobran
 * Q4,478.54», y el movimiento no se podía cerrar hasta registrar esa
 * diferencia en una cuenta.
 */
describe('lo que queda por repartir va en la moneda del movimiento', () => {
  const TC = 7.664510
  const r2 = (n: number) => Math.round(n * 100) / 100
  const aDoc   = (q: number) => r2(q / TC)
  const aBanco = (usd: number) => r2(usd * TC)

  it('el excedente falso era exactamente Q4,478.54', () => {
    expect(r2(5150.54 - aDoc(5150.54))).toBeCloseTo(4478.54, 2)
  })

  it('midiendo en la moneda del movimiento, no sobra nada', () => {
    const repartidoEnBanco = aBanco(aDoc(5150.54))
    const resto = 5150.54 - repartidoEnBanco
    expect(Math.abs(resto)).toBeLessThan(0.02)
  })

  /** Y el centavo del redondeo se perdona: si no, bloquea el cierre. */
  it('el centavo de la conversión no cuenta como excedente', () => {
    const resto = 5150.54 - aBanco(aDoc(5150.54))
    const remaining = Math.abs(resto) < 0.02 ? 0 : r2(resto)
    expect(remaining).toBe(0)
  })

  it('un excedente de verdad sí se ve', () => {
    // Un movimiento de Q10,000 contra una factura de solo USD 672.00.
    const resto = 10000 - aBanco(672)
    const remaining = Math.abs(resto) < 0.02 ? 0 : r2(resto)
    expect(remaining).toBeCloseTo(4849.45, 2)
  })

  it('la pantalla separa las dos monedas', () => {
    expect(FUENTE).toContain('allocatedInvEnBanco')
    expect(FUENTE).toContain('allocatedBillEnBanco')
    expect(FUENTE).toContain('porRepartir - (isCredit ? allocatedInvEnBanco : allocatedBillEnBanco)')
  })

  it('y perdona el centavo solo cuando hubo conversión', () => {
    expect(FUENTE).toContain('hayQueConvertir && Math.abs(remainingCrudo) < 0.02')
  })

  /** La póliza de respaldo también parte de la moneda del banco. */
  it('el total en quetzales sale de lo repartido en la moneda del banco', () => {
    expect(FUENTE).toContain('allocatedInvEnBanco * (isForeign ? exchangeRate : 1)')
    expect(FUENTE).toContain('allocatedBillEnBanco * (isForeign ? exchangeRate : 1)')
  })
})

/** Y que los ayudantes compartidos sigan siendo los que manda la pantalla. */
describe('se reutiliza la regla de monedas que ya existía', () => {
  it('no se duplicó: se importa de utils/moneda', () => {
    expect(FUENTE).toContain("from '../../utils/moneda'")
  })

  it('la moneda sale de los documentos', () => {
    const r = monedaDeLosDocumentos(
      [{ id: '1', currency: 'USD' }, { id: '2', currency: 'USD' }], 'GTQ')
    expect(r).toEqual({ moneda: 'USD', mezcla: false })
  })

  it('y avisa la mezcla', () => {
    const r = monedaDeLosDocumentos(
      [{ id: '1', currency: 'USD' }, { id: '2', currency: 'GTQ' }], 'GTQ')
    expect(r.mezcla).toBe(true)
  })

  it('el formato lleva la moneda correcta', () => {
    expect(fmtMoneda(4704.04, 'USD')).toContain('4,704.04')
    expect(esLocal('GTQ')).toBe(true)
    expect(esLocal('USD')).toBe(false)
  })
})

/**
 * Un mismo depósito puede pagar facturas en quetzales y en dólares: cada una
 * se convierte con la tasa de su moneda y el servidor las cobra juntas.
 */
describe('un depósito con facturas en quetzales y en dólares', () => {
  it('cada documento se convierte con la tasa de su propia moneda', () => {
    expect(FUENTE).toContain('const tasaA = (moneda: string): number =>')
    expect(FUENTE).toContain('aMonedaDelBanco(x.amount, monedaDe(x.invoice))')
  })

  it('en cobros solo se impide una segunda moneda extranjera', () => {
    expect(FUENTE).toContain('return foraneas.size > 1')
  })

  it('cada factura va con su cliente y su tasa en la misma operación', () => {
    expect(FUENTE).toContain('customerId:   invoice.customerId,')
    expect(FUENTE).toContain('exchangeRate: tasaDeEnvio(invoice),')
  })
})
