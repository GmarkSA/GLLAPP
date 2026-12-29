import dayjs from 'dayjs'
import type { Medible, ReglaMedible, UnidadMedible } from '../../../api/opsEos'

/**
 * Reglas del Scorecard en la pantalla: si un valor cumple su meta, cómo se
 * escribe según su unidad y cómo se nombra cada semana. Las mismas del
 * backend (ops-semanal.ts), para que el color de la celda no dependa de quién
 * calcula.
 */

export const UNIDADES: Array<{ value: UnidadMedible; label: string }> = [
  { value: 'numero', label: 'Número' },
  { value: 'porcentaje', label: 'Porcentaje' },
  { value: 'quetzales', label: 'Quetzales' },
]

export const REGLAS: Array<{ value: ReglaMedible; label: string; signo: string }> = [
  { value: 'mayor_igual', label: 'Igual o más que la meta', signo: '≥' },
  { value: 'menor_igual', label: 'Igual o menos que la meta', signo: '≤' },
  { value: 'igual', label: 'Exactamente la meta', signo: '=' },
]

/** ¿Cumple la meta? `null` si la semana no tiene valor. */
export function cumpleMeta(valor: number | null | undefined, regla: ReglaMedible, meta: number): boolean | null {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return null
  const v = Number(valor)
  if (regla === 'mayor_igual') return v >= meta
  if (regla === 'menor_igual') return v <= meta
  return v === meta
}

/** El valor como se lee: Q 1,250.00, 85 % o 12. */
export function formatoValor(valor: number | null | undefined, unidad: UnidadMedible): string {
  if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return ''
  const n = Number(valor)
  if (unidad === 'quetzales') return `Q ${n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const texto = n.toLocaleString('es-GT', { maximumFractionDigits: 2 })
  return unidad === 'porcentaje' ? `${texto} %` : texto
}

export const signoRegla = (r: ReglaMedible) => REGLAS.find(x => x.value === r)?.signo ?? '≥'

/** La meta con su regla: «≥ 40», «≤ Q 500.00». */
export const textoMeta = (m: Pick<Medible, 'regla' | 'meta' | 'unidad'>) => `${signoRegla(m.regla)} ${formatoValor(m.meta, m.unidad)}`

/** Cabecera de una semana: el lunes como 28/12. */
export const etiquetaSemana = (lunes: string) => dayjs(lunes).format('DD/MM')

/** Promedio de las semanas con valor, o null. */
export function promedio(m: Medible, semanas: string[]): number | null {
  const v = semanas.map(s => m.valores?.[s]).filter((x): x is number => x !== undefined && x !== null)
  if (!v.length) return null
  return v.reduce((a, b) => a + b, 0) / v.length
}

/** ¿Está fuera de meta en la semana? Es lo que se vuelve issue. */
export const fueraDeMeta = (m: Medible, semana: string) => cumpleMeta(m.valores?.[semana], m.regla, m.meta) === false
