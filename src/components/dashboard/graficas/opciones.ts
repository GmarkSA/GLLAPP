/**
 * Opciones de ECharts de cada gráfica del dashboard. Cada función devuelve el
 * subtítulo, la leyenda (con los mismos colores de las series) y la opción.
 *
 * Estilo: líneas curvas suaves, barras sólidas, periodo anterior en gris punteado,
 * una métrica por tarjeta y hover solo en la gráfica bajo el cursor (no se usa
 * echarts.connect). Lo que pide atención va en rojo, con un círculo.
 */
import type { DashboardGraficasData } from '../../../api/reportes'
import { C } from './colores'
import { diasDelRango, fechaCorta, nombreMes, tramos, unidadBarras, unidadLinea, lunesDe, moverDias, type Rango } from './fechas'
import { METAS, cajaMinima, type Serie } from './metricas'
import { colors } from '../../../styles/theme'

export type ClaveLeyenda = 'serie1' | 'serie2' | 'gris1' | 'gris2' | 'compara' | 'alerta' | 'linea' | 'guion' | `calor${number}`
export interface Leyenda { clave: ClaveLeyenda; texto: string }
export interface Grafica { sub: string; leyenda: Leyenda[]; opcion: any }

export interface Ctx {
  datos: DashboardGraficasData
  serie: Serie
  rango: Rango
  comp: Rango | null
  nombreComp: string
  dinero: (n: number) => string
  corto: (n: number) => string
}

const FUENTE = 'Inter, -apple-system, sans-serif'
const eje = () => ({ color: C.muted, fontSize: 13, fontFamily: FUENTE })
const tooltip = (fmt: (v: number) => string) => ({
  trigger: 'axis' as const,
  backgroundColor: colors.surface, borderColor: 'rgba(10,10,10,.1)',
  textStyle: { color: C.ink, fontSize: 13, fontFamily: FUENTE },
  extraCssText: 'border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.1)',
  valueFormatter: (v: unknown) => (v == null ? '' : fmt(Number(v))),
})
const base = () => ({ animationDuration: 300, textStyle: { fontFamily: FUENTE }, grid: { left: 8, right: 12, top: 28, bottom: 6, containLabel: true } })
const ejeX = (data: string[]) => ({ type: 'category', data, axisLabel: { ...eje(), hideOverlap: true }, axisLine: { lineStyle: { color: C.grid } }, axisTick: { show: false } })
const ejeY = (corto: (n: number) => string, extra: object = {}) => ({ type: 'value', axisLabel: { ...eje(), formatter: (v: number) => corto(v) }, splitLine: { lineStyle: { color: C.grid } }, axisLine: { show: false }, axisTick: { show: false }, ...extra })
const hay = (a: Array<number | null>) => a.some(v => v != null)
const alertas = (name: string, data: Array<number | null>, extra: object = {}) => ({
  name, type: 'scatter', data, symbol: 'circle', symbolSize: 11, z: 5,
  itemStyle: { color: C.alerta, borderColor: colors.surface, borderWidth: 2 }, ...extra,
})
const ejeCategorias = (data: string[], inverso = false) => ({
  type: 'category', data, inverse: inverso, axisLabel: { ...eje(), color: C.ink }, axisLine: { show: false }, axisTick: { show: false },
})
const etiquetaDerecha = (corto: (n: number) => string) => ({ show: true, position: 'right', ...eje(), color: C.ink, formatter: (p: any) => corto(p.value) })

export function ventas(x: Ctx): Grafica {
  const u = unidadLinea(diasDelRango(x.rango))
  const t = tramos(x.rango, u)
  const cur = t.map(r => x.serie.suma('ventas', r))
  const off = x.comp ? diasDelRango({ desde: x.comp.desde, hasta: x.rango.desde }) - 1 : 0
  const prev = x.comp ? t.map(r => x.serie.suma('ventas', { desde: moverDias(r.desde, -off), hasta: moverDias(r.hasta, -off) })) : null
  // Semanas completas que vendieron 15% menos que la de comparación.
  const caidas = prev && u === 'semana'
    ? cur.map((v, i) => (i < cur.length - 1 && prev[i] > 0 && v < prev[i] * (1 - METAS.caidaVentas) ? v : null))
    : null
  return {
    sub: u === 'semana' ? 'agrupado por semana' : 'por día',
    leyenda: [
      { clave: 'serie1', texto: 'Este periodo' },
      ...(prev ? [{ clave: 'compara' as const, texto: x.nombreComp }] : []),
      ...(caidas && hay(caidas) ? [{ clave: 'alerta' as const, texto: 'Bajó más de 15%' }] : []),
    ],
    opcion: {
      ...base(), tooltip: tooltip(x.dinero), xAxis: ejeX(t.map(r => r.etiqueta)), yAxis: ejeY(x.corto),
      series: [
        { name: 'Este periodo', type: 'line', smooth: 0.35, showSymbol: false, data: cur, lineStyle: { width: 2.5, color: C.serie1 }, itemStyle: { color: C.serie1 } },
        ...(prev ? [{ name: x.nombreComp, type: 'line', smooth: 0.35, showSymbol: false, data: prev, lineStyle: { width: 1.6, type: 'dotted', color: C.compara }, itemStyle: { color: C.compara } }] : []),
        ...(caidas && hay(caidas) ? [alertas('Bajó más de 15%', caidas)] : []),
      ],
    },
  }
}

export function ingresosGastos(x: Ctx): Grafica {
  const u = unidadBarras(diasDelRango(x.rango))
  const t = tramos(x.rango, u)
  const ing = t.map(r => x.serie.suma('ingresos', r))
  const gas = t.map(r => x.serie.suma('gastos', r))
  const sobre = gas.map((g, i) => (g > ing[i] ? g : null))
  return {
    sub: `${u === 'mes' ? 'por mes' : u === 'semana' ? 'por semana' : 'por día'} · pasa el cursor para ver las cifras`,
    leyenda: [
      { clave: 'serie1', texto: 'Ingresos' }, { clave: 'gris1', texto: 'Gastos' },
      ...(hay(sobre) ? [{ clave: 'alerta' as const, texto: 'Gastos mayores que ingresos' }] : []),
    ],
    opcion: {
      ...base(), tooltip: tooltip(x.dinero), xAxis: ejeX(t.map(r => r.etiqueta)), yAxis: ejeY(x.corto),
      series: [
        { name: 'Ingresos', type: 'bar', data: ing, barMaxWidth: 28, barGap: '12%', itemStyle: { color: C.serie1, borderRadius: [4, 4, 0, 0] } },
        { name: 'Gastos', type: 'bar', data: gas, barMaxWidth: 28, itemStyle: { color: C.gris1, borderRadius: [4, 4, 0, 0] } },
        ...(hay(sobre) ? [alertas('Gastos mayores que ingresos', sobre, { symbolOffset: [0, -14] })] : []),
      ],
    },
  }
}

export function utilidad(x: Ctx): Grafica {
  const u = unidadBarras(diasDelRango(x.rango))
  const t = tramos(x.rango, u)
  const v = t.map(r => x.serie.utilidad(r))
  return {
    sub: `ingresos menos gastos, ${u === 'mes' ? 'por mes' : u === 'semana' ? 'por semana' : 'por día'}`,
    leyenda: [{ clave: 'serie2', texto: 'Ganancia' }, { clave: 'alerta', texto: 'Pérdida' }],
    opcion: {
      ...base(), tooltip: tooltip(x.dinero), xAxis: ejeX(t.map(r => r.etiqueta)), yAxis: ejeY(x.corto),
      series: [{
        name: 'Utilidad', type: 'bar', barMaxWidth: 34,
        data: v.map(n => ({ value: n, itemStyle: { color: n < 0 ? C.alerta : C.serie2, borderRadius: n < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0] } })),
        label: { show: t.length <= 14, position: 'top', ...eje(), color: C.ink, formatter: (p: any) => x.corto(p.value) },
      }],
    },
  }
}

export function gastosPorCuenta(x: Ctx): Grafica {
  const filas = [...x.datos.gastosPorCuenta].reverse()
  return {
    sub: 'total del periodo', leyenda: [],
    opcion: {
      ...base(), grid: { left: 8, right: 72, top: 6, bottom: 6, containLabel: true },
      tooltip: { ...tooltip(x.dinero), trigger: 'item' },
      xAxis: { type: 'value', show: false }, yAxis: ejeCategorias(filas.map(f => f.nombre)),
      series: [{ type: 'bar', name: 'Gasto', data: filas.map(f => f.total), barMaxWidth: 18, itemStyle: { color: C.serie2, borderRadius: [0, 4, 4, 0] }, label: etiquetaDerecha(x.corto) }],
    },
  }
}

export function antiguedad(x: Ctx): Grafica {
  const a = x.datos.aging.actual
  const tramosCxc = [
    { n: 'Al día', v: a.current, c: C.serie1 }, { n: '1 a 30 días', v: a.days_1_30, c: C.serie2 },
    { n: '31 a 60 días', v: a.days_31_60, c: C.gris1 }, { n: '61 a 90 días', v: a.days_61_90, c: C.gris2 },
    { n: 'Más de 90 días', v: a.over_90, c: C.alerta },
  ]
  return {
    sub: `al ${fechaCorta(x.rango.hasta)}`, leyenda: [],
    opcion: {
      ...base(), grid: { left: 8, right: 72, top: 6, bottom: 6, containLabel: true },
      tooltip: { ...tooltip(x.dinero), trigger: 'item' },
      xAxis: { type: 'value', show: false }, yAxis: ejeCategorias(tramosCxc.map(t => t.n), true),
      series: [{ type: 'bar', name: 'Saldo', barMaxWidth: 18, data: tramosCxc.map(t => ({ value: t.v, itemStyle: { color: t.c, borderRadius: [0, 4, 4, 0] } })), label: etiquetaDerecha(x.corto) }],
    },
  }
}

export function embudo(x: Ctx): Grafica {
  const e = x.datos.embudo
  const fac = e.facturado || 1
  const pasos = [
    { n: 'Facturado', v: e.facturado, c: C.serie1, t: colors.surface },
    { n: 'Cobrado', v: e.cobrado, c: C.serie2, t: colors.surface },
    { n: 'Depositado en banco', v: e.depositado, c: C.gris2, t: C.ink },
  ]
  return {
    sub: 'facturas del periodo', leyenda: [],
    opcion: {
      ...base(),
      tooltip: { ...tooltip(x.dinero), trigger: 'item', formatter: (p: any) => `${p.name}<br><b>${x.dinero(p.value)}</b> · ${Math.round(p.value / fac * 100)}%` },
      series: [{
        type: 'funnel', sort: 'none', left: '4%', width: '92%', top: 10, bottom: 10, gap: 4, minSize: '38%',
        label: { position: 'inside', fontSize: 13, fontFamily: FUENTE, formatter: (p: any) => `${p.name}\n${x.corto(p.value)} · ${Math.round(p.value / fac * 100)}%` },
        itemStyle: { borderWidth: 0 },
        data: pasos.map(s => ({ name: s.n, value: s.v, itemStyle: { color: s.c }, label: { color: s.t } })),
      }],
    },
  }
}

export function caja(x: Ctx): Grafica {
  const u = diasDelRango(x.rango) <= 120 ? 'dia' : 'semana'
  const t = tramos(x.rango, u)
  const cur = t.map(r => x.serie.caja(r.hasta))
  const off = x.comp ? diasDelRango({ desde: x.comp.desde, hasta: x.rango.desde }) - 1 : 0
  const prev = x.comp ? t.map(r => x.serie.caja(moverDias(r.hasta, -off))) : null
  const minimo = cajaMinima(x.serie, x.rango.hasta)
  const bajo = cur.map((v, i) => (v != null && minimo > 0 && v < minimo && (i === 0 || i % (u === 'dia' ? 7 : 2) === 0 || cur[i - 1] == null || (cur[i - 1] ?? 0) >= minimo) ? v : null))
  return {
    sub: u === 'semana' ? 'saldo al cierre de cada semana' : 'saldo al cierre de cada día',
    leyenda: [
      { clave: 'serie1', texto: 'Saldo' },
      ...(prev ? [{ clave: 'compara' as const, texto: x.nombreComp }] : []),
      ...(minimo > 0 ? [{ clave: 'guion' as const, texto: `Mínimo sugerido: un mes de gastos (${x.corto(minimo)})` }] : []),
      ...(hay(bajo) ? [{ clave: 'alerta' as const, texto: 'Abajo del mínimo' }] : []),
    ],
    opcion: {
      ...base(), tooltip: tooltip(x.dinero), xAxis: ejeX(t.map(r => r.etiqueta)), yAxis: ejeY(x.corto, { scale: true }),
      series: [
        {
          name: 'Saldo', type: 'line', smooth: 0.35, showSymbol: false, data: cur, lineStyle: { width: 2.5, color: C.serie1 }, itemStyle: { color: C.serie1 },
          ...(minimo > 0 ? { markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { type: 'dashed', color: C.muted, width: 1 }, data: [{ yAxis: minimo }] } } : {}),
        },
        ...(prev ? [{ name: x.nombreComp, type: 'line', smooth: 0.35, showSymbol: false, data: prev, lineStyle: { width: 1.6, type: 'dotted', color: C.compara }, itemStyle: { color: C.compara } }] : []),
        ...(hay(bajo) ? [alertas('Abajo del mínimo', bajo, { symbolSize: 9 })] : []),
      ],
    },
  }
}

export function presupuesto(x: Ctx, hoy: string): Grafica {
  const p = x.datos.presupuesto
  const esteAnio = Number(hoy.slice(0, 4)) === p.anio
  const ultimoMes = esteAnio ? Number(hoy.slice(5, 7)) - 1 : 11
  const real = p.ingresosMes.map((v, m) => (m <= ultimoMes ? v : null))
  const meses = p.meses
  const abajo = meses ? real.map((v, m) => {
    if (v == null) return null
    let meta = meses[m]
    if (esteAnio && m === ultimoMes) meta = meta * Number(hoy.slice(8, 10)) / new Date(p.anio, m + 1, 0).getDate()
    return meta > 0 && v < meta * 0.97 ? v : null
  }) : []
  return {
    sub: meses ? `ingresos de ${p.anio} por mes · ${p.nombre}` : `ingresos de ${p.anio} por mes · no hay presupuesto activo para este año`,
    leyenda: [
      { clave: 'serie2', texto: 'Real' },
      ...(meses ? [{ clave: 'linea' as const, texto: 'Presupuesto' }] : []),
      ...(hay(abajo) ? [{ clave: 'alerta' as const, texto: 'Abajo del presupuesto' }] : []),
    ],
    opcion: {
      ...base(), tooltip: tooltip(x.dinero), xAxis: ejeX(Array.from({ length: 12 }, (_, m) => nombreMes(m))), yAxis: ejeY(x.corto),
      series: [
        { name: 'Real', type: 'bar', data: real, barMaxWidth: 26, itemStyle: { color: C.serie2, borderRadius: [4, 4, 0, 0] } },
        ...(meses ? [{ name: 'Presupuesto', type: 'line', step: 'middle', data: meses, showSymbol: false, lineStyle: { color: C.ink, width: 1.5 }, itemStyle: { color: C.ink } }] : []),
        ...(hay(abajo) ? [alertas('Abajo del presupuesto', abajo, { symbolOffset: [0, -12] })] : []),
      ],
    },
  }
}

const DIAS_SEMANA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']

export function calor(x: Ctx): Grafica {
  const fin = x.rango.hasta
  const lunes = lunesDe(fin)
  const semanas: string[] = []
  const data: Array<[number, number, number]> = []
  for (let w = 11; w >= 0; w--) {
    const ini = moverDias(lunes, -7 * w)
    semanas.push(fechaCorta(ini))
    for (let k = 0; k < 7; k++) {
      const f = moverDias(ini, k)
      if (f <= fin) data.push([semanas.length - 1, k, x.serie.dia(f)?.ventas ?? 0])
    }
  }
  const max = Math.max(1, ...data.map(d => d[2]))
  const paso = max / 6
  return {
    sub: `ventas de las últimas 12 semanas hasta el ${fechaCorta(fin)}`,
    leyenda: C.calor.map((_, i) => ({ clave: `calor${i}` as const, texto: i === 0 ? 'menos' : i === 5 ? 'más' : '' })),
    opcion: {
      ...base(), grid: { left: 8, right: 8, top: 6, bottom: 6, containLabel: true },
      tooltip: { ...tooltip(x.dinero), trigger: 'item', formatter: (p: any) => `Semana del ${semanas[p.value[0]]}, ${DIAS_SEMANA[p.value[1]]}<br><b>${x.dinero(p.value[2])}</b>` },
      xAxis: { type: 'category', data: semanas, axisLabel: { ...eje(), hideOverlap: true }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: 'category', data: DIAS_SEMANA, inverse: true, axisLabel: eje(), axisLine: { show: false }, axisTick: { show: false } },
      visualMap: { show: false, type: 'piecewise', dimension: 2, pieces: C.calor.map((color, i) => ({ min: i * paso, max: i === 5 ? Number.MAX_VALUE : (i + 1) * paso, color })) },
      series: [{ type: 'heatmap', data, itemStyle: { borderColor: colors.surface, borderWidth: 3, borderRadius: 6 }, emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1 } } }],
    },
  }
}

export function clientesTop(x: Ctx): Grafica {
  const filas = [...x.datos.clientes].filter(c => c.facturado > 0).slice(0, 7).reverse()
  return {
    sub: 'facturado en el periodo', leyenda: [],
    opcion: {
      ...base(), grid: { left: 8, right: 72, top: 6, bottom: 6, containLabel: true },
      tooltip: { ...tooltip(x.dinero), trigger: 'item' },
      xAxis: { type: 'value', show: false }, yAxis: ejeCategorias(filas.map(f => (f.nombre.length > 28 ? `${f.nombre.slice(0, 26)}…` : f.nombre))),
      series: [{ type: 'bar', name: 'Facturado', data: filas.map(f => f.facturado), barMaxWidth: 18, itemStyle: { color: C.serie1, borderRadius: [0, 4, 4, 0] }, label: etiquetaDerecha(x.corto) }],
    },
  }
}
