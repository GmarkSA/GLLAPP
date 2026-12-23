/**
 * Cálculos del dashboard de gráficas sobre las series diarias del servidor.
 * Funciones puras: no tocan React ni el DOM, para poder probarlas.
 */
import type { DashboardGraficasData, DiaGraficas } from '../../../api/reportes'
import { moverDias, type Rango } from './fechas'

export type Campo = 'ventas' | 'ingresos' | 'gastos' | 'cobros'

/**
 * Metas por omisión. Mientras no exista una pantalla para que cada empresa
 * fije las suyas, viven aquí en un solo lugar.
 */
export const METAS = {
  margenNeto: 15,        // % de utilidad sobre ingresos
  diasCobro: 45,         // días promedio en cobrar
  caidaVentas: 0.15,     // una semana que vende 15% menos que la de comparación
}

export class Serie {
  private porFecha = new Map<string, DiaGraficas>()
  constructor(dias: DiaGraficas[]) { for (const x of dias) this.porFecha.set(x.fecha, x) }

  dia(fecha: string): DiaGraficas | undefined { return this.porFecha.get(fecha) }

  suma(campo: Campo, r: Rango): number {
    let t = 0
    for (let f = r.desde; f <= r.hasta; f = moverDias(f, 1)) t += this.porFecha.get(f)?.[campo] ?? 0
    return t
  }

  /** Saldo de caja al cierre de `fecha`; si la fecha no está en la serie, null. */
  caja(fecha: string): number | null {
    const x = this.porFecha.get(fecha)
    return x ? x.caja : null
  }

  utilidad(r: Rango): number { return this.suma('ingresos', r) - this.suma('gastos', r) }
}

/** Días promedio de cobro: lo que me deben dividido entre lo que vendo en un día (últimos 90). */
export function diasDeCobro(serie: Serie, porCobrar: number, al: string): number | null {
  const ventaDiaria = serie.suma('ventas', { desde: moverDias(al, -89), hasta: al }) / 90
  return ventaDiaria > 0 ? porCobrar / ventaDiaria : null
}

/** Meta de ventas del periodo: el presupuesto de cada mes, prorrateado por los días del rango. */
export function metaDelPeriodo(p: DashboardGraficasData['presupuesto'], r: Rango): number | null {
  if (!p.meses) return null
  let t = 0
  let cubierto = false
  for (let f = r.desde; f <= r.hasta; f = moverDias(f, 1)) {
    const [y, m] = f.split('-').map(Number)
    if (y !== p.anio) continue
    cubierto = true
    t += p.meses[m - 1] / new Date(y, m, 0).getDate()
  }
  return cubierto ? t : null
}

/** Caja mínima sugerida: un mes de gastos, medido sobre los últimos 90 días. */
export function cajaMinima(serie: Serie, al: string): number {
  return serie.suma('gastos', { desde: moverDias(al, -89), hasta: al }) / 3
}

/** Variación relativa, o null si no hay base para comparar. */
export function variacion(actual: number, anterior: number | null | undefined): number | null {
  if (anterior == null || !isFinite(anterior) || Math.abs(anterior) < Math.abs(actual) * 0.05 || anterior === 0) return null
  return (actual - anterior) / Math.abs(anterior)
}

/** Los gastos crecen notablemente más que las ventas (dos puntos o más). */
export function gastosCrecenMasQueVentas(g: number, gPrev: number | null, v: number, vPrev: number | null): boolean {
  const dg = variacion(g, gPrev)
  const dv = variacion(v, vPrev)
  return dg != null && dv != null && dg > dv + 0.02
}
