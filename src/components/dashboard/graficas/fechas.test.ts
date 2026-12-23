import { describe, it, expect } from 'vitest'
import { rangoDePreset, rangoComparacion, tramos, diasDelRango, lunesDe, unidadLinea, unidadBarras, gruposPresets, etiquetaPreset, presetValido } from './fechas'

/**
 * El filtro de fechas manda en toda la página: si un rango sale corrido un día,
 * todas las gráficas cuentan mal. Hoy de prueba: miércoles 23 de diciembre de 2026.
 */
const HOY = '2026-12-23'

describe('rangos del filtro de fechas', () => {
  it('la semana empieza en lunes', () => {
    expect(lunesDe(HOY)).toBe('2026-12-21')
    expect(lunesDe('2026-12-27')).toBe('2026-12-21')
  })

  it('cada preset da el rango esperado', () => {
    expect(rangoDePreset('hoy', HOY)).toEqual({ desde: HOY, hasta: HOY })
    expect(rangoDePreset('ayer', HOY)).toEqual({ desde: '2026-12-22', hasta: '2026-12-22' })
    expect(rangoDePreset('d7', HOY)).toEqual({ desde: '2026-12-17', hasta: HOY })
    expect(rangoDePreset('semanaPasada', HOY)).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' })
    expect(rangoDePreset('mes', HOY)).toEqual({ desde: '2026-12-01', hasta: HOY })
    expect(rangoDePreset('mesPasado', HOY)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' })
    expect(rangoDePreset('anio', HOY)).toEqual({ desde: '2026-01-01', hasta: HOY })
    expect(rangoDePreset('anioPasado', HOY)).toEqual({ desde: '2025-01-01', hasta: '2025-12-31' })
  })

  it('el mes pasado de enero es diciembre del año anterior', () => {
    expect(rangoDePreset('mesPasado', '2027-01-10')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' })
  })

  it('los meses sueltos son meses completos, antes del mes pasado', () => {
    expect(rangoDePreset('mes2', HOY)).toEqual({ desde: '2026-10-01', hasta: '2026-10-31' })
    expect(rangoDePreset('mes3', HOY)).toEqual({ desde: '2026-09-01', hasta: '2026-09-30' })
    expect(rangoDePreset('mes4', HOY)).toEqual({ desde: '2026-08-01', hasta: '2026-08-31' })
    expect(rangoDePreset('mes3', '2027-03-31')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' })
    expect(rangoDePreset('mes2', '2028-04-15')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' })
  })

  it('la columna Meses trae Este mes, Mes pasado y los tres meses anteriores por nombre', () => {
    const meses = gruposPresets(HOY).find(g => g.titulo === 'Meses')!.presets.map(p => p.label)
    expect(meses.slice(0, 5)).toEqual(['Este mes', 'Mes pasado', 'Octubre', 'Septiembre', 'Agosto'])
    expect(meses).toContain('Año a la fecha')
    expect(meses).not.toContain('Mes a la fecha')
    // En otro año, el nombre del mes lleva el año.
    expect(etiquetaPreset('mes2', '2027-01-10')).toBe('Noviembre 2026')
    expect(etiquetaPreset('anio', HOY)).toBe('Año a la fecha')
  })

  it('una opción que ya no existe vuelve a Año a la fecha', () => {
    expect(presetValido('mes3')).toBe('mes3')
    expect(presetValido('personalizado')).toBe('personalizado')
    expect(presetValido('trimestre')).toBe('anio')
    expect(presetValido(undefined)).toBe('anio')
  })

  it('el rango personalizado se ordena y no pasa de hoy', () => {
    expect(rangoDePreset('personalizado', HOY, { desde: '2026-12-31', hasta: '2026-12-01' }))
      .toEqual({ desde: '2026-12-01', hasta: HOY })
  })

  it('compara con el periodo anterior del mismo largo o con el año pasado', () => {
    const r = { desde: '2026-12-01', hasta: '2026-12-20' }
    expect(rangoComparacion(r, 'anterior')).toEqual({ desde: '2026-11-11', hasta: '2026-11-30' })
    expect(rangoComparacion(r, 'anioPasado')).toEqual({ desde: '2025-12-01', hasta: '2025-12-20' })
    expect(rangoComparacion(r, 'ninguno')).toBeNull()
    expect(diasDelRango(r)).toBe(20)
  })
})

describe('agrupación de las gráficas', () => {
  it('rangos largos se agrupan por semana o por mes', () => {
    expect(unidadLinea(30)).toBe('dia')
    expect(unidadLinea(90)).toBe('semana')
    expect(unidadBarras(14)).toBe('dia')
    expect(unidadBarras(60)).toBe('semana')
    expect(unidadBarras(357)).toBe('mes')
  })

  it('las semanas van de lunes a domingo, recortadas al rango', () => {
    const t = tramos({ desde: '2026-12-02', hasta: '2026-12-23' }, 'semana')
    expect(t.map(x => [x.desde, x.hasta])).toEqual([
      ['2026-12-02', '2026-12-06'], ['2026-12-07', '2026-12-13'],
      ['2026-12-14', '2026-12-20'], ['2026-12-21', '2026-12-23'],
    ])
  })

  it('los meses llevan el año cuando el rango cruza de año', () => {
    const t = tramos({ desde: '2025-11-15', hasta: '2026-01-10' }, 'mes')
    expect(t.map(x => x.etiqueta)).toEqual(['nov 25', 'dic 25', 'ene 26'])
    expect(t[0].desde).toBe('2025-11-15')
    expect(t[2].hasta).toBe('2026-01-10')
  })
})
