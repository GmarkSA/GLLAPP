import type { LibroAutorizado } from '../../../api/cierreMes'
import type { Tono } from '../../../styles/theme'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-11» → «noviembre 2026», sin depender del idioma cargado en dayjs. */
export function mesLargo(mes: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mes)
  return m ? `${MESES[Number(m[2]) - 1]} ${m[1]}` : mes
}

/** «2026-01» → «2025-12». */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

/** El aviso de folios de un libro en una frase, o null si alcanzan. */
export function textoAlertaFolios(l: Pick<LibroAutorizado, 'restantes' | 'alerta'>): string | null {
  if (!l.alerta.nivel || l.restantes === null) return null
  if (l.restantes <= 0) return 'Ya no quedan folios autorizados. Pide a la SAT la habilitación de otro libro.'
  const meses = l.alerta.mesesQueAlcanzan
  if (meses === null) return `Quedan ${l.restantes} folios autorizados.`
  if (meses < 1) return `Quedan ${l.restantes} folios y no alcanzan para un mes más.`
  if (meses === 1) return `Quedan ${l.restantes} folios, alcanzan para un mes más.`
  return `Quedan ${l.restantes} folios, unos ${meses} meses.`
}

export function tonoAlertaFolios(l: Pick<LibroAutorizado, 'alerta'>): Tono {
  return l.alerta.nivel === 'rojo' ? 'alerta' : l.alerta.nivel === 'amarillo' ? 'atencion' : 'bien'
}
