import { describe, it, expect, beforeEach } from 'vitest'
import { cargarPrefs, guardarPrefs, type PrefsGraficas } from './preferencias'

/**
 * El diseño del dashboard se recuerda entre visitas; el rango de fechas solo dura la
 * sesión, para que cada visita nueva abra en «Año a la fecha».
 */
const CLAVE = 'lucia.dashboard-graficas.v1:u1:e1'
const base = (): PrefsGraficas => ({
  preset: 'anio', desde: '', hasta: '', comparar: 'anterior',
  ordenKpi: ['a', 'b'], ordenGraficas: ['g1', 'g2'], tamano: { a: 'M', b: 'M', g1: 'M', g2: 'L' },
  ocultas: {}, tabla: { visibles: null, anchos: {}, orden: ['facturado', -1] },
})

describe('preferencias del dashboard de gráficas', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

  it('sin nada guardado abre en Año a la fecha', () => {
    expect(cargarPrefs(CLAVE, base()).preset).toBe('anio')
  })

  it('dentro de la misma sesión conserva el rango elegido', () => {
    guardarPrefs(CLAVE, { ...base(), preset: 'mes3' })
    expect(cargarPrefs(CLAVE, base()).preset).toBe('mes3')
  })

  it('en una sesión nueva vuelve a Año a la fecha pero conserva el diseño', () => {
    guardarPrefs(CLAVE, { ...base(), preset: 'd90', comparar: 'anioPasado', ocultas: { g1: true } })
    sessionStorage.clear()
    const p = cargarPrefs(CLAVE, base())
    expect(p.preset).toBe('anio')
    expect(p.comparar).toBe('anioPasado')
    expect(p.ocultas).toEqual({ g1: true })
  })

  it('un rango guardado por la versión anterior ya no manda', () => {
    localStorage.setItem(CLAVE, JSON.stringify({ ...base(), preset: 'd90' }))
    expect(cargarPrefs(CLAVE, base()).preset).toBe('anio')
  })

  it('un personalizado sin fechas vuelve a Año a la fecha', () => {
    sessionStorage.setItem(`${CLAVE}:filtro`, JSON.stringify({ preset: 'personalizado', desde: '', hasta: '' }))
    expect(cargarPrefs(CLAVE, base()).preset).toBe('anio')
  })
})
