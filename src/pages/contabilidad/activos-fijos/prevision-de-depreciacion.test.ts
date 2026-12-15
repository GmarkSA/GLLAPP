import { describe, it, expect } from 'vitest'
import { calcPrevision } from './prevision-de-depreciacion'

/**
 * EL EQUIPO DE COMPUTACIÓN 30003, COMO ESTÁ EN LA FICHA.
 *
 * Entra por saldos iniciales: ya trae su depreciación acumulada encima.
 *
 *   valor de compra        Q 62,771.43
 *   dep. acumulada         Q 61,424.46
 *                          ───────────
 *   valor en libros        Q  1,346.97
 *
 *   vida útil   36 meses      cuota mensual   Q 1,743.65      residual   Q 0
 *
 * La previsión arrancaba de cero y del costo completo, como si el activo
 * acabara de comprarse: mostraba 36 meses de Q1,743.65 y una curva que caía
 * desde los Q62,771.43. Pero a este activo solo le faltan Q1,346.97, que es
 * menos de una cuota.
 */
const EQUIPO_30003 = {
  acquisitionDate:         '2025-12-31',
  originalCost:            62771.43,
  salvageValue:            0,
  accumulatedDepreciation: 61424.46,
  currentBookValue:        1346.97,
  depreciacionMensual:     1743.65,
}
const COMPUTO = { vidaUtilMeses: 36 }

const total = (filas: { cuota: number }[]) =>
  Math.round(filas.reduce((s, f) => s + f.cuota, 0) * 100) / 100

describe('la previsión de depreciación', () => {
  describe('un activo que entra con depreciación acumulada', () => {
    const filas = () => calcPrevision(EQUIPO_30003, COMPUTO)

    it('solo le quedan por depreciar los Q1,346.97 del valor en libros', () => {
      expect(total(filas())).toBeCloseTo(1346.97, 2)
    })

    it('no vuelve a depreciar los Q61,424.46 que ya se depreciaron', () => {
      expect(total(filas())).not.toBeCloseTo(62771.43, 2)
    })

    /** Le falta menos de una cuota, así que es un solo mes recortado. */
    it('es un solo mes, por lo que falta y no por la cuota entera', () => {
      expect(filas()).toHaveLength(1)
      expect(filas()[0].cuota).toBeCloseTo(1346.97, 2)
    })

    it('la acumulada parte de la que ya traía', () => {
      expect(filas()[0].depAcumulada).toBeCloseTo(62771.43, 2)
    })

    it('y termina en cero, sin pasarse', () => {
      expect(filas()[filas().length - 1].valorLibro).toBeCloseTo(0, 2)
    })

    /**
     * 61,424.46 ÷ 1,743.65 = 35.2 meses corridos. La previsión empieza
     * después de ellos, no en enero de 2026 otra vez.
     */
    it('empieza después de los meses ya corridos', () => {
      expect(filas()[0].periodo).toBe('2028-12')
    })
  })

  describe('un activo nuevo se comporta como antes', () => {
    const NUEVO = {
      acquisitionDate:         '2025-12-31',
      originalCost:            36000,
      salvageValue:            0,
      accumulatedDepreciation: 0,
      currentBookValue:        36000,
      depreciacionMensual:     1000,
    }
    const filas = () => calcPrevision(NUEVO, { vidaUtilMeses: 36 })

    it('lista su vida completa', () => {
      expect(filas()).toHaveLength(36)
      expect(total(filas())).toBeCloseTo(36000, 2)
    })

    it('empieza el mes siguiente a la compra', () => {
      expect(filas()[0].periodo).toBe('2026-01')
    })

    it('y llega a cero al final', () => {
      expect(filas()[35].valorLibro).toBeCloseTo(0, 2)
    })
  })

  describe('el valor residual se respeta', () => {
    const CON_RESIDUAL = {
      acquisitionDate:         '2025-12-31',
      originalCost:            36000,
      salvageValue:            6000,
      accumulatedDepreciation: 0,
      currentBookValue:        36000,
      depreciacionMensual:     1000,
    }

    it('nunca se deprecia por debajo del residual', () => {
      const f = calcPrevision(CON_RESIDUAL, { vidaUtilMeses: 36 })
      expect(total(f)).toBeCloseTo(30000, 2)
      expect(f[f.length - 1].valorLibro).toBeCloseTo(6000, 2)
    })

    it('y uno que ya llegó al residual no lista nada', () => {
      expect(calcPrevision({ ...CON_RESIDUAL,
        accumulatedDepreciation: 30000, currentBookValue: 6000 },
        { vidaUtilMeses: 36 })).toHaveLength(0)
    })
  })

  describe('casos que no deben reventar la ficha', () => {
    it('un activo totalmente depreciado no lista nada', () => {
      expect(calcPrevision({ ...EQUIPO_30003,
        accumulatedDepreciation: 62771.43, currentBookValue: 0 },
        COMPUTO)).toHaveLength(0)
    })

    it('una clase no depreciable no lista nada', () => {
      expect(calcPrevision(EQUIPO_30003,
        { vidaUtilMeses: 36, esNoDepreciable: true })).toHaveLength(0)
    })

    it('sin cuota mensual no lista nada', () => {
      expect(calcPrevision({ ...EQUIPO_30003, depreciacionMensual: null },
        COMPUTO)).toHaveLength(0)
    })

    it('sin vida útil no lista nada', () => {
      expect(calcPrevision(EQUIPO_30003, { vidaUtilMeses: 0 })).toHaveLength(0)
    })

    it('sin activo ni clase no lista nada', () => {
      expect(calcPrevision(null, COMPUTO)).toHaveLength(0)
      expect(calcPrevision(EQUIPO_30003, null)).toHaveLength(0)
    })

    /** Una acumulada mayor que el costo no debe dar cuotas negativas. */
    it('una acumulada absurda no produce cuotas negativas', () => {
      const f = calcPrevision({ ...EQUIPO_30003,
        accumulatedDepreciation: 999999, currentBookValue: 0 }, COMPUTO)
      expect(f.every(x => x.cuota > 0)).toBe(true)
    })

    /** Los montos pueden llegar como texto desde el backend. */
    it('acepta los montos como texto', () => {
      const f = calcPrevision({ ...EQUIPO_30003,
        originalCost: '62771.43', accumulatedDepreciation: '61424.46',
        currentBookValue: '1346.97', depreciacionMensual: '1743.65' } as any, COMPUTO)
      expect(total(f)).toBeCloseTo(1346.97, 2)
    })
  })
})
