/**
 * REPARTIR UN MOVIMIENTO DEL BANCO ENTRE VARIAS CUENTAS DE MAYOR.
 *
 * Al categorizar, el movimiento entero iba a UNA cuenta. Un egreso que en
 * realidad son tres gastos distintos había que registrarlo en uno solo, o
 * partir el movimiento a mano.
 *
 * LA REGLA QUE MANDA: el reparto no puede pasarse del movimiento. Ni un
 * centavo. Y para que la póliza cierre, tampoco puede quedarse corto: el
 * banco se mueve por su importe completo y las cuentas tienen que sumar
 * exactamente eso.
 *
 * NO ES EL CASO DEL PAGO A DOS FACTURAS. Aquel repartía un movimiento en DOS
 * PÓLIZAS y la columna de enlace guardaba una sola, así que la otra mitad se
 * perdía de vista. Aquí hay UNA póliza con varias líneas:
 *
 *      Dr  Gastos de oficina      800.00
 *      Dr  Combustible            500.00
 *      Dr  Retenciones ISR      1,080.77
 *      Cr  Banco                2,380.77
 *
 * Un solo asiento, un solo enlace. El problema no puede reproducirse.
 */

export interface ParteDelReparto {
  /** La cuenta de mayor. Vacío mientras el usuario no la elige. */
  accountId?: string | null
  /** El importe EN LA MONEDA DEL MOVIMIENTO, que es la que el usuario ve. */
  monto?: number | string | null
}

export interface EstadoDelReparto {
  /** Lo repartido hasta ahora, en la moneda del movimiento. */
  asignado: number
  /** Lo que falta por asignar. Negativo si se pasó. */
  pendiente: number
  /** Se pasó del movimiento: no se puede guardar. */
  sePaso: boolean
  /** Está completo y se puede guardar. */
  completo: boolean
  /** Por qué no se puede guardar todavía, para decírselo al usuario. */
  motivo: string | null
}

const c2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

/** El importe del movimiento, siempre positivo: el signo lo da ingreso/egreso. */
export const importeDelMovimiento = (monto: unknown) => Math.abs(c2(num(monto)))

/**
 * Cómo va el reparto: cuánto lleva, cuánto falta y si ya se puede guardar.
 *
 * Se calcula en cada tecla para que el usuario vea el pendiente moverse, en
 * vez de enterarse al final de que no cuadra.
 */
export function estadoDelReparto(
  partes: ParteDelReparto[] | null | undefined,
  montoDelMovimiento: unknown,
): EstadoDelReparto {
  const total    = importeDelMovimiento(montoDelMovimiento)
  const filas    = partes ?? []
  const asignado = c2(filas.reduce((s, p) => s + num(p.monto), 0))
  const pendiente = c2(total - asignado)

  const conMonto    = filas.filter(p => num(p.monto) > 0)
  const sinCuenta   = conMonto.some(p => !p.accountId)
  const negativa    = filas.some(p => num(p.monto) < 0)
  const repetida    = (() => {
    const vistas = new Set<string>()
    for (const p of conMonto) {
      const k = String(p.accountId ?? '')
      if (!k) continue
      if (vistas.has(k)) return true
      vistas.add(k)
    }
    return false
  })()

  const sePaso = pendiente < -0.004

  const motivo =
      negativa  ? 'Hay un importe negativo. El signo lo da el movimiento, no la línea.'
    : sePaso    ? `El reparto se pasa por ${Math.abs(pendiente).toFixed(2)} del movimiento.`
    : sinCuenta ? 'Falta elegir la cuenta de alguna línea.'
    : repetida  ? 'Hay dos líneas con la misma cuenta. Júntelas en una.'
    : conMonto.length === 0 ? 'Falta repartir el movimiento.'
    : pendiente > 0.004 ? `Falta asignar ${pendiente.toFixed(2)}.`
    : null

  return { asignado, pendiente, sePaso, completo: motivo === null, motivo }
}

export interface LineaRepartida {
  accountId: string
  /** El importe en la moneda del movimiento, tal como lo escribió el usuario. */
  monto: number
  /** Y en quetzales, que es como se publica la póliza. */
  montoGTQ: number
}

/**
 * Las partes llevadas a quetzales, cuadrando al centavo.
 *
 * Convertir cada parte por separado y sumarlas puede dar un centavo más o
 * menos que el movimiento entero —es el mismo redondeo que ya conocemos de
 * las pólizas en divisa—. La ÚLTIMA parte absorbe esa diferencia, para que
 * las cuentas sumen exactamente lo que el banco se movió y la póliza no
 * nazca descuadrada por un centavo.
 */
export function repartoEnQuetzales(
  partes: ParteDelReparto[] | null | undefined,
  montoDelMovimiento: unknown,
  tipoDeCambio: unknown,
): LineaRepartida[] {
  const tc = num(tipoDeCambio) > 0 ? num(tipoDeCambio) : 1
  const totalGTQ = c2(importeDelMovimiento(montoDelMovimiento) * tc)

  const filas = (partes ?? [])
    .filter(p => p.accountId && num(p.monto) > 0)
    .map(p => ({
      accountId: String(p.accountId),
      monto:     c2(num(p.monto)),
      montoGTQ:  c2(num(p.monto) * tc),
    }))

  if (!filas.length) return []

  const sumaGTQ = c2(filas.reduce((s, f) => s + f.montoGTQ, 0))
  const sobra   = c2(sumaGTQ - totalGTQ)
  if (sobra !== 0) {
    const ultima = filas[filas.length - 1]
    ultima.montoGTQ = c2(ultima.montoGTQ - sobra)
  }

  return filas
}
