/**
 * Las facturas a las que se puede aplicar un anticipo: las de su misma moneda.
 *
 * El anticipo y la factura se descargan por el mismo monto, así que USD 1,000
 * de anticipo no pueden cubrir Q1,000 de factura. El servidor lo rechaza; aquí
 * la lista ya no las ofrece, y se cuenta cuántas quedaron fuera para decirlo.
 */
type ConMoneda = { currency?: string | null }

const moneda = (d: ConMoneda) => String(d.currency || 'GTQ').toUpperCase()

export function facturasDeSuMoneda<T extends ConMoneda>(
  anticipo: ConMoneda,
  facturas: T[],
): { aplicables: T[]; enOtraMoneda: number } {
  const suya = moneda(anticipo)
  const aplicables = facturas.filter(f => moneda(f) === suya)
  return { aplicables, enOtraMoneda: facturas.length - aplicables.length }
}
