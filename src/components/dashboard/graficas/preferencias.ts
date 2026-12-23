/**
 * Preferencias del dashboard de gráficas por usuario y empresa: orden, tamaño y
 * tarjetas ocultas, la comparación y las columnas de la tabla. Se guardan en este
 * navegador, como las columnas de las demás tablas de Lucía.
 *
 * El rango de fechas es distinto: vale solo mientras dura la sesión, para que cada
 * visita nueva abra en «Año a la fecha» y no en lo último que alguien eligió.
 */
import { presetValido, type Comparar, type Preset } from './fechas'

export type Tamano = 'S' | 'M' | 'L'

export interface PrefsTabla { visibles: string[] | null; anchos: Record<string, number>; orden: [string, 1 | -1] }

export interface PrefsGraficas {
  preset: Preset
  desde: string
  hasta: string
  comparar: Comparar
  ordenKpi: string[]
  ordenGraficas: string[]
  tamano: Record<string, Tamano>
  ocultas: Record<string, boolean>
  tabla: PrefsTabla
}

export const clavePrefs = (usuario?: string, empresa?: string) =>
  `lucia.dashboard-graficas.v1:${usuario ?? 'anon'}:${empresa ?? 'sin-empresa'}`

const claveFiltro = (clave: string) => `${clave}:filtro`

type Filtro = Pick<PrefsGraficas, 'preset' | 'desde' | 'hasta'>

function cargarFiltro(clave: string, base: PrefsGraficas): Filtro {
  try {
    const raw = sessionStorage.getItem(claveFiltro(clave))
    if (!raw) return { preset: base.preset, desde: base.desde, hasta: base.hasta }
    const f = JSON.parse(raw) as Partial<Filtro>
    const preset = presetValido(f.preset)
    const desde = typeof f.desde === 'string' ? f.desde : ''
    const hasta = typeof f.hasta === 'string' ? f.hasta : ''
    return preset === 'personalizado' && !(desde && hasta)
      ? { preset: base.preset, desde: '', hasta: '' }
      : { preset, desde, hasta }
  } catch {
    return { preset: base.preset, desde: base.desde, hasta: base.hasta }
  }
}

export function cargarPrefs(clave: string, base: PrefsGraficas): PrefsGraficas {
  const filtro = cargarFiltro(clave, base)
  return { ...cargarDiseno(clave, base), ...filtro }
}

function cargarDiseno(clave: string, base: PrefsGraficas): PrefsGraficas {
  try {
    const raw = localStorage.getItem(clave)
    if (!raw) return base
    const p = JSON.parse(raw) as Partial<PrefsGraficas>
    // Tarjetas nuevas que no estaban guardadas se agregan al final; las que ya no existen se descartan.
    const unir = (guardado: string[] | undefined, todas: string[]) => {
      const g = (guardado ?? []).filter(id => todas.includes(id))
      return [...g, ...todas.filter(id => !g.includes(id))]
    }
    // Un rango guardado aquí por una versión anterior ya no manda: el rango vive en la sesión.
    delete p.preset; delete p.desde; delete p.hasta
    return {
      ...base, ...p,
      ordenKpi: unir(p.ordenKpi, base.ordenKpi),
      ordenGraficas: unir(p.ordenGraficas, base.ordenGraficas),
      tamano: { ...base.tamano, ...(p.tamano ?? {}) },
      ocultas: { ...(p.ocultas ?? {}) },
      tabla: { ...base.tabla, ...(p.tabla ?? {}) },
    }
  } catch {
    return base
  }
}

export function guardarPrefs(clave: string, p: PrefsGraficas) {
  const { preset, desde, hasta, ...diseno } = p
  try { localStorage.setItem(clave, JSON.stringify(diseno)) } catch { /* sin espacio o bloqueado: se sigue sin guardar */ }
  try { sessionStorage.setItem(claveFiltro(clave), JSON.stringify({ preset, desde, hasta })) } catch { /* sin almacenamiento */ }
}
