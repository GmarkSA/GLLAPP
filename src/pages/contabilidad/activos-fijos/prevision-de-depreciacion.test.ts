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
/** 33.33% al año, guardada en fracción. Lo que la ficha muestra como tasa. */
const COMPUTO = { vidaUtilMeses: 36, tasaDepreciacionAnual: 0.3333 }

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

    /**
     * LA CUOTA SALE DEL VALOR EN LIBROS POR LA TASA, NO DEL COSTO.
     *
     *   1,346.97 × 33.33% ÷ 12 = Q37.41 al mes
     *
     * La cuota guardada (costo ÷ vida útil = Q1,743.65) se llevaba el saldo
     * entero en un mes. Al 33.33% anual le corresponden 36 meses de Q37.41.
     */
    it('la cuota es el valor en libros por la tasa entre doce', () => {
      expect(filas()[0].cuota).toBeCloseTo(37.41, 2)
    })

    it('y no la cuota del costo, que se lo llevaría en un mes', () => {
      expect(filas()[0].cuota).not.toBeCloseTo(1743.65, 2)
      expect(filas().length).toBeGreaterThan(1)
    })

    it('se reparte en los 36 meses de la vida útil', () => {
      expect(filas()).toHaveLength(36)
    })

    it('la acumulada parte de la que ya traía y llega al costo', () => {
      expect(filas()[0].depAcumulada).toBeCloseTo(61461.87, 2)
      expect(filas()[35].depAcumulada).toBeCloseTo(62771.43, 2)
    })

    /** 36 × 37.41 deja Q0.21: la última los absorbe, sin un mes 37. */
    it('la última absorbe el redondeo y no se sale del plazo', () => {
      expect(filas()[35].cuota).toBeCloseTo(37.62, 2)
      expect(filas()[35].periodo).toBe('2028-12')
    })

    it('y termina en cero, sin pasarse', () => {
      expect(filas()[filas().length - 1].valorLibro).toBeCloseTo(0, 2)
    })

    /**
     * EMPIEZA EN ENERO DE 2026, el mes siguiente a la compra.
     *
     * La acumulada viene del sistema anterior: dice cuánto FALTA, no cuándo
     * empieza. Correrla «después de los meses acumulados» mandaba la
     * previsión a diciembre de 2028 y dejaba sin proyección los meses en que
     * el activo sí se deprecia.
     */
    it('empieza en el inicio de depreciación, enero de 2026', () => {
      expect(filas()[0].periodo).toBe('2026-01')
    })

    it('y no arranca años adelante', () => {
      expect(filas()[0].periodo).toBe('2026-01')
    })
  })

  /**
   * POR QUÉ MOBILIARIO Y EQUIPO SE VEÍA BIEN.
   *
   * En un activo NUEVO el valor en libros ES el costo, así que
   * «costo ÷ vida útil» y «libros × tasa ÷ 12» dan lo mismo. Las dos
   * fórmulas solo divergen cuando hay depreciación acumulada.
   */
  describe('un activo nuevo da lo mismo por las dos vías', () => {
    const NUEVO = {
      acquisitionDate:         '2025-12-31',
      originalCost:            36000,
      salvageValue:            0,
      accumulatedDepreciation: 0,
      currentBookValue:        36000,
      depreciacionMensual:     1000,
    }
    const filas = () => calcPrevision(NUEVO, { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 })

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

  describe('EL HISTORIAL dice desde qué mes sigue', () => {
    const CON_SALDO = {
      acquisitionDate:         '2025-12-31',
      originalCost:            36000,
      salvageValue:            0,
      accumulatedDepreciation: 3000,
      currentBookValue:        33000,
      depreciacionMensual:     1000,
    }

    /** Tres meses registrados: la previsión sigue en abril, no en enero. */
    it('sigue después del último período registrado', () => {
      const f = calcPrevision(CON_SALDO, { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 },
        [{ periodo: '2026-01' }, { periodo: '2026-02' }, { periodo: '2026-03' }])
      expect(f[0].periodo).toBe('2026-04')
    })

    it('aunque el historial venga desordenado', () => {
      const f = calcPrevision(CON_SALDO, { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 },
        [{ periodo: '2026-03' }, { periodo: '2026-01' }, { periodo: '2026-02' }])
      expect(f[0].periodo).toBe('2026-04')
    })

    /**
     * Sin historial empieza en el inicio del activo: es el caso del activo
     * que entra por saldos iniciales, donde la acumulada viene de otro
     * sistema y aquí no se registró ningún período.
     */
    it('sin historial empieza en el inicio del activo', () => {
      expect(calcPrevision(EQUIPO_30003, COMPUTO, [])[0].periodo).toBe('2026-01')
      expect(calcPrevision(EQUIPO_30003, COMPUTO)[0].periodo).toBe('2026-01')
    })

    it('un historial con basura no corre la fecha', () => {
      const f = calcPrevision(EQUIPO_30003, COMPUTO,
        [{ periodo: '' }, { periodo: 'xx' }] as any)
      expect(f[0].periodo).toBe('2026-01')
    })

    /** El día 25 es el del asiento del backend, no uno propio. */
    it('cae el día 25, como el asiento', () => {
      const f = calcPrevision(CON_SALDO, { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 }, [{ periodo: '2026-01' }])
      expect(f[0].fecha).toContain('25')
    })
  })

  describe('SIN TASA EN LA CLASE, la cuota guardada sigue mandando', () => {
    const SIN_TASA = {
      acquisitionDate:         '2025-12-31',
      originalCost:            36000,
      salvageValue:            0,
      accumulatedDepreciation: 0,
      currentBookValue:        36000,
      depreciacionMensual:     1000,
    }

    /** El comportamiento anterior, que se queda como respaldo. */
    it('usa activo.depreciacionMensual', () => {
      const f = calcPrevision(SIN_TASA, { vidaUtilMeses: 36 })
      expect(f[0].cuota).toBeCloseTo(1000, 2)
      expect(f).toHaveLength(36)
    })

    it('y sin tasa ni cuota no lista nada', () => {
      expect(calcPrevision({ ...SIN_TASA, depreciacionMensual: null },
        { vidaUtilMeses: 36 })).toHaveLength(0)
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
      const f = calcPrevision(CON_RESIDUAL, { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 })
      expect(total(f)).toBeCloseTo(30000, 2)
      expect(f[f.length - 1].valorLibro).toBeCloseTo(6000, 2)
    })

    it('y uno que ya llegó al residual no lista nada', () => {
      expect(calcPrevision({ ...CON_RESIDUAL,
        accumulatedDepreciation: 30000, currentBookValue: 6000 },
        { vidaUtilMeses: 36, tasaDepreciacionAnual: 1 / 3 })).toHaveLength(0)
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
        { ...COMPUTO, esNoDepreciable: true })).toHaveLength(0)
    })

    it('sin cuota guardada pero con tasa, la tasa resuelve', () => {
      const f = calcPrevision({ ...EQUIPO_30003, depreciacionMensual: null }, COMPUTO)
      expect(f[0].cuota).toBeCloseTo(37.41, 2)
    })

    it('sin vida útil no lista nada', () => {
      expect(calcPrevision(EQUIPO_30003, { vidaUtilMeses: 0, tasaDepreciacionAnual: 0.3333 }))
        .toHaveLength(0)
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
