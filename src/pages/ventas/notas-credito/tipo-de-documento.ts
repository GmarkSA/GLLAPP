/**
 * NCRE o NABN: cuál propone el sistema y cuál puede elegir el usuario.
 *
 * SAT Guatemala da 60 días desde la factura para emitir una Nota de Crédito.
 * Pasado el plazo, el documento es una Nota de Abono.
 *
 * El formulario ya aplicaba esa regla, pero la aplicaba como única opción: no
 * había forma de pedir una NOTA DE ABONO dentro del plazo, aunque SAT la
 * admite y el libro la espera con su tipo NABN.
 *
 * Esta regla separa las dos preguntas:
 *  · qué se PROPONE  → lo que dice el plazo
 *  · qué se PUEDE    → NABN siempre; NCRE solo dentro del plazo
 */

/** SAT Guatemala: máximo 60 días para emitir una Nota de Crédito. */
export const LIMITE_DIAS_NCRE = 60

export type TipoDeNota = 'NCRE' | 'NABN'

/** El tipo que el sistema propone al elegir la factura. */
export function tipoPropuesto(diasTranscurridos: number | null | undefined): TipoDeNota {
  const dias = Number(diasTranscurridos ?? 0)
  return Number.isFinite(dias) && dias > LIMITE_DIAS_NCRE ? 'NABN' : 'NCRE'
}

/**
 * ¿Se puede emitir una Nota de Crédito sobre esta factura?
 *
 * Fuera del plazo no: SAT la rechaza al certificar. Se deshabilita la opción
 * en vez de dejar que el rechazo aparezca después, con la nota ya grabada.
 */
export function puedeEmitirNCRE(diasTranscurridos: number | null | undefined): boolean {
  const dias = Number(diasTranscurridos ?? 0)
  return !Number.isFinite(dias) || dias <= LIMITE_DIAS_NCRE
}

/**
 * El tipo final: el que el usuario eligió, si eligió; si no, el propuesto.
 *
 * Y nunca una NCRE fuera de plazo, aunque venga elegida a mano: los días
 * pudieron cambiar al escoger otra factura.
 */
export function tipoFinal(
  diasTranscurridos: number | null | undefined,
  elegido: TipoDeNota | null | undefined,
): TipoDeNota {
  if (elegido === 'NABN') return 'NABN'
  if (elegido === 'NCRE' && puedeEmitirNCRE(diasTranscurridos)) return 'NCRE'
  return tipoPropuesto(diasTranscurridos)
}
