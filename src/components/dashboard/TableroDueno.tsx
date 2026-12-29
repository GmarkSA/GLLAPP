import { useState, useEffect, useMemo, useCallback } from 'react'
import { Spin, Empty, Tooltip, Typography, Select } from 'antd'
import { ArrowRightOutlined, InfoCircleOutlined, ReloadOutlined, DownloadOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { useCompanyStore } from '../../store/companyStore'
import {
  getExecutiveDashboard,
  type ExecutiveDashboardData,
  type ExecutiveAgingSection,
  type ExecutiveAgingRow,
  type RatioItem,
} from '../../api/reportes'
import { colors } from '../../styles/theme'
import { C } from './graficas/colores'

const { Text } = Typography

// ── Tipos y período ───────────────────────────────────────────────────────────
const PERIODOS = ['Q1', 'Q2', 'Q3', 'Q4', 'Año'] as const
type Periodo = typeof PERIODOS[number]
const leerSesion = (k: string): string | null => { try { return sessionStorage.getItem(k) } catch { return null } }
const guardarSesion = (k: string, v: string) => { try { sessionStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Trimestre actual (1..4) según la fecha del sistema */
function trimestreActual(): Periodo {
  const m = dayjs().month() // 0..11
  return (['Q1', 'Q1', 'Q1', 'Q2', 'Q2', 'Q2', 'Q3', 'Q3', 'Q3', 'Q4', 'Q4', 'Q4'][m]) as Periodo
}

// El período representa el cierre acumulado: flujos del 01-ene al fin del trimestre
// (convención de Estado de Resultados en Guatemala) y balances al corte (fin del trimestre).
function rangoDePeriodo(periodo: Periodo, anio: number): { from: string; to: string; etiqueta: string } {
  const finMes: Record<Periodo, number> = { Q1: 2, Q2: 5, Q3: 8, Q4: 11, 'Año': 11 } // mes final (0-based)
  const mf   = finMes[periodo]
  const from = `${anio}-01-01`
  const to   = dayjs(`${anio}-${String(mf + 1).padStart(2, '0')}-01`).endOf('month').format('YYYY-MM-DD')
  const etiqueta = periodo === 'Año'
    ? `Año completo ${anio} — ene a dic`
    : `Al cierre de ${periodo} ${anio} — ene a ${MESES_CORTOS[mf]}`
  return { from, to, etiqueta }
}

// ── Formato ───────────────────────────────────────────────────────────────────
function moneyC(n: number, cur = 'GTQ'): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(n)
  const simbolo = cur === 'GTQ' ? 'Q' : '$'
  if (abs >= 1_000_000) return `${sign}${simbolo} ${(abs / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000)     return `${sign}${simbolo} ${Math.round(abs / 1_000)}K`
  return `${sign}${simbolo} ${abs.toFixed(0)}`
}
function moneyFull(n: number, cur = 'GTQ'): string {
  return `${cur === 'GTQ' ? 'Q' : '$'} ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
}
const pct1 = (n: number): string => `${(Number(n) || 0).toFixed(1)}%`

// ── Semáforo ──────────────────────────────────────────────────────────────────
type Nivel = 'critico' | 'atencion' | 'saludable' | 'neutro'
// Estilo «neutra»: el estado va en un círculo de color con el texto en negro;
// rojo solo para lo que pide atención. Sin cafés ni rojos oscuros.
const COLOR_TXT: Record<Nivel, string>  = { critico: colors.danger, atencion: colors.accent, saludable: colors.success, neutro: colors.muted2 }
const COLOR_BAR: Record<Nivel, string>  = { critico: colors.danger, atencion: colors.accent, saludable: colors.success, neutro: colors.borderStrong }
const ETIQUETA_NIVEL: Record<Nivel, string> = { critico: 'Crítico', atencion: 'Atención', saludable: 'Saludable', neutro: 'Sin datos' }
const GRIS = colors.muted
const PANEL = colors.neutralSoft
const CIAN_TEXTO = colors.actionText

function Punto({ color, size = 8 }: { color: string; size?: number }) {
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: color, display: 'inline-block', flex: 'none' }} />
}
// Morosidad (CxC/CxP): <30 saludable, 30-60 atención, >60 crítico
const nivelMorosidad = (pct: number): Nivel => pct > 60 ? 'critico' : pct >= 30 ? 'atencion' : 'saludable'
// Liquidez: ≥1.5 saludable, 1-1.5 atención, <1 crítico
const nivelLiquidez  = (v: number): Nivel => v >= 1.5 ? 'saludable' : v >= 1 ? 'atencion' : 'critico'
// Margen: ≥5 saludable, 0-5 atención, <0 crítico
const nivelMargen    = (v: number): Nivel => v >= 5 ? 'saludable' : v >= 0 ? 'atencion' : 'critico'
// ROA: ≥5 saludable, 0-5 atención, <0 crítico
const nivelRoa       = (v: number): Nivel => v >= 5 ? 'saludable' : v >= 0 ? 'atencion' : 'critico'
// Apalancamiento CxP/CxC: <0.8 saludable, 0.8-1 atención, >1 crítico
const nivelApalanca  = (v: number): Nivel => v > 1 ? 'critico' : v >= 0.8 ? 'atencion' : 'saludable'

function nombreEntidad(row: ExecutiveAgingRow, kind: 'ar' | 'ap'): string {
  const n = kind === 'ar' ? (row.customer_name || 'Cliente') : (row.vendor_name || 'Proveedor')
  return n.length > 26 ? `${n.slice(0, 24)}…` : n
}

// ── Sub-componentes de presentación ───────────────────────────────────────────
function Barra({ pct, color }: { pct: number; color: string }) {
  return (
    <div style={{ background: colors.borderStrong, borderRadius: 4, height: 5, margin: '0 0 5px', overflow: 'hidden' }}>
      <div style={{ height: '100%', borderRadius: 4, width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
    </div>
  )
}

type Segmento = { valor: number; color: string; label: string }
function BarraSegmentada({ segmentos, alto = 12 }: { segmentos: Segmento[]; alto?: number }) {
  const total = segmentos.reduce((s, x) => s + Math.abs(x.valor), 0) || 1
  return (
    <div>
      <div style={{ display: 'flex', gap: 2, height: alto, borderRadius: 3, overflow: 'hidden', margin: '6px 0' }}>
        {segmentos.map((s, i) => (
          <div key={i} title={`${s.label}: ${s.valor}`}
            style={{ width: `${(Math.abs(s.valor) / total) * 100}%`, minWidth: s.valor !== 0 ? 3 : 0, background: s.color }} />
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {segmentos.map((s, i) => (
          <span key={i} style={{ fontSize: 9, color: colors.muted2, display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={{ width: 7, height: 7, borderRadius: 1, background: s.color, display: 'inline-block' }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  )
}

const cssMc: React.CSSProperties = { padding: '11px 12px', borderRight: `0.5px solid ${colors.borderStrong}`, minWidth: 0 }
// Etiqueta de cada métrica: legible (slate oscuro, mayúsculas suaves) para que el usuario
// identifique claramente cada bloque — antes era gris claro y no se veía.
const lblStyle: React.CSSProperties = {
  fontSize: 10.5, fontWeight: 600, color: colors.inkSoft, marginBottom: 5,
  textTransform: 'uppercase', letterSpacing: '0.03em',
}
const valStyle: React.CSSProperties = { fontSize: 17, fontWeight: 500, color: colors.ink, marginBottom: 2 }

function Metrica({ label, valor, sub, subColor, nivel, children }: {
  label: string; valor: string; sub?: string; subColor?: string; nivel?: Nivel; children?: React.ReactNode
}) {
  // Con color de estado, el texto va en negro con un círculo; sin él, en gris.
  const conEstado = !!subColor && subColor !== COLOR_TXT.neutro && subColor !== GRIS
  return (
    <div style={cssMc}>
      <div style={lblStyle}>{label}</div>
      <div style={{ ...valStyle, color: nivel === 'critico' ? COLOR_TXT.critico : valStyle.color }}>{valor}</div>
      {sub && (
        <div style={{ fontSize: 12, marginBottom: 6, color: conEstado ? colors.ink : GRIS, display: 'flex', alignItems: 'center', gap: 6 }}>
          {conEstado && <Punto color={subColor!} />}{sub}
        </div>
      )}
      {children}
    </div>
  )
}

function RazonFinanciera({ nivel, valor, nombre, porque, accion }: {
  nivel: Nivel; valor: string; nombre: string; porque: string; accion?: string
}) {
  return (
    <div style={{ padding: '11px 12px', background: PANEL, minWidth: 0 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 10, marginBottom: 6, background: colors.surface, color: colors.ink }}>
        <Punto color={COLOR_TXT[nivel]} />{ETIQUETA_NIVEL[nivel]}
      </span>
      <div style={{ fontSize: 20, fontWeight: 500, color: nivel === 'neutro' ? colors.muted2 : nivel === 'critico' ? COLOR_TXT.critico : colors.ink, marginBottom: 2 }}>{valor}</div>
      <div style={{ fontSize: 12, fontWeight: 600, color: colors.ink, marginBottom: 6 }}>{nombre}</div>
      <div style={{ fontSize: 10, color: colors.muted, lineHeight: 1.5, marginBottom: 6, borderLeft: `2px solid ${colors.borderStrong}`, paddingLeft: 6 }}>{porque}</div>
      {accion && (
        <div style={{ fontSize: 10, color: CIAN_TEXTO, lineHeight: 1.5, display: 'flex', gap: 4, alignItems: 'flex-start' }}>
          <ArrowRightOutlined style={{ fontSize: 11, flexShrink: 0, marginTop: 2 }} />
          <span>{accion}</span>
        </div>
      )}
    </div>
  )
}

function FilaOKR({ nivel, titulo, meta, children }: {
  nivel: Nivel; titulo: string; meta: string; children: React.ReactNode
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', border: '1px solid rgba(10,10,10,0.07)', borderRadius: 12, overflow: 'hidden', marginBottom: 10, background: colors.surface }}>
      <div style={{ padding: '14px 12px', display: 'flex', gap: 10, alignItems: 'flex-start', background: PANEL }} title={ETIQUETA_NIVEL[nivel]}>
        <span style={{ marginTop: 3 }}><Punto color={COLOR_TXT[nivel]} size={14} /></span>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: colors.ink, lineHeight: 1.3 }}>{titulo}</div>
          <div style={{ fontSize: 11, color: GRIS, marginTop: 4 }}>{meta}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', borderLeft: `0.5px solid ${colors.borderStrong}` }}>
        {children}
      </div>
    </div>
  )
}

// ── Helpers de datos ──────────────────────────────────────────────────────────
const AGING_DEFS: Array<{ key: keyof Pick<ExecutiveAgingRow, 'current' | 'days_1_30' | 'days_31_60' | 'days_61_90' | 'over_90'>; label: string; color: string }> = [
  { key: 'current',    label: 'Al día', color: colors.actionText },
  { key: 'days_1_30',  label: '1-30',   color: colors.action },
  { key: 'days_31_60', label: '31-60',  color: C.gris1 },
  { key: 'days_61_90', label: '61-90',  color: C.gris2 },
  { key: 'over_90',    label: '+90',    color: colors.danger },
]

function agingSegmentos(section: ExecutiveAgingSection): Segmento[] {
  return AGING_DEFS.map(d => ({ valor: Number(section.buckets?.[d.key] ?? 0), color: d.color, label: d.label }))
}
function valorRatio(items: RatioItem[] | undefined, needle: string): number | null {
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const it = (items ?? []).find(r => norm(r.nombre).includes(norm(needle)))
  return it && it.valor != null ? Number(it.valor) : null
}
// Deuda/Capital (ideal ≤1.5): ≤1 sano, 1-1.5 atención, >1.5 crítico
const nivelDeudaCapital = (v: number): Nivel => v > 1.5 ? 'critico' : v >= 1 ? 'atencion' : 'saludable'
// Cobertura de intereses (ideal ≥3): ≥3 sano, 1.5-3 atención, <1.5 crítico
const nivelCobertura    = (v: number): Nivel => v >= 3 ? 'saludable' : v >= 1.5 ? 'atencion' : 'critico'
// Razón de deuda 0-1 (ideal ≤0.6): ≤0.6 sano, 0.6-0.8 atención, >0.8 crítico
const nivelRazonDeuda   = (v: number): Nivel => v > 0.8 ? 'critico' : v > 0.6 ? 'atencion' : 'saludable'

// ── Componente principal ──────────────────────────────────────────────────────
export default function TableroDueno() {
  const activeCompany = useCompanyStore(s => s.activeCompany)
  // El período y el año se guardan en la sesión: al cambiar de pestaña este tablero se
  // desmonta, y al volver debe mostrar lo que el usuario había elegido.
  const [periodo, setPeriodoEstado] = useState<Periodo>(() => {
    const v = leerSesion('dashboard.dueno.periodo')
    return v && (PERIODOS as readonly string[]).includes(v) ? v as Periodo : trimestreActual()
  })
  const [anio, setAnioEstado] = useState<number>(() => {
    const v = Number(leerSesion('dashboard.dueno.anio'))
    return Number.isInteger(v) && v > 1900 ? v : dayjs().year()
  })
  const setPeriodo = (p: Periodo) => { setPeriodoEstado(p); guardarSesion('dashboard.dueno.periodo', p) }
  const setAnio = (a: number | null) => {
    if (a == null) return
    setAnioEstado(a); guardarSesion('dashboard.dueno.anio', String(a))
  }
  const [data, setData]       = useState<ExecutiveDashboardData | null>(null)
  const [loading, setLoading] = useState(true)

  const { from, to, etiqueta } = useMemo(() => rangoDePeriodo(periodo, anio), [periodo, anio])
  // Corte = fin del período, pero nunca en el futuro (para el trimestre en curso usa hoy).
  const corte = useMemo(() => {
    const hoy = dayjs().format('YYYY-MM-DD')
    return to > hoy ? hoy : to
  }, [to])

  const cargar = useCallback(async () => {
    setLoading(true)
    try {
      setData(await getExecutiveDashboard({ fromDate: from, toDate: corte, asOf: corte }))
    } catch {
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [from, corte])

  useEffect(() => { cargar() }, [cargar])

  const nombreEmpresa = activeCompany?.tradeName || activeCompany?.legalName || data?.company?.company_name || 'Empresa'
  const cur = data?.currency || 'GTQ'

  if (loading) {
    return <div style={{ display: 'grid', placeItems: 'center', minHeight: 320 }}><Spin size="large" /></div>
  }
  if (!data) return <Empty description="Sin datos para el período seleccionado" style={{ padding: 48 }} />

  const s   = data.summary
  const cxc = data.receivables
  const cxp = data.payables
  const flujo = data.cashFlow

  // Valores derivados
  const arVencPct = Number(s.arOverduePct) || 0
  const apVencPct = Number(s.apOverduePct) || 0
  const critCxc   = Number(cxc.critical) || 0
  const critCxp   = Number(cxp.critical) || 0
  const topCxc    = cxc.topCritical ?? []
  const topCxp    = cxp.topCritical ?? []
  const apalanca  = s.commercialLeverage != null ? Number(s.commercialLeverage) : (Number(s.arTotal) > 0 ? Number(s.apTotal) / Number(s.arTotal) : 0)
  const liquidezRaw = valorRatio(data.ratios?.liquidez, 'corriente')
  const roaRaw      = valorRatio(data.ratios?.rentabilidad, 'roa') ?? valorRatio(data.ratios?.rentabilidad, 'activo')
  const liquidez  = liquidezRaw ?? 0
  const roa       = roaRaw ?? 0
  const margenBruto = Number(s.grossMargin) || 0
  const margenOper  = Number(s.operatingMargin) || 0
  const cajaRecomendada = Number(s.apTotal) || 0 // heurística: caja suficiente para cubrir lo que se debe
  const cajaPct = cajaRecomendada > 0 ? (Number(s.cashEnd) / cajaRecomendada) * 100 : 100

  // ¿Hay datos reales por dimensión? (para no mostrar indicadores/textos engañosos con período vacío)
  const flujoConMovs = !!flujo && (flujo.operating.total !== 0 || flujo.investing.total !== 0 || flujo.financing.total !== 0)
  const hayCxc      = Number(s.arTotal) > 0
  const hayCxp      = Number(s.apTotal) > 0
  const hayApalanca = Number(s.arTotal) > 0 || Number(s.apTotal) > 0
  const hayVentas   = Number(s.salesTotal) > 0
  const hayCaja     = liquidezRaw != null || Number(s.cashEnd) !== 0 || flujoConMovs
  const periodoVacio = !hayCxc && !hayCxp && !hayVentas && !hayCaja

  // Semáforo de nivel por fila — 'neutro' (gris) cuando no hay datos que evaluar
  const nCxc: Nivel = hayCxc ? nivelMorosidad(arVencPct) : 'neutro'
  const nCxp: Nivel = hayCxp ? nivelMorosidad(apVencPct) : 'neutro'
  const nApalanca: Nivel = hayApalanca ? nivelApalanca(apalanca) : 'neutro'
  const nLiq: Nivel = (hayCaja && liquidezRaw != null) ? nivelLiquidez(liquidez) : 'neutro'
  const nMargen: Nivel = hayVentas ? nivelMargen(margenOper) : 'neutro'
  const nBruto: Nivel = hayVentas ? nivelMargen(margenBruto) : 'neutro'
  const nRoa: Nivel = (hayVentas && roaRaw != null) ? nivelRoa(roa) : 'neutro'

  const cajaLiberable = Math.max(0, Number(cxc.overdue) - Number(s.arTotal) * 0.3)

  // Endeudamiento y estructura de capital
  const deudaCapital = valorRatio(data.ratios?.endeudamiento, 'capital')
  const coberturaInt = valorRatio(data.ratios?.endeudamiento, 'cobertura')
  const razonDeuda   = valorRatio(data.ratios?.endeudamiento, 'razon de deuda')
  const nDeudaCap: Nivel   = deudaCapital != null ? nivelDeudaCapital(deudaCapital) : 'neutro'
  const nCobertura: Nivel  = coberturaInt != null ? nivelCobertura(coberturaInt) : 'neutro'
  const nRazonDeuda: Nivel = razonDeuda   != null ? nivelRazonDeuda(razonDeuda)   : 'neutro'

  const listaClientes = (top: ExecutiveAgingRow[], kind: 'ar' | 'ap') => (
    <div>
      {top.slice(0, 2).map((r, i) => (
        <div key={i} style={{ fontSize: 10, color: colors.muted, padding: '2px 0', borderBottom: i === 0 ? `0.5px solid ${colors.borderStrong}` : 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombreEntidad(r, kind)}</span>
          <span style={{ color: COLOR_TXT.critico, fontWeight: 500, flexShrink: 0 }}>{moneyC(Number(r.over_90 || r.total), cur)}</span>
        </div>
      ))}
      {top.length === 0 && <div style={{ fontSize: 10, color: colors.muted2 }}>Sin casos críticos</div>}
    </div>
  )

  return (
    <div>
      {/* Encabezado + selector de período */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: 500, color: colors.ink }}>Tablero del dueño</Text>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          {PERIODOS.map(p => {
            const on = p === periodo
            return (
              <button key={p} onClick={() => setPeriodo(p)}
                style={{
                  fontSize: 11, padding: '3px 9px', borderRadius: 6, cursor: 'pointer',
                  border: `0.5px solid ${on ? colors.ink : colors.borderStrong}`,
                  background: on ? PANEL : 'transparent',
                  color: on ? colors.ink : colors.muted,
                  fontWeight: on ? 600 : 400,
                }}>
                {p}
              </button>
            )
          })}
          <Select
            size="small"
            value={anio}
            onChange={setAnio}
            style={{ width: 88 }}
            options={Array.from({ length: 5 }, (_, i) => {
              const y = dayjs().year() - i
              return { value: y, label: String(y) }
            })}
          />
        </div>
      </div>
      <div style={{ fontSize: 12, color: colors.muted2, marginBottom: 16 }}>
        {nombreEmpresa} &nbsp;·&nbsp; {etiqueta} &nbsp;·&nbsp; Datos al corte {dayjs(corte).format('DD/MM/YYYY')}
      </div>

      {/* FILA 1 — Cobrar lo que le deben */}
      <FilaOKR nivel={nCxc} titulo="Cobrar lo que le deben" meta="Meta: CxC vencida < 30%">
        <Metrica label="Total por cobrar" nivel={nCxc} valor={moneyC(Number(s.arTotal), cur)} sub={`${pct1(arVencPct)} vencida`} subColor={COLOR_TXT[nCxc]}>
          <Barra pct={arVencPct} color={COLOR_BAR[nCxc]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Actual {pct1(arVencPct)} · Meta &lt;30%</div>
        </Metrica>
        <Metrica label="Críticos +90 días" nivel={critCxc > 0 ? 'critico' : 'neutro'} valor={moneyC(critCxc, cur)} sub={`${topCxc.length} cliente(s) urgente(s)`} subColor={critCxc > 0 ? COLOR_TXT.critico : undefined}>
          {listaClientes(topCxc, 'ar')}
        </Metrica>
        <Metrica label="Antigüedad de la deuda" valor="Aging CxC" sub="Distribución por tramos">
          <BarraSegmentada segmentos={agingSegmentos(cxc)} />
        </Metrica>
        <RazonFinanciera
          nivel={nCxc}
          valor={hayCxc ? pct1(arVencPct) : '—'}
          nombre="Índice de morosidad CxC"
          porque={hayCxc
            ? `Su empresa tiene ${moneyFull(Number(s.arTotal), cur)} pendiente de cobrar y el ${pct1(arVencPct)} ya está vencido. Eso significa que parte de ese dinero no está entrando a tiempo y reduce su efectivo disponible.`
            : 'No hay cuentas por cobrar registradas en este período, así que no hay morosidad que analizar.'}
          accion={hayCxc
            ? `Contacte esta semana a sus clientes con mayor saldo vencido y acuerde una fecha de pago. Bajar la morosidad al 30% liberaría cerca de ${moneyFull(cajaLiberable, cur)} en caja.`
            : undefined}
        />
      </FilaOKR>

      {/* FILA 2 — Controlar lo que debe */}
      <FilaOKR nivel={nCxp} titulo="Controlar lo que debe" meta="Meta: CxP vencida < 30%">
        <Metrica label="Total por pagar" nivel={nCxp} valor={moneyC(Number(s.apTotal), cur)} sub={`${pct1(apVencPct)} vencida`} subColor={COLOR_TXT[nCxp]}>
          <Barra pct={apVencPct} color={COLOR_BAR[nCxp]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Actual {pct1(apVencPct)} · Meta &lt;30%</div>
        </Metrica>
        <Metrica label="Proveedores críticos" nivel={critCxp > 0 ? 'critico' : 'neutro'} valor={moneyC(critCxp, cur)} sub="+90 días sin pagar" subColor={critCxp > 0 ? COLOR_TXT.critico : undefined}>
          {listaClientes(topCxp, 'ap')}
        </Metrica>
        <Metrica label="CxP vs CxC" valor={hayApalanca ? `${apalanca.toFixed(2)}x` : '—'} sub={hayApalanca ? (apalanca > 1 ? 'Debe más de lo que le deben' : 'Le deben más de lo que debe') : 'Sin movimientos'} subColor={COLOR_TXT[nApalanca]}>
          <BarraSegmentada alto={16} segmentos={[
            { valor: Number(s.arTotal), color: colors.action, label: `CxC ${moneyC(Number(s.arTotal), cur)}` },
            { valor: Number(s.apTotal), color: C.gris2, label: `CxP ${moneyC(Number(s.apTotal), cur)}` },
          ]} />
        </Metrica>
        <RazonFinanciera
          nivel={nApalanca}
          valor={hayApalanca ? `${apalanca.toFixed(2)}x` : '—'}
          nombre="Apalancamiento comercial CxP/CxC"
          porque={hayApalanca
            ? `Por cada Q1.00 que le deben a usted, usted debe Q${apalanca.toFixed(2)} a sus proveedores. ${apalanca > 1 ? 'Debe más de lo que le deben, lo que presiona su caja si los clientes se atrasan.' : 'Le deben más de lo que debe, una posición cómoda.'}`
            : 'No hay cuentas por pagar ni por cobrar en este período para calcular el apalancamiento.'}
          accion={hayApalanca
            ? (apalanca > 1 ? 'Priorice cobrar antes de pagar. Use lo que recupere para saldar primero a sus proveedores más grandes y evitar cortes de suministro.' : 'Mantenga el ritmo de cobro; su posición comercial es sana.')
            : undefined}
        />
      </FilaOKR>

      {/* FILA 3 — Mantener caja saludable */}
      <FilaOKR nivel={nLiq} titulo="Mantener caja saludable" meta="Meta: liquidez ≥ 1.5x">
        <Metrica label="Caja disponible hoy" valor={moneyC(Number(s.cashEnd), cur)} sub={Number(s.cashNetChange) === 0 ? 'Sin cambio en el período' : `${Number(s.cashNetChange) > 0 ? 'Creció' : 'Bajó'} ${moneyC(Math.abs(Number(s.cashNetChange)), cur)} en el período`} subColor={Number(s.cashNetChange) === 0 ? COLOR_TXT.neutro : Number(s.cashNetChange) > 0 ? COLOR_TXT.saludable : COLOR_TXT.critico}>
          <Barra pct={cajaRecomendada > 0 ? cajaPct : 0} color={cajaRecomendada > 0 ? COLOR_BAR[cajaPct >= 100 ? 'saludable' : cajaPct >= 50 ? 'atencion' : 'critico'] : COLOR_BAR.neutro} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>{cajaRecomendada > 0 ? `${Math.round(cajaPct)}% de lo que debe a proveedores` : 'Sin cuentas por pagar de referencia'}</div>
        </Metrica>
        <Metrica label="De dónde vino el efectivo" valor="Flujo de caja" sub={flujoConMovs ? (flujo!.operating.total >= 0 ? 'Operación positiva' : 'Operación negativa') : 'Sin movimientos'} subColor={flujoConMovs ? (flujo!.operating.total >= 0 ? COLOR_TXT.saludable : COLOR_TXT.critico) : COLOR_TXT.neutro}>
          {flujoConMovs ? (
            <BarraSegmentada alto={16} segmentos={[
              { valor: flujo!.operating.total,  color: colors.actionText, label: `Operación ${moneyC(flujo!.operating.total, cur)}` },
              { valor: flujo!.financing.total,  color: colors.action, label: `Financiación ${moneyC(flujo!.financing.total, cur)}` },
              { valor: flujo!.investing.total,  color: C.gris2, label: `Inversión ${moneyC(flujo!.investing.total, cur)}` },
            ]} />
          ) : <div style={{ fontSize: 10, color: colors.muted2 }}>Sin movimientos de efectivo en el período</div>}
        </Metrica>
        <Metrica label="Margen operativo" valor={hayVentas ? pct1(margenOper) : '—'} sub={hayVentas ? (margenOper < 0 ? 'Gasta más de lo que gana' : 'Gana después de gastos') : 'Sin ventas'} subColor={COLOR_TXT[nMargen]}>
          <Barra pct={!hayVentas ? 0 : margenOper < 0 ? 100 : Math.min(100, margenOper * 4)} color={COLOR_BAR[nMargen]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>{hayVentas ? `Margen bruto: ${pct1(margenBruto)}` : 'Sin ventas en el período'}</div>
        </Metrica>
        <RazonFinanciera
          nivel={nLiq}
          valor={nLiq !== 'neutro' ? `${liquidez.toFixed(2)}x` : '—'}
          nombre="Razón de liquidez corriente"
          porque={nLiq !== 'neutro'
            ? `Por cada Q1.00 que debe pagar a corto plazo tiene Q${liquidez.toFixed(2)} disponibles. ${liquidez >= 1.5 ? 'Está en un nivel cómodo.' : liquidez >= 1 ? 'Está por encima de 1 (puede pagar), pero por debajo del ideal de 1.5.' : 'Está por debajo de 1: hoy no alcanza para cubrir lo que debe a corto plazo.'}`
            : 'No hay datos de caja ni de balance en este período para calcular la liquidez.'}
          accion={nLiq === 'neutro' ? undefined : liquidez < 1.5 ? 'Cobrar a los clientes vencidos es la forma más rápida de subir su liquidez sin endeudarse.' : 'Mantenga el nivel de caja y evite comprometer efectivo en gastos no esenciales.'}
        />
      </FilaOKR>

      {/* FILA 4 — Mejorar la rentabilidad */}
      <FilaOKR nivel={nMargen} titulo="Mejorar la rentabilidad" meta="Meta: margen neto > 0%">
        <Metrica label="Margen bruto" valor={hayVentas ? pct1(margenBruto) : '—'} sub={hayVentas ? `Por cada Q100 vendido, quedan Q${Math.round(margenBruto)}` : 'Sin ventas en el período'} subColor={COLOR_TXT[nBruto]}>
          <Barra pct={hayVentas ? Math.min(100, Math.max(0, margenBruto * 2)) : 0} color={COLOR_BAR[nBruto]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Meta &gt;35%</div>
        </Metrica>
        <Metrica label="Margen operativo" valor={hayVentas ? pct1(margenOper) : '—'} sub={hayVentas ? (margenOper < 0 ? 'Los gastos consumen el margen' : 'Positivo tras gastos') : 'Sin ventas'} subColor={COLOR_TXT[nMargen]}>
          <Barra pct={!hayVentas ? 0 : margenOper < 0 ? 100 : Math.min(100, margenOper * 4)} color={COLOR_BAR[nMargen]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Meta: positivo</div>
        </Metrica>
        <Metrica label="Retorno sobre activos (ROA)" valor={nRoa !== 'neutro' ? pct1(roa) : '—'} sub={nRoa === 'neutro' ? 'Sin datos' : roa < 0 ? 'Los activos no generan ganancia' : 'Los activos generan retorno'} subColor={COLOR_TXT[nRoa]}>
          <Barra pct={nRoa === 'neutro' ? 0 : roa < 0 ? 100 : Math.min(100, roa * 5)} color={COLOR_BAR[nRoa]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Meta: ≥5%</div>
        </Metrica>
        <RazonFinanciera
          nivel={nMargen}
          valor={hayVentas ? pct1(margenOper) : '—'}
          nombre="Margen operativo neto"
          porque={hayVentas
            ? `Su empresa ${margenBruto > 0 ? `vende con un margen bruto de ${pct1(margenBruto)} (${margenBruto >= 35 ? 'sano' : 'ajustado'})` : 'tiene margen bruto negativo'}, pero ${margenOper < 0 ? 'los gastos operativos consumen toda la ganancia y generan pérdida' : 'aún queda utilidad después de gastos'}. ${margenOper < 0 ? 'El problema es control de costos, no de ventas.' : ''}`
            : 'No hubo ventas registradas en este período, así que no hay rentabilidad que evaluar.'}
          accion={hayVentas
            ? (margenOper < 0 ? 'Identifique sus 3 gastos operativos más grandes y evalúe reducirlos para llevar el margen a positivo.' : 'Mantenga el control de gastos para proteger la utilidad.')
            : undefined}
        />
      </FilaOKR>

      {/* FILA 5 — Cuidar el nivel de deuda (Endeudamiento y estructura de capital) */}
      <FilaOKR nivel={nDeudaCap} titulo="Cuidar el nivel de deuda" meta="Meta: Deuda/Capital < 1.5x">
        <Metrica label="Deuda / Capital" valor={deudaCapital != null ? `${deudaCapital.toFixed(2)}x` : '—'} sub={nDeudaCap === 'neutro' ? 'Sin datos' : (deudaCapital ?? 0) > 1.5 ? 'Depende mucho de deuda' : (deudaCapital ?? 0) >= 1 ? 'Deuda ≈ capital propio' : 'Se financia sano'} subColor={COLOR_TXT[nDeudaCap]}>
          <Barra pct={deudaCapital != null ? Math.min(100, (deudaCapital / 2) * 100) : 0} color={COLOR_BAR[nDeudaCap]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Meta &lt; 1.5x</div>
        </Metrica>
        <Metrica label="Cobertura de intereses" valor={coberturaInt != null ? `${coberturaInt.toFixed(1)}x` : '—'} sub={coberturaInt == null ? 'Sin intereses en el período' : coberturaInt < 1.5 ? 'La utilidad apenas cubre intereses' : 'Cubre los intereses con holgura'} subColor={COLOR_TXT[nCobertura]}>
          <Barra pct={coberturaInt != null ? Math.min(100, (coberturaInt / 3) * 100) : 0} color={COLOR_BAR[nCobertura]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>Meta ≥ 3x</div>
        </Metrica>
        <Metrica label="Razón de deuda" valor={razonDeuda != null ? pct1(razonDeuda * 100) : '—'} sub={nRazonDeuda === 'neutro' ? 'Sin datos' : (razonDeuda ?? 0) > 0.8 ? 'Activos muy financiados con deuda' : 'Nivel de deuda razonable'} subColor={COLOR_TXT[nRazonDeuda]}>
          <Barra pct={razonDeuda != null ? Math.min(100, razonDeuda * 100) : 0} color={COLOR_BAR[nRazonDeuda]} />
          <div style={{ fontSize: 9, color: colors.muted2 }}>% de activos con deuda · Meta &lt;60%</div>
        </Metrica>
        <RazonFinanciera
          nivel={nDeudaCap}
          valor={deudaCapital != null ? `${deudaCapital.toFixed(2)}x` : '—'}
          nombre="Razón de deuda a capital"
          porque={deudaCapital != null
            ? `Por cada Q1.00 que ponen los dueños, la empresa debe Q${deudaCapital.toFixed(2)} a terceros. ${deudaCapital > 1.5 ? 'El negocio depende demasiado de deuda: sube el riesgo y el costo financiero.' : deudaCapital >= 1 ? 'La deuda pesa casi tanto como el capital propio; vigile que no siga subiendo.' : 'La empresa se financia sano, más con capital propio que con deuda.'}`
            : 'No hay datos de pasivos ni capital en este período para evaluar la estructura de deuda.'}
          accion={deudaCapital == null ? undefined : deudaCapital > 1.5 ? 'Priorice pagar la deuda más cara y evite nuevos préstamos hasta bajar el apalancamiento.' : 'Mantenga el equilibrio actual entre deuda y capital propio.'}
        />
      </FilaOKR>

      {/* Diagnóstico de Lucía */}
      {/* TODO(backend): reemplazar por POST /reportes/informe-dueno/narrativa { periodo, anio }.
          Mientras el endpoint no exista, se muestra un diagnóstico preliminar basado en reglas. */}
      <div style={{ background: PANEL, border: '1px solid rgba(10,10,10,0.07)', borderRadius: 12, padding: '12px 14px', marginTop: 10, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <InfoCircleOutlined style={{ color: GRIS, fontSize: 15, flexShrink: 0, marginTop: 2 }} />
        <p style={{ fontSize: 12, color: colors.ink, lineHeight: 1.6, margin: 0 }}>
          <strong style={{ color: colors.ink }}>Diagnóstico de Lucía (preliminar): </strong>
          {diagnosticoPreliminar({ periodoVacio, hayCxc, hayVentas, nCxc, nMargen, arVencPct, apalanca, hayApalanca, margenBruto, margenOper, cur, critCxc })}
        </p>
      </div>

      {/* Acciones */}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button onClick={cargar}
          style={{ flex: 1, padding: 9, borderRadius: 10, border: '1px solid rgba(10,10,10,0.12)', background: colors.surface, color: colors.ink, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
          <ReloadOutlined style={{ fontSize: 13 }} /> Actualizar análisis
        </button>
        <Tooltip title="Próximamente">
          <button disabled
            style={{ flex: 1, padding: 9, borderRadius: 6, border: `0.5px solid ${colors.borderStrong}`, background: 'transparent', color: colors.muted2, fontSize: 12, cursor: 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            <DownloadOutlined style={{ fontSize: 13 }} /> Descargar PDF
          </button>
        </Tooltip>
      </div>
    </div>
  )
}

// Diagnóstico preliminar por reglas (placeholder hasta que exista el endpoint de narrativa).
// Construye el texto solo con las dimensiones que tienen datos — nada de frases pegadas
// cuando el período está vacío.
function diagnosticoPreliminar(p: {
  periodoVacio: boolean; hayCxc: boolean; hayVentas: boolean; hayApalanca: boolean
  nCxc: Nivel; nMargen: Nivel
  arVencPct: number; apalanca: number; margenBruto: number; margenOper: number
  cur: string; critCxc: number
}): string {
  if (p.periodoVacio) {
    return 'En este período no hay movimientos registrados para analizar. Seleccione un trimestre con actividad (ventas, cobros, pagos o movimientos de banco) para ver el diagnóstico.'
  }
  const partes: string[] = []
  if (p.hayCxc) {
    if (p.nCxc === 'critico') partes.push(`el mayor riesgo está en la cobranza: el ${pct1(p.arVencPct)} de lo que le deben ya está vencido${p.critCxc > 0 ? ` y hay ${moneyFull(p.critCxc, p.cur)} en casos críticos` : ''}`)
    else if (p.nCxc === 'atencion') partes.push('la cobranza necesita atención: parte de lo que le deben empieza a vencerse')
    else partes.push('la cobranza está bajo control')
  }
  if (p.hayApalanca && p.apalanca > 1) partes.push(`debe más de lo que le deben (${p.apalanca.toFixed(2)}x), así que cobrar rápido es clave para pagar sin financiamiento`)
  if (p.hayVentas) {
    if (p.nMargen === 'critico') partes.push(`el margen bruto de ${pct1(p.margenBruto)} es ${p.margenBruto >= 35 ? 'sano' : 'ajustado'}, pero los gastos operativos lo consumen y generan pérdida: el problema es control de costos, no ventas`)
    else if (p.nMargen === 'saludable') partes.push('la rentabilidad operativa es positiva')
    else partes.push('la rentabilidad operativa está en el límite: los gastos casi consumen el margen')
  }
  if (partes.length === 0) return 'Hay actividad en el período, pero aún no es suficiente para un diagnóstico completo de cobranza y rentabilidad.'
  const foco = (p.hayCxc && p.nCxc === 'critico')
    ? 'Prioridad de la semana: llamar a los clientes vencidos más grandes y acordar fechas de pago concretas.'
    : (p.hayVentas && p.nMargen === 'critico')
      ? 'Prioridad de la semana: revisar los 3 gastos operativos más grandes.'
      : 'Mantenga el ritmo actual y vigile los indicadores en amarillo.'
  return `En resumen, ${partes.join('; ')}. ${foco}`
}
