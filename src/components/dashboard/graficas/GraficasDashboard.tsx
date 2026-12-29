/**
 * Pestaña «Gráficas» del Dashboard: tablero tipo Power BI con un solo filtro de
 * fechas (rango + comparar con) que manda en toda la página, tarjetas de periodo
 * fijas, indicadores, gráficas y la tabla de clientes con saldo.
 *
 * Cada tarjeta se puede cambiar de tamaño, mover, ocultar y expandir desde su
 * control de arriba a la izquierda; la preferencia se guarda por usuario.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactECharts from 'echarts-for-react'
import { Button, DatePicker, Dropdown, Empty, Modal, Select, Spin } from 'antd'
import { InfoCircleOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { getDashboardGraficas, type DashboardGraficasData, type ClienteGraficas } from '../../../api/reportes'
import { useAuthStore } from '../../../store/authStore'
import { useCompanyStore } from '../../../store/companyStore'
import TablaDatos, { type ColumnaDatos } from '../../TablaDatos/TablaDatos'
import TarjetaPanel from './TarjetaPanel'
import { C } from './colores'
import {
  PRESET_INICIAL, etiquetaPreset, gruposPresets, diasDelRango, fechaCorta, fechaLarga, rangoComparacion, rangoDePreset,
  tramos, unidadLinea, type Comparar, type Preset,
} from './fechas'
import { METAS, Serie, cajaMinima, diasDeCobro, gastosCrecenMasQueVentas, metaDelPeriodo, variacion } from './metricas'
import * as G from './opciones'
import { cargarPrefs, clavePrefs, guardarPrefs, type PrefsGraficas, type Tamano } from './preferencias'
import { colors } from '../../../styles/theme'

const KPIS: Array<[string, string]> = [
  ['k-ventas', 'Ventas'], ['k-gastos', 'Gastos'], ['k-utilidad', 'Utilidad neta'], ['k-margen', 'Margen neto'],
  ['k-cobrado', 'Cobrado'], ['k-caja', 'Caja y bancos'], ['k-cxc', 'Por cobrar'], ['k-dias', 'Días promedio de cobro'],
]
const GRAFICAS: Array<[string, string, Tamano]> = [
  ['g-ventas', 'Ventas', 'L'], ['g-ingresos-gastos', 'Ingresos y gastos', 'M'], ['g-utilidad', 'Utilidad neta', 'M'],
  ['g-gastos', 'Gastos por cuenta', 'S'], ['g-antiguedad', 'Antigüedad de cuentas por cobrar', 'S'], ['g-embudo', 'De la factura al banco', 'S'],
  ['g-caja', 'Saldo de caja y bancos', 'M'], ['g-presupuesto', 'Ingresos contra presupuesto', 'M'],
  ['g-calor', 'Ventas por día de la semana', 'M'], ['g-clientes', 'Clientes que más compran', 'M'],
]
const SPAN: Record<Tamano, number> = { S: 4, M: 6, L: 12 }

const base = (): PrefsGraficas => ({
  preset: PRESET_INICIAL, desde: '', hasta: '', comparar: 'anterior',
  ordenKpi: KPIS.map(k => k[0]), ordenGraficas: GRAFICAS.map(g => g[0]),
  tamano: Object.fromEntries([...KPIS.map(k => [k[0], 'M']), ...GRAFICAS.map(g => [g[0], g[2]])]) as Record<string, Tamano>,
  ocultas: {},
  tabla: { visibles: null, anchos: {}, orden: ['facturado', -1] },
})

function useAncho() {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const f = () => setW(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return w
}

export default function GraficasDashboard() {
  const usuario = useAuthStore(s => s.user?.id)
  const empresa = useCompanyStore(s => s.activeCompany)
  const clave = clavePrefs(usuario, empresa?.id)
  const [prefs, setPrefsState] = useState<PrefsGraficas>(() => cargarPrefs(clave, base()))
  useEffect(() => { setPrefsState(cargarPrefs(clave, base())) }, [clave])
  const setPrefs = useCallback((f: (p: PrefsGraficas) => PrefsGraficas) => {
    setPrefsState(prev => { const n = f(prev); guardarPrefs(clave, n); return n })
  }, [clave])

  const hoy = dayjs().format('YYYY-MM-DD')
  const rango = useMemo(() => rangoDePreset(prefs.preset, hoy, { desde: prefs.desde, hasta: prefs.hasta }), [prefs.preset, prefs.desde, prefs.hasta, hoy])
  const comp = useMemo(() => rangoComparacion(rango, prefs.comparar), [rango, prefs.comparar])
  const nombreComp = prefs.comparar === 'anioPasado' ? 'año pasado' : 'periodo anterior'

  const [datos, setDatos] = useState<DashboardGraficasData | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => {
    let vivo = true
    setCargando(true)
    setError(false)
    getDashboardGraficas({ fromDate: rango.desde, toDate: rango.hasta, compFrom: comp?.desde, compTo: comp?.hasta })
      .then(d => { if (vivo) setDatos(d) })
      .catch(() => { if (vivo) { setDatos(null); setError(true) } })
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [rango.desde, rango.hasta, comp?.desde, comp?.hasta, empresa?.id])

  const moneda = datos?.moneda ?? 'GTQ'
  const simbolo = moneda === 'GTQ' ? 'Q' : moneda === 'USD' ? '$' : moneda
  const dinero = useCallback((n: number) => `${n < 0 ? '-' : ''}${simbolo} ${Math.abs(Math.round(n)).toLocaleString('es-GT')}`, [simbolo])
  const corto = useCallback((n: number) => {
    const a = Math.abs(n), s = n < 0 ? '-' : ''
    if (a >= 1e6) return `${s}${simbolo}${(a / 1e6).toFixed(2)}M`
    if (a >= 1e4) return `${s}${simbolo}${Math.round(a / 1e3)}K`
    if (a >= 1e3) return `${s}${simbolo}${(a / 1e3).toFixed(1)}K`
    return `${s}${simbolo}${Math.round(a)}`
  }, [simbolo])

  const serie = useMemo(() => new Serie(datos?.dias ?? []), [datos])
  const ctx: G.Ctx | null = datos ? { datos, serie, rango, comp, nombreComp, dinero, corto } : null

  const [arrastrando, setArrastrando] = useState<string | null>(null)
  const [expandida, setExpandida] = useState<string | null>(null)
  const ancho = useAncho()

  const reordenar = (lista: 'ordenKpi' | 'ordenGraficas', id: string, sobre: string | null, despues: boolean) => {
    setPrefs(p => {
      const orden = p[lista].filter(x => x !== id)
      const i = sobre ? orden.indexOf(sobre) : -1
      if (i < 0) return p
      orden.splice(despues ? i + 1 : i, 0, id)
      return p[lista].join() === orden.join() ? p : { ...p, [lista]: orden }
    })
  }
  const mover = (lista: 'ordenKpi' | 'ordenGraficas', id: string, dir: -1 | 1) => {
    setPrefs(p => {
      const visibles = p[lista].filter(x => !p.ocultas[x])
      const j = visibles.indexOf(id) + dir
      if (j < 0 || j >= visibles.length) return p
      const orden = p[lista].filter(x => x !== id)
      const ref = orden.indexOf(visibles[j])
      orden.splice(dir < 0 ? ref : ref + 1, 0, id)
      return { ...p, [lista]: orden }
    })
  }
  const panel = (lista: 'ordenKpi' | 'ordenGraficas', id: string, titulo: string) => ({
    id, titulo,
    tamano: prefs.tamano[id] ?? 'M',
    onTamano: (t: Tamano) => setPrefs(p => ({ ...p, tamano: { ...p.tamano, [id]: t } })),
    onMover: (dir: -1 | 1) => mover(lista, id, dir),
    onOcultar: () => setPrefs(p => ({ ...p, ocultas: { ...p.ocultas, [id]: true } })),
    onArrastre: (a: string, sobre: string | null, despues: boolean) => {
      if ((lista === 'ordenKpi') === a.startsWith('k-')) reordenar(lista, a, sobre, despues)
    },
    arrastrando, setArrastrando,
  })

  // ── Filtro de fechas ──────────────────────────────────────────────────────
  const [abierto, setAbierto] = useState(false)
  const [personal, setPersonal] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null)
  const elegir = (p: Preset) => { setPrefs(x => ({ ...x, preset: p })); setAbierto(false) }
  const panelFechas = (
    <div style={{ background: colors.surface, borderRadius: 14, boxShadow: '0 10px 30px rgba(0,0,0,.12)', padding: 10, width: 'min(620px, calc(100vw - 32px))' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 4 }}>
        {gruposPresets(hoy).map(g => (
          <div key={g.titulo} style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 13, color: C.muted, padding: '6px 10px 4px' }}>{g.titulo}</div>
            {g.presets.map(p => (
              <button
                key={p.id} type="button" onClick={() => elegir(p.id)} aria-pressed={prefs.preset === p.id}
                style={{
                  textAlign: 'left', border: 0, borderRadius: 9, padding: '7px 10px', minHeight: 36, cursor: 'pointer', fontSize: 14,
                  background: prefs.preset === p.id ? C.panel : 'transparent', fontWeight: prefs.preset === p.id ? 600 : 400,
                  boxShadow: prefs.preset === p.id ? `inset 3px 0 0 ${C.serie2}` : 'none', color: C.ink,
                }}
              >{p.label}</button>
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderTop: `1px solid ${C.grid}`, marginTop: 6, padding: '10px 6px 4px' }}>
        <span style={{ fontSize: 14 }}>Personalizado</span>
        <DatePicker.RangePicker
          value={personal ?? (prefs.preset === 'personalizado' ? [dayjs(rango.desde), dayjs(rango.hasta)] : null)}
          onChange={v => setPersonal(v && v[0] && v[1] ? [v[0], v[1]] : null)}
          format="DD/MM/YYYY" allowClear={false}
          disabledDate={x => x.isAfter(dayjs(), 'day')}
        />
        <Button
          type="primary" disabled={!personal}
          onClick={() => {
            if (!personal) return
            setPrefs(x => ({ ...x, preset: 'personalizado', desde: personal[0].format('YYYY-MM-DD'), hasta: personal[1].format('YYYY-MM-DD') }))
            setAbierto(false)
          }}
        >Aplicar</Button>
      </div>
    </div>
  )

  // ── Indicadores ───────────────────────────────────────────────────────────
  const kpi = (id: string) => {
    if (!datos) return null
    const s = serie
    const vV = s.suma('ventas', rango), vP = comp ? s.suma('ventas', comp) : null
    const gV = s.suma('gastos', rango), gP = comp ? s.suma('gastos', comp) : null
    const iV = s.suma('ingresos', rango), iP = comp ? s.suma('ingresos', comp) : null
    const uV = iV - gV, uP = comp && iP != null && gP != null ? iP - gP : null
    const cxc = datos.aging.actual.total
    const dias = diasDeCobro(s, cxc, rango.hasta)
    const diasP = comp && datos.aging.comparacion != null ? diasDeCobro(s, datos.aging.comparacion, comp.hasta) : null
    const minimo = cajaMinima(s, rango.hasta)
    const cajaV = s.caja(rango.hasta) ?? 0
    const cajaP = comp ? s.caja(comp.hasta) : null
    const margen = iV ? (uV / iV) * 100 : null
    const margenP = comp && iP ? ((uP ?? 0) / iP) * 100 : null
    const meta = metaDelPeriodo(datos.presupuesto, rango)

    const delta = (a: number, b: number | null, sube: boolean) => {
      if (!comp) return null
      const v = variacion(a, b)
      if (v == null) return <div style={estilos.dl}>Sin datos para comparar</div>
      return (
        <div style={estilos.dl}>
          <b style={{ fontWeight: 500, color: v < 0 && sube ? C.alerta : C.ink }}>{v >= 0 ? '▲' : '▼'} {Math.abs(v * 100).toFixed(1)}%</b>
          {' '}contra {nombreComp} · {corto(b ?? 0)}
        </div>
      )
    }
    const deltaPuntos = (a: number | null, b: number | null, unidad: string, sube: boolean) => {
      if (!comp || a == null || b == null) return comp ? <div style={estilos.dl}>Sin datos para comparar</div> : null
      const dlt = a - b
      return (
        <div style={estilos.dl}>
          <b style={{ fontWeight: 500, color: dlt < 0 && sube ? C.alerta : C.ink }}>{dlt >= 0 ? '▲' : '▼'} {unidad === 'pts' ? Math.abs(dlt).toFixed(1) : Math.abs(Math.round(dlt))} {unidad}</b>
          {' '}contra {nombreComp}
        </div>
      )
    }
    const alerta = (t: string) => <div style={estilos.al}><i style={{ ...estilos.punto, background: C.alerta }} />{t}</div>
    const cumplida = <div style={estilos.al}><i style={{ ...estilos.punto, background: C.ok }} />Meta cumplida</div>

    const map: Record<string, { valor: string; neg?: boolean; extra: React.ReactNode; chispa?: 'ventas' | 'cobros' | 'caja' }> = {
      'k-ventas': {
        valor: dinero(vV), chispa: 'ventas',
        extra: <>{delta(vV, vP, true)}{meta != null && <div style={estilos.dl}>Meta del presupuesto: {corto(meta)}</div>}{meta != null && vV >= meta && cumplida}</>,
      },
      'k-gastos': {
        valor: dinero(gV),
        extra: <>{delta(gV, gP, false)}{gastosCrecenMasQueVentas(gV, gP, vV, vP) && alerta('Crecen más rápido que las ventas')}</>,
      },
      'k-utilidad': { valor: dinero(uV), neg: uV < 0, extra: delta(uV, uP, true) },
      'k-margen': {
        valor: margen == null ? '—' : `${margen.toFixed(1)}%`, neg: (margen ?? 0) < 0,
        extra: <>{deltaPuntos(margen, margenP, 'pts', true)}{margen != null && (margen >= METAS.margenNeto ? cumplida : alerta(`Abajo de la meta del ${METAS.margenNeto}%`))}</>,
      },
      'k-cobrado': { valor: dinero(s.suma('cobros', rango)), chispa: 'cobros', extra: delta(s.suma('cobros', rango), comp ? s.suma('cobros', comp) : null, true) },
      'k-caja': {
        valor: dinero(cajaV), neg: cajaV < 0, chispa: 'caja',
        extra: <>{delta(cajaV, cajaP, true)}{minimo > 0 && cajaV < minimo ? alerta(`Abajo del mínimo sugerido de ${corto(minimo)}`) : <div style={estilos.dl}>al {fechaCorta(rango.hasta)}</div>}</>,
      },
      'k-cxc': {
        valor: dinero(cxc),
        extra: <>{delta(cxc, datos.aging.comparacion, false)}{datos.aging.actual.over_90 > 0 && alerta(`Más de 90 días: ${corto(datos.aging.actual.over_90)}`)}</>,
      },
      'k-dias': {
        valor: dias == null ? '—' : `${Math.round(dias)} días`,
        extra: <>{deltaPuntos(dias, diasP, 'días', false)}{dias != null && dias > METAS.diasCobro ? alerta(`Arriba de la meta de ${METAS.diasCobro} días`) : <div style={estilos.dl}>Meta: {METAS.diasCobro} días o menos</div>}</>,
      },
    }
    return map[id]
  }

  const chispa = (campo: 'ventas' | 'cobros' | 'caja') => {
    const t = tramos(rango, unidadLinea(diasDelRango(rango)))
    const data = t.map(r => (campo === 'caja' ? serie.caja(r.hasta) : serie.suma(campo, r)))
    return {
      animation: false, grid: { left: 0, right: 0, top: 4, bottom: 2 },
      xAxis: { type: 'category', show: false, data: t.map(r => r.etiqueta) }, yAxis: { type: 'value', show: false, scale: true },
      tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (v == null ? '' : dinero(Number(v))) },
      series: [{ type: 'line', smooth: 0.4, showSymbol: false, data, lineStyle: { width: 2, color: C.serie2 }, itemStyle: { color: C.serie2 } }],
    }
  }

  // ── Gráficas ──────────────────────────────────────────────────────────────
  const grafica = (id: string): G.Grafica | null => {
    if (!ctx) return null
    switch (id) {
      case 'g-ventas': return G.ventas(ctx)
      case 'g-ingresos-gastos': return G.ingresosGastos(ctx)
      case 'g-utilidad': return G.utilidad(ctx)
      case 'g-gastos': return G.gastosPorCuenta(ctx)
      case 'g-antiguedad': return G.antiguedad(ctx)
      case 'g-embudo': return G.embudo(ctx)
      case 'g-caja': return G.caja(ctx)
      case 'g-presupuesto': return G.presupuesto(ctx, hoy)
      case 'g-calor': return G.calor(ctx)
      case 'g-clientes': return G.clientesTop(ctx)
      default: return null
    }
  }

  const leyenda = (l: G.Leyenda[]) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 13, color: C.muted, marginTop: 2 }}>
      {l.map((x, i) => {
        const marca: React.CSSProperties = { display: 'inline-block', width: 10, height: 10, borderRadius: 3, marginRight: 6, verticalAlign: -1 }
        if (x.clave === 'compara') Object.assign(marca, { height: 0, width: 16, borderRadius: 0, borderTop: `2px dotted ${C.compara}`, verticalAlign: 3 })
        else if (x.clave === 'guion') Object.assign(marca, { height: 0, width: 16, borderRadius: 0, borderTop: `1.5px dashed ${C.muted}`, verticalAlign: 3 })
        else if (x.clave === 'linea') Object.assign(marca, { height: 2, width: 16, borderRadius: 0, background: C.ink, verticalAlign: 3 })
        else if (x.clave === 'alerta') Object.assign(marca, { background: C.alerta, borderRadius: '50%' })
        else if (x.clave.startsWith('calor')) marca.background = C.calor[Number(x.clave.slice(5))]
        else marca.background = (C as any)[x.clave]
        return <span key={i}><i style={marca} />{x.texto}</span>
      })}
    </div>
  )

  // ── Tabla ────────────────────────────────────────────────────────────────
  const columnas: ColumnaDatos<ClienteGraficas>[] = [
    { key: 'nombre', titulo: 'Cliente', ancho: 240, texto: c => c.nombre ?? '—', fija: true },
    { key: 'facturado', titulo: 'Facturado', ancho: 140, alinear: 'right', texto: c => dinero(c.facturado), valor: c => c.facturado },
    { key: 'cobrado', titulo: 'Cobrado', ancho: 140, alinear: 'right', texto: c => dinero(c.cobrado), valor: c => c.cobrado },
    { key: 'pct', titulo: '% cobrado', ancho: 110, alinear: 'right', texto: c => (c.facturado ? `${((c.cobrado / c.facturado) * 100).toFixed(1)}%` : '—'), valor: c => (c.facturado ? c.cobrado / c.facturado : null) },
    { key: 'saldo', titulo: 'Saldo', ancho: 130, alinear: 'right', texto: c => dinero(c.saldo), valor: c => c.saldo },
    { key: 'vencido', titulo: 'Vencido', ancho: 140, alinear: 'right', texto: c => dinero(c.vencido), valor: c => c.vencido, alerta: c => c.mas90 > 0 || ((c.diasCobro ?? 0) > METAS.diasCobro && c.vencido > 0) },
    { key: 'mas90', titulo: 'Más de 90 días', ancho: 140, alinear: 'right', texto: c => dinero(c.mas90), valor: c => c.mas90 },
    { key: 'dias', titulo: 'Días promedio de cobro', ancho: 190, alinear: 'right', texto: c => (c.diasCobro == null ? '—' : String(c.diasCobro)), valor: c => c.diasCobro, alerta: c => (c.diasCobro ?? 0) > METAS.diasCobro },
    { key: 'ultimo', titulo: 'Último pago', ancho: 130, texto: c => (c.ultimoPago ? fechaLarga(c.ultimoPago) : '—'), valor: c => c.ultimoPago },
  ]

  // ── Render ───────────────────────────────────────────────────────────────
  const ocultas = Object.keys(prefs.ocultas).filter(k => prefs.ocultas[k])
  const nombre = (id: string) => (KPIS.find(k => k[0] === id) ?? GRAFICAS.find(g => g[0] === id) ?? [id, id])[1]
  const angosto = ancho < 1000
  const periodo = (p: Preset, titulo: string) => {
    const r = rangoDePreset(p, hoy)
    const ventasP = serie.suma('ventas', r), gastosP = serie.suma('gastos', r), util = serie.utilidad(r)
    const activo = prefs.preset === p
    return (
      <button
        key={p} type="button" aria-pressed={activo} onClick={() => elegir(p)}
        style={{ background: colors.surface, border: `1px solid ${activo ? C.fuerte : C.line}`, boxShadow: activo ? `inset 0 0 0 1px ${C.fuerte}` : 'none', borderRadius: 12, padding: '14px 16px', textAlign: 'left', cursor: 'pointer', width: '100%' }}
      >
        <div style={{ fontSize: 14, fontWeight: 500, color: C.ink }}>{titulo}</div>
        <div style={{ color: C.muted, fontSize: 13 }}>{r.desde === r.hasta ? fechaLarga(r.desde) : `${fechaCorta(r.desde)} al ${fechaLarga(r.hasta)}`}</div>
        <div style={{ fontSize: 26, fontWeight: 500, margin: '6px 0 4px', lineHeight: 1.1, color: C.ink }}>{dinero(ventasP)}</div>
        <div style={{ color: C.muted, fontSize: 13 }}>Ventas</div>
        <dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '2px 10px', margin: '8px 0 0', fontSize: 13, borderTop: `1px solid ${C.grid}`, paddingTop: 8 }}>
          <dt style={{ color: C.muted }}>Gastos</dt><dd style={{ margin: 0, textAlign: 'right' }}>{dinero(gastosP)}</dd>
          <dt style={{ color: C.muted }}>Utilidad</dt><dd style={{ margin: 0, textAlign: 'right', color: util < 0 ? C.alerta : C.ink }}>{dinero(util)}</dd>
          <dt style={{ color: C.muted }}>Cobrado</dt><dd style={{ margin: 0, textAlign: 'right' }}>{dinero(serie.suma('cobros', r))}</dd>
        </dl>
      </button>
    )
  }

  const gExp = expandida ? grafica(expandida) : null

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <Dropdown open={abierto} onOpenChange={setAbierto} trigger={['click']} popupRender={() => panelFechas}>
          <button type="button" style={estilos.control} aria-haspopup="true">
            <span style={{ color: C.muted }}>Fechas</span>
            <b style={{ fontWeight: 500 }}>{etiquetaPreset(prefs.preset, hoy)} · {fechaCorta(rango.desde)} al {fechaLarga(rango.hasta)}</b>
          </button>
        </Dropdown>
        <label style={estilos.control}>
          <span style={{ color: C.muted }}>Comparar con</span>
          <Select<Comparar>
            variant="borderless" value={prefs.comparar} style={{ minWidth: 210 }}
            onChange={v => setPrefs(p => ({ ...p, comparar: v }))}
            options={[{ value: 'anterior', label: 'Periodo anterior' }, { value: 'anioPasado', label: 'Mismo periodo del año pasado' }, { value: 'ninguno', label: 'Sin comparar' }]}
          />
        </label>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: C.muted, fontSize: 13 }}>
          <InfoCircleOutlined />
          {comp ? `Compara con ${fechaCorta(comp.desde)} al ${fechaLarga(comp.hasta)}. ` : ''}Incluye partidas contabilizadas; las facturas en borrador no cuentan.
        </span>
        <span style={{ flex: 1 }} />
        {ocultas.length > 0 && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                ...ocultas.map(id => ({ key: id, label: `Mostrar «${nombre(id)}»` })),
                { type: 'divider' as const }, { key: '__todas', label: 'Mostrar todas' },
              ],
              onClick: ({ key }) => setPrefs(p => ({ ...p, ocultas: key === '__todas' ? {} : { ...p.ocultas, [key]: false } })),
            }}
          ><Button>Tarjetas ocultas ({ocultas.length})</Button></Dropdown>
        )}
        <Button onClick={() => setPrefs(p => ({ ...base(), preset: p.preset, desde: p.desde, hasta: p.hasta, comparar: p.comparar }))}>Restablecer diseño</Button>
      </div>

      {cargando && !datos ? (
        <div style={{ display: 'grid', placeItems: 'center', minHeight: 320 }}><Spin size="large" /></div>
      ) : error || !datos ? (
        <Empty description="No se pudieron cargar las gráficas. Intenta de nuevo en un momento." style={{ padding: 48 }} />
      ) : (
        <Spin spinning={cargando}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))', gap: 12, marginBottom: 12 }}>
            {periodo('hoy', 'Hoy')}{periodo('ayer', 'Ayer')}{periodo('mes', 'Este mes')}{periodo('mesPasado', 'Mes pasado')}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))', gap: 12, marginBottom: 12 }}>
            {prefs.ordenKpi.filter(id => !prefs.ocultas[id]).map(id => {
              const k = kpi(id)
              if (!k) return null
              const t = prefs.tamano[id] ?? 'M'
              return (
                <TarjetaPanel key={id} {...panel('ordenKpi', id, nombre(id))} style={{ gridColumn: t === 'L' && !angosto ? 'span 2' : undefined }}>
                  <div style={{ fontSize: t === 'S' ? 24 : 30, fontWeight: 500, lineHeight: 1.15, margin: '4px 0 2px', color: k.neg ? C.alerta : C.ink, letterSpacing: '-0.01em' }}>{k.valor}</div>
                  {k.extra}
                  {k.chispa && t !== 'S' && <ReactECharts option={chispa(k.chispa)} style={{ height: t === 'L' ? 70 : 46, marginTop: 8 }} notMerge opts={{ renderer: 'svg' }} />}
                </TarjetaPanel>
              )
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 12 }}>
            {prefs.ordenGraficas.filter(id => !prefs.ocultas[id]).map(id => {
              const g = grafica(id)
              if (!g) return null
              const t = prefs.tamano[id] ?? 'M'
              return (
                <TarjetaPanel
                  key={id} {...panel('ordenGraficas', id, nombre(id))} sub={g.sub}
                  onExpandir={() => setExpandida(id)}
                  style={{ gridColumn: `span ${angosto ? 12 : SPAN[t]}` }}
                >
                  <ReactECharts option={g.opcion} notMerge style={{ height: t === 'L' ? 320 : 280, width: '100%' }} />
                  {g.leyenda.length > 0 && leyenda(g.leyenda)}
                </TarjetaPanel>
              )
            })}
          </div>

          <div style={{ background: colors.surface, border: `1px solid ${C.line}`, borderRadius: 12, padding: '14px 16px 12px', marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500, flex: 1 }}>Clientes con saldo</h3>
              <small style={{ color: C.muted, fontSize: 13 }}>{datos.clientes.length} clientes · {fechaCorta(rango.desde)} al {fechaLarga(rango.hasta)}</small>
            </div>
            <TablaDatos
              columnas={columnas} filas={datos.clientes} claveFila={c => String(c.clienteId)}
              prefs={prefs.tabla} onPrefs={t => setPrefs(p => ({ ...p, tabla: t }))}
              vacio="No hay clientes con movimiento ni saldo en el periodo"
            />
          </div>
        </Spin>
      )}

      <Modal open={!!gExp} onCancel={() => setExpandida(null)} footer={null} width={1100} title={expandida ? nombre(expandida) : ''} destroyOnHidden>
        {gExp && (
          <>
            <ReactECharts option={gExp.opcion} notMerge style={{ height: 'min(62vh, 520px)', width: '100%' }} />
            {gExp.leyenda.length > 0 && leyenda(gExp.leyenda)}
          </>
        )}
      </Modal>
    </div>
  )
}

const estilos = {
  control: {
    display: 'inline-flex', alignItems: 'center', gap: 8, background: colors.surface, border: `1px solid ${C.line}`,
    borderRadius: 12, padding: '0 12px', minHeight: 44, fontSize: 14, cursor: 'pointer', color: C.ink,
  } as React.CSSProperties,
  dl: { fontSize: 13, color: C.muted } as React.CSSProperties,
  al: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.ink, marginTop: 2 } as React.CSSProperties,
  punto: { width: 8, height: 8, borderRadius: '50%', display: 'inline-block', flex: 'none' } as React.CSSProperties,
}

