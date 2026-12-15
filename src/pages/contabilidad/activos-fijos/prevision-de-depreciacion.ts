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
}

const n  = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const c2 = (v: number) => Math.round(v * 100) / 100

export function calcPrevision(
  activo: ActivoParaPrevision | null | undefined,
  clase:  ClaseParaPrevision | null | undefined,
): FilaDePrevision[] {
  if (!activo || !clase || clase.esNoDepreciable || !activo.depreciacionMensual) return []
  const cuota     = n(activo.depreciacionMensual)
  const salvage   = n(activo.salvageValue)
  const vidaMeses = clase.vidaUtilMeses ?? 0
  if (vidaMeses <= 0 || cuota <= 0) return []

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

  let depAcum    = yaDepreciado
  let valorLibro = enLibros

  /**
   * Y DESDE QUÉ MES.
   *
   * Los meses ya depreciados no se vuelven a listar: la previsión empieza
   * después de ellos. Si la acumulada no es un múltiplo exacto de la cuota
   * —lo normal en un saldo inicial que viene de otro sistema— se toma el mes
   * siguiente al último completo.
   */
  const mesesCorridos = cuota > 0 ? Math.floor(c2(yaDepreciado) / cuota + 1e-9) : 0
  const primerMes = dayjs(activo.acquisitionDate)
    .add(1, 'month').date(25).add(mesesCorridos, 'month')

  const filas: FilaDePrevision[] = []
  for (let i = 0; i < vidaMeses; i++) {
    const porDepreciar = c2(Math.max(0, valorLibro - salvage))
    if (porDepreciar <= 0) break

    /** La última cuota se recorta: nunca se baja del residual. */
    const cuotaReal = c2(Math.min(cuota, porDepreciar))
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
