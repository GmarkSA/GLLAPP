/**
 * Preferencias del dashboard de gráficas por usuario y empresa: orden, tamaño y
 * tarjetas ocultas, el filtro de fechas y las columnas de la tabla. Se guardan en
 * este navegador, como las columnas de las demás tablas de Lucía.
 */
import type { Comparar, Preset } from './fechas'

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

export function cargarPrefs(clave: string, base: PrefsGraficas): PrefsGraficas {
  try {
    const raw = localStorage.getItem(clave)
    if (!raw) return base
    const p = JSON.parse(raw) as Partial<PrefsGraficas>
    // Tarjetas nuevas que no estaban guardadas se agregan al final; las que ya no existen se descartan.
    const unir = (guardado: string[] | undefined, todas: string[]) => {
      const g = (guardado ?? []).filter(id => todas.includes(id))
      return [...g, ...todas.filter(id => !g.includes(id))]
    }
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
  try { localStorage.setItem(clave, JSON.stringify(p)) } catch { /* sin espacio o bloqueado: se sigue sin guardar */ }
}
