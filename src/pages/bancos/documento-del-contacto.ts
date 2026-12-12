/**
 * EL NÚMERO CON EL QUE EL PROVEEDOR O EL CLIENTE CONOCE SU FACTURA.
 *
 * Al categorizar un movimiento, la lista mostraba solo el correlativo interno
 * —FP-00023, FV-00016—. Pero el papel que uno tiene en la mano trae la serie
 * y el número del DTE, no el correlativo de Lucía, así que ubicar a qué
 * factura aplicar el pago costaba.
 *
 * De dónde sale, en orden:
 *   1. La serie y el número del DTE (FEL), que es lo que trae el documento.
 *   2. En compras, el número que se tecleó del proveedor, cuando no hay DTE.
 *
 * Si no hay ninguno de los dos, no se inventa nada: la columna va vacía.
 */

export interface DocumentoDelContacto {
  /** La serie del DTE, si la hay. */
  serie: string
  /** El número del DTE, o el del proveedor cuando no hay DTE. */
  numero: string
  /** Las dos juntas, para buscar y para una sola línea. */
  texto: string
  /** Hay algo que mostrar. */
  hay: boolean
}

const VACIO: DocumentoDelContacto = { serie: '', numero: '', texto: '', hay: false }

const limpio = (v: unknown): string => {
  const s = String(v ?? '').trim()
  return s && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined' ? s : ''
}

/**
 * Lee la serie y el número de una factura, de compra o de venta.
 *
 * Los dos módulos nombran distinto el número del DTE —compras usa
 * `felNumber` y ventas `felNumero`—, así que se aceptan los dos en lugar de
 * obligar a quien llama a saber cuál le toca.
 */
export function documentoDelContacto(factura: unknown): DocumentoDelContacto {
  const f = (factura ?? {}) as Record<string, unknown>

  const serie     = limpio(f.felSerie)
  const numeroFel = limpio(f.felNumero) || limpio(f.felNumber)
  const delProveedor = limpio(f.vendorInvoiceNumber)

  const numero = numeroFel || delProveedor
  if (!serie && !numero) return VACIO

  return {
    serie,
    numero,
    texto: [serie, numero].filter(Boolean).join('-'),
    hay:   true,
  }
}
