import dayjs from 'dayjs'

/**
 * LA PREVISIÓN DE DEPRECIACIÓN DE UN ACTIVO.
 *
 * Línea recta: una cuota fija cada mes hasta que el valor en libros llega al
 * valor residual. La última cuota se recorta a lo que falte, porque un activo
 * nunca se deprecia por debajo de su residual.
 */
export interface FilaDePrevision {
  fecha:        string
  periodo:      string
  cuota:        number
  depAcumulada: number
  valorLibro:   number
}

export interface ActivoParaPrevision {
  acquisitionDate:          string
  originalCost:            number | string
  salvageValue:            number | string
  /** Lo que ya se depreció antes de hoy: de un saldo inicial o de los meses corridos. */
  accumulatedDepreciation?: number | string | null
  currentBookValue?:        number | string | null
  depreciacionMensual:      number | string | null
}

export interface ClaseParaPrevision {
  vidaUtilMeses?:   number | null
  esNoDepreciable?: boolean
  /** La tasa del año, en fracción: 0.3333 es 33.33%. */
  tasaDepreciacionAnual?: number | null
}

/** Lo que ya se depreció DE VERDAD, como el backend lo registró. */
export interface PeriodoDepreciado {
  periodo: string   // YYYY-MM
}

const n  = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const c2 = (v: number) => Math.round(v * 100) / 100

export function calcPrevision(
  activo: ActivoParaPrevision | null | undefined,
  clase:  ClaseParaPrevision | null | undefined,
  /**
   * El historial de depreciación del activo. La previsión continúa DESPUÉS
   * del último período registrado, porque el backend rechaza repetir un
   * período que ya existe (activos-fijos.service.ts: «Ya existe depreciación
   * para el período»). Vacío, la previsión empieza en el inicio del activo.
   */
  historial?: PeriodoDepreciado[] | null,
): FilaDePrevision[] {
  if (!activo || !clase || clase.esNoDepreciable) return []
  const salvage   = n(activo.salvageValue)
  const vidaMeses = clase.vidaUtilMeses ?? 0
  if (vidaMeses <= 0) return []

  const costo = n(activo.originalCost)

  /**
   * DE DÓNDE ARRANCA LA PREVISIÓN.
   *
   * Antes arrancaba de cero y del costo completo, como si el activo acabara
   * de comprarse. Un activo que entra con depreciación acumulada —de un
   * saldo inicial, o porque ya lleva meses corridos— quedaba con una
   * previsión que lo depreciaba otra vez entero: la tabla mostraba 36 meses
   * de cuota y una curva que bajaba desde el costo, cuando en realidad solo
   * le faltaba lo que su valor en libros dice.
   *
   * La previsión es hacia adelante: parte de donde el activo está hoy.
   */
  const yaDepreciado = Math.min(
    Math.max(0, n(activo.accumulatedDepreciation)),
    Math.max(0, costo - salvage),
  )

  /**
   * El valor en libros manda si viene, porque es el que la ficha muestra y
   * el que la contabilidad tiene. Si no viene, se deduce del costo.
   */
  const enLibros = activo.currentBookValue === null || activo.currentBookValue === undefined
    ? costo - yaDepreciado
    : n(activo.currentBookValue)

  /**
   * LA CUOTA SALE DEL VALOR EN LIBROS, NO DEL COSTO.
   *
   *     cuota = (valor en libros − residual) × tasa del año ÷ 12
   *
   * `activo.depreciacionMensual` es costo ÷ vida útil, que es la cuota con
   * la que el activo nació. En un activo NUEVO las dos fórmulas dan lo
   * mismo, porque el valor en libros ES el costo —por eso mobiliario y
   * equipo se veía bien—. Divergen en cuanto hay depreciación acumulada:
   * al 30003, con Q1,346.97 en libros, la cuota del costo (Q1,743.65) se lo
   * llevaba entero en un mes, cuando al 33.33% anual le corresponden
   * Q37.42 al mes.
   *
   * Si la clase no tiene tasa, se usa la cuota guardada: ese es el
   * comportamiento anterior y se queda como respaldo.
   */
  const tasaAnual = n(clase.tasaDepreciacionAnual)
  const porDepreciarTotal = Math.max(0, enLibros - salvage)
  const cuota = tasaAnual > 0
    ? c2((porDepreciarTotal * tasaAnual) / 12)
    : n(activo.depreciacionMensual)
  if (cuota <= 0) return []

  let depAcum    = yaDepreciado
  let valorLibro = enLibros

  /**
   * Y DESDE QUÉ MES. No se supone: se lee.
   *
   * Los períodos que YA se depreciaron están en el historial del activo, que
   * es lo que el backend escribió. La previsión sigue a partir del último.
   *
   * Lo que NO dice desde cuándo es la depreciación acumulada: en un activo
   * que entra por saldos iniciales viene del sistema anterior y nadie
   * registró esos meses aquí. Deducir los meses corridos dividiéndola entre
   * la cuota mandaba la previsión años adelante —al 30003 lo puso en
   * diciembre de 2028— y dejaba sin proyección los meses en que el activo sí
   * se está depreciando.
   *
   * La acumulada fija CUÁNTO falta. El historial fija DESDE CUÁNDO sigue.
   */
  const ultimoPeriodo = (historial ?? [])
    .map(h => String(h?.periodo ?? ''))
    .filter(p => /^\d{4}-\d{2}$/.test(p))
    .sort()
    .pop()

  /**
   * El día 25 y el formato del período son los del backend, que asienta en
   * `${periodo}-25` (activos-fijos.service.ts). La previsión no inventa un
   * calendario propio: muestra las fechas en que el asiento va a caer.
   */
  const primerMes = ultimoPeriodo
    ? dayjs(`${ultimoPeriodo}-25`).add(1, 'month')
    : dayjs(activo.acquisitionDate).add(1, 'month').date(25)

  const filas: FilaDePrevision[] = []
  for (let i = 0; i < vidaMeses; i++) {
    const porDepreciar = c2(Math.max(0, valorLibro - salvage))
    if (porDepreciar <= 0) break

    /**
     * La última cuota se recorta para no bajar del residual, y la última
     * del plazo absorbe lo que el redondeo dejó: 36 cuotas de Q37.41 suman
     * Q1,346.76 y faltarían Q0.21, que no merecen un mes 37 fuera de la
     * vida útil. El activo termina dentro de su plazo, en cero exacto.
     */
    const esLaUltima = i === vidaMeses - 1
    const cuotaReal  = esLaUltima ? porDepreciar : c2(Math.min(cuota, porDepreciar))
    if (cuotaReal <= 0) break

    depAcum    = c2(depAcum + cuotaReal)
    valorLibro = c2(valorLibro - cuotaReal)

    const fecha = primerMes.add(i, 'month')
    filas.push({
      fecha:        fecha.format('DD MMM YYYY'),
      periodo:      fecha.format('YYYY-MM'),
      cuota:        cuotaReal,
      depAcumulada: depAcum,
      valorLibro:   c2(Math.max(valorLibro, salvage)),
    })
  }
  return filas
}
