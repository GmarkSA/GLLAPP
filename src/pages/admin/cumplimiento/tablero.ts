import type { ConteoDocumentos, Semaforo } from '../../../api/tableroClientes'
import type { Tono } from '../../../styles/theme'

/** Textos y colores del tablero de clientes. */

export const TONO_SEMAFORO: Record<Semaforo, Tono> = { verde: 'bien', amarillo: 'atencion', rojo: 'alerta' }
export const TEXTO_SEMAFORO: Record<Semaforo, string> = { verde: 'Al día', amarillo: 'Atención', rojo: 'Atrasado' }
export const ORDEN_SEMAFORO: Record<Semaforo, number> = { rojo: 0, amarillo: 1, verde: 2 }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «noviembre 2026», sin depender del idioma cargado en dayjs. */
export const mesCorto = (mes: string | null) => {
  const m = mes ? /^(\d{4})-(\d{2})/.exec(mes) : null
  return m ? `${MESES[Number(m[2]) - 1]} ${m[1]}` : null
}

/** «2026-01» → «2025-12». */
export function mesAnteriorA(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

export const hayPendienteEn = (d: ConteoDocumentos) => d.dtePendientes + d.dteConError + d.facturasSinPartida > 0

/** Lo pendiente de ventas o compras en una línea. */
export function textoDocumentos(d: ConteoDocumentos): string {
  const partes: string[] = []
  if (d.dtePendientes) partes.push(`${d.dtePendientes} DTE sin contabilizar`)
  if (d.dteConError) partes.push(`${d.dteConError} con error`)
  if (d.facturasSinPartida) partes.push(`${d.facturasSinPartida} sin partida`)
  return partes.length ? partes.join(' · ') : 'Al día'
}
