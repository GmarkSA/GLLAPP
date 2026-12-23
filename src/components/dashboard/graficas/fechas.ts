/**
 * Rangos de fechas del dashboard de gráficas.
 *
 * Todas las fechas van como texto 'YYYY-MM-DD' y se manejan con dayjs, que las
 * interpreta en hora local: nunca `new Date('YYYY-MM-DD')`, que en Guatemala
 * retrocede un día (ver CLAUDE.md, convenciones de fechas).
 */
import dayjs from 'dayjs'

export type Preset =
  | 'hoy' | 'ayer' | 'd7' | 'd14' | 'd30' | 'd90'
  | 'semana' | 'semanaPasada' | 's4' | 's12' | 's26'
  | 'mes' | 'mesPasado' | 'mes2' | 'mes3' | 'mes4' | 'm3' | 'm6' | 'm12' | 'anio' | 'anioPasado'
  | 'personalizado'

export type Comparar = 'anterior' | 'anioPasado' | 'ninguno'

/** Meses sueltos del filtro, contados hacia atrás desde el mes en curso (2 = antepasado). */
const MESES_SUELTOS: Array<[Preset, number]> = [['mes2', 2], ['mes3', 3], ['mes4', 4]]
const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

/** Nombre de un mes suelto; lleva el año solo si no es el año en curso. */
const etiquetaMes = (hoy: string, atras: number): string => {
  const x = dayjs(hoy).startOf('month').subtract(atras, 'month')
  const nombre = MESES_LARGOS[x.month()]
  return x.year() === dayjs(hoy).year() ? nombre : `${nombre} ${x.year()}`
}

/** Opciones del filtro por columna. Los meses sueltos llevan su nombre, por eso dependen de hoy. */
export function gruposPresets(hoy: string): Array<{ titulo: string; presets: Array<{ id: Preset; label: string }> }> {
  return [
    { titulo: 'Días', presets: [
      { id: 'hoy', label: 'Hoy' }, { id: 'ayer', label: 'Ayer' },
      { id: 'd7', label: 'Últimos 7 días' }, { id: 'd14', label: 'Últimos 14 días' },
      { id: 'd30', label: 'Últimos 30 días' }, { id: 'd90', label: 'Últimos 90 días' },
    ] },
    { titulo: 'Semanas', presets: [
      { id: 'semana', label: 'Esta semana' }, { id: 'semanaPasada', label: 'Semana pasada' },
      { id: 's4', label: 'Últimas 4 semanas' }, { id: 's12', label: 'Últimas 12 semanas' },
      { id: 's26', label: 'Últimas 26 semanas' },
    ] },
    { titulo: 'Meses', presets: [
      { id: 'mes', label: 'Este mes' }, { id: 'mesPasado', label: 'Mes pasado' },
      ...MESES_SUELTOS.map(([id, atras]) => ({ id, label: etiquetaMes(hoy, atras) })),
      { id: 'm3', label: 'Últimos 3 meses' }, { id: 'm6', label: 'Últimos 6 meses' },
      { id: 'm12', label: 'Últimos 12 meses' }, { id: 'anio', label: 'Año a la fecha' },
      { id: 'anioPasado', label: 'Año pasado' },
    ] },
  ]
}

/** Nombre de la opción elegida, para el botón del filtro. */
export function etiquetaPreset(preset: Preset, hoy: string): string {
  if (preset === 'personalizado') return 'Personalizado'
  for (const g of gruposPresets(hoy)) for (const p of g.presets) if (p.id === preset) return p.label
  return 'Año a la fecha'
}

/** Filtro con el que abre el dashboard en cada visita nueva. */
export const PRESET_INICIAL: Preset = 'anio'

/** Opción válida, o la inicial si viene algo que ya no existe (preferencias viejas). */
export const presetValido = (p: unknown): Preset =>
  p === 'personalizado' || gruposPresets('2000-01-01').some(g => g.presets.some(x => x.id === p)) ? p as Preset : PRESET_INICIAL

export interface Rango { desde: string; hasta: string }

const F = 'YYYY-MM-DD'
const d = (s: string) => dayjs(s)

/** Lunes de la semana de `fecha` (la semana empieza en lunes). */
export const lunesDe = (fecha: string): string => {
  const x = d(fecha)
  return x.subtract((x.day() + 6) % 7, 'day').format(F)
}

export function rangoDePreset(preset: Preset, hoy: string, personalizado?: Rango): Rango {
  const h = d(hoy)
  const lunes = d(lunesDe(hoy))
  const iniMes = h.startOf('month')
  switch (preset) {
    case 'hoy':          return { desde: hoy, hasta: hoy }
    case 'ayer':         { const a = h.subtract(1, 'day').format(F); return { desde: a, hasta: a } }
    case 'd7':           return { desde: h.subtract(6, 'day').format(F), hasta: hoy }
    case 'd14':          return { desde: h.subtract(13, 'day').format(F), hasta: hoy }
    case 'd30':          return { desde: h.subtract(29, 'day').format(F), hasta: hoy }
    case 'd90':          return { desde: h.subtract(89, 'day').format(F), hasta: hoy }
    case 'semana':       return { desde: lunes.format(F), hasta: hoy }
    case 'semanaPasada': return { desde: lunes.subtract(7, 'day').format(F), hasta: lunes.subtract(1, 'day').format(F) }
    case 's4':           return { desde: lunes.subtract(21, 'day').format(F), hasta: hoy }
    case 's12':          return { desde: lunes.subtract(77, 'day').format(F), hasta: hoy }
    case 's26':          return { desde: lunes.subtract(175, 'day').format(F), hasta: hoy }
    case 'mes':          return { desde: iniMes.format(F), hasta: hoy }
    case 'mesPasado':    return { desde: iniMes.subtract(1, 'month').format(F), hasta: iniMes.subtract(1, 'day').format(F) }
    case 'mes2': case 'mes3': case 'mes4': {
      const atras = Number(preset.slice(3))
      const ini = iniMes.subtract(atras, 'month')
      return { desde: ini.format(F), hasta: ini.endOf('month').format(F) }
    }
    case 'm3':           return { desde: iniMes.subtract(2, 'month').format(F), hasta: hoy }
    case 'm6':           return { desde: iniMes.subtract(5, 'month').format(F), hasta: hoy }
    case 'm12':          return { desde: iniMes.subtract(11, 'month').format(F), hasta: hoy }
    case 'anioPasado':   return { desde: h.subtract(1, 'year').startOf('year').format(F), hasta: h.subtract(1, 'year').endOf('year').format(F) }
    case 'personalizado':
      if (personalizado?.desde && personalizado?.hasta) {
        const [a, b] = [personalizado.desde, personalizado.hasta].sort()
        return { desde: a, hasta: b > hoy ? hoy : b }
      }
      return { desde: h.startOf('year').format(F), hasta: hoy }
    case 'anio':
    default:             return { desde: h.startOf('year').format(F), hasta: hoy }
  }
}

/** Días de un rango, contando ambas puntas. */
export const diasDelRango = (r: Rango): number => d(r.hasta).diff(d(r.desde), 'day') + 1

/** Periodo con el que se compara: el inmediato anterior del mismo largo, o el mismo del año pasado. */
export function rangoComparacion(r: Rango, modo: Comparar): Rango | null {
  if (modo === 'ninguno') return null
  if (modo === 'anioPasado') {
    return { desde: d(r.desde).subtract(1, 'year').format(F), hasta: d(r.hasta).subtract(1, 'year').format(F) }
  }
  const n = diasDelRango(r)
  return { desde: d(r.desde).subtract(n, 'day').format(F), hasta: d(r.desde).subtract(1, 'day').format(F) }
}

export type Unidad = 'dia' | 'semana' | 'mes'

/** Líneas: por día hasta ~2 meses; en rangos largos, por semana para quitar ruido. */
export const unidadLinea = (dias: number): Unidad => dias <= 62 ? 'dia' : 'semana'
/** Barras: por día en rangos cortos, por semana hasta ~2.5 meses, luego por mes. */
export const unidadBarras = (dias: number): Unidad => dias <= 21 ? 'dia' : dias < 75 ? 'semana' : 'mes'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const fechaCorta = (s: string) => { const x = d(s); return `${x.date()} ${MESES[x.month()]}` }
export const fechaLarga = (s: string) => { const x = d(s); return `${x.date()} ${MESES[x.month()]} ${x.year()}` }
export const nombreMes = (m: number) => MESES[m]

export interface Tramo { desde: string; hasta: string; etiqueta: string }

/** Parte el rango en tramos de día, semana (lunes a domingo) o mes, recortados al rango. */
export function tramos(r: Rango, unidad: Unidad): Tramo[] {
  const out: Tramo[] = []
  if (unidad === 'dia') {
    for (let x = d(r.desde); !x.isAfter(d(r.hasta)); x = x.add(1, 'day')) {
      const f = x.format(F)
      out.push({ desde: f, hasta: f, etiqueta: fechaCorta(f) })
    }
    return out
  }
  if (unidad === 'semana') {
    for (let x = d(lunesDe(r.desde)); !x.isAfter(d(r.hasta)); x = x.add(7, 'day')) {
      const a = x.format(F) < r.desde ? r.desde : x.format(F)
      const fin = x.add(6, 'day').format(F)
      out.push({ desde: a, hasta: fin > r.hasta ? r.hasta : fin, etiqueta: `sem ${fechaCorta(a)}` })
    }
    return out
  }
  const variosAnios = r.desde.slice(0, 4) !== r.hasta.slice(0, 4)
  for (let x = d(r.desde).startOf('month'); !x.isAfter(d(r.hasta)); x = x.add(1, 'month')) {
    const a = x.format(F) < r.desde ? r.desde : x.format(F)
    const fin = x.endOf('month').format(F)
    out.push({ desde: a, hasta: fin > r.hasta ? r.hasta : fin, etiqueta: MESES[x.month()] + (variosAnios ? ` ${String(x.year()).slice(2)}` : '') })
  }
  return out
}

/** Corre un rango `n` días (positivo hacia adelante). */
export const moverDias = (fecha: string, n: number): string => d(fecha).add(n, 'day').format(F)
