import { describe, it, expect } from 'vitest'
import type { DiaGraficas } from '../../../api/reportes'
import { Serie, diasDeCobro, metaDelPeriodo, cajaMinima, variacion, gastosCrecenMasQueVentas } from './metricas'
import { moverDias } from './fechas'

const dias = (desde: string, n: number, f: (i: number) => Partial<DiaGraficas>): DiaGraficas[] =>
  Array.from({ length: n }, (_, i) => ({
    fecha: moverDias(desde, i), ventas: 0, ingresos: 0, gastos: 0, cobros: 0, caja: 0, ...f(i),
  }))

describe('cálculos del dashboard de gráficas', () => {
  const serie = new Serie(dias('2026-09-01', 120, i => ({ ventas: 1000, ingresos: 1000, gastos: 600, caja: 50_000 + i })))

  it('suma un campo en el rango, con ambas puntas', () => {
    expect(serie.suma('ventas', { desde: '2026-12-01', hasta: '2026-12-10' })).toBe(10_000)
    expect(serie.utilidad({ desde: '2026-12-01', hasta: '2026-12-10' })).toBe(4_000)
  })

  it('los días fuera de la serie cuentan cero', () => {
    expect(serie.suma('ventas', { desde: '2026-08-30', hasta: '2026-09-01' })).toBe(1_000)
    expect(serie.caja('2025-01-01')).toBeNull()
  })

  it('días de cobro = lo que me deben entre la venta de un día', () => {
    expect(diasDeCobro(serie, 45_000, '2026-12-29')).toBe(45)
    expect(diasDeCobro(new Serie([]), 45_000, '2026-12-29')).toBeNull()
  })

  it('la caja mínima sugerida es un mes de gastos', () => {
    expect(cajaMinima(serie, '2026-12-29')).toBe(18_000)
  })

  it('la meta del periodo prorratea el presupuesto por día', () => {
    const p = { anio: 2026, nombre: 'Plan', meses: Array(12).fill(31_000), ingresosMes: [] }
    expect(metaDelPeriodo(p, { desde: '2026-12-01', hasta: '2026-12-10' })).toBeCloseTo(10_000)
    expect(metaDelPeriodo({ ...p, meses: null }, { desde: '2026-12-01', hasta: '2026-12-10' })).toBeNull()
    expect(metaDelPeriodo(p, { desde: '2025-12-01', hasta: '2025-12-10' })).toBeNull()
  })

  it('no compara contra una base vacía o mínima', () => {
    expect(variacion(110, 100)).toBeCloseTo(0.1)
    expect(variacion(110, 0)).toBeNull()
    expect(variacion(53_000, 161)).toBeNull()
    expect(variacion(110, null)).toBeNull()
  })

  it('avisa cuando los gastos crecen más rápido que las ventas', () => {
    expect(gastosCrecenMasQueVentas(120, 100, 105, 100)).toBe(true)
    expect(gastosCrecenMasQueVentas(103, 100, 105, 100)).toBe(false)
  })
})
