import { useEffect, useState } from 'react'
import { Card, Col, Row, Typography, Statistic, Space, Alert, Table, Spin } from 'antd'
import { ArrowUpOutlined, ArrowDownOutlined, BankOutlined, FundOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import ReportLayout from '../../components/ReportLayout'
import { getFlujoEfectivo, type FlujoEfectivoData } from '../../api/reportes'
import { getMonthRanges, getColConfig, fmtCol, fmtTotal, type MonthRange } from '../../utils/reportMonthly'
import { useMonedaDelReporte, SwitchDeMoneda } from './useMonedaDelReporte'
import type { MonedaDelReporte } from './monedaDelReporte'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import { PRESENTACION, ANCHOS, estiloEncabezado } from './presentacionDelReporte'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Text } = Typography

const fmtQ = (n: number) => `Q ${n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// ─── Single-period section card ───────────────────────────────────────────────

function FlowSection({ title, total, items, color, icon }: {
  title: string; total: number; items: { label: string; amount: number }[]; color: string; icon: React.ReactNode
}) {
  return (
    <Card size="small" style={{ borderRadius: 8, marginBottom: 12, borderLeft: `3px solid ${color}` }}
      styles={{ body: { padding: 0 } }}
      title={<Space>{icon}<Text strong style={{ fontSize: 13, color: colors.inkSoft }}>{title}</Text></Space>}
      extra={<Text strong style={{ fontVariantNumeric: 'tabular-nums', color: total >= 0 ? colors.success : colors.danger }}>{fmtQ(total)}</Text>}
    >
      <Table size="small" dataSource={items} rowKey="label" pagination={false} showHeader={false}
        columns={[
          { dataIndex: 'label', render: (v: string) => <Text style={{ fontSize: 12, paddingLeft: 8 }}>{v}</Text> },
          {
            dataIndex: 'amount', width: 160, align: 'right' as const,
            render: (v: number) => (
              <Space size={4}>
                {v >= 0 ? <ArrowUpOutlined style={{ color: colors.success, fontSize: 10 }} /> : <ArrowDownOutlined style={{ color: colors.danger, fontSize: 10 }} />}
                <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: v >= 0 ? colors.success : colors.danger }}>{fmtQ(Math.abs(v))}</Text>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  )
}

// ─── Monthly table ─────────────────────────────────────────────────────────────

type FKind = 'hdr' | 'acct' | 'sub' | 'grand'
type FRow  = { key: string; _kind: FKind; _name: string; _color?: string; _total: number; [ym: string]: any }

function buildFlujoRows(md: Array<{ month: MonthRange; data: FlujoEfectivoData | null }>): FRow[] {
  const months = md.map(m => m.month)
  const empty  = Object.fromEntries(months.map(m => [m.yearMonth, null]))
  const sum    = (v: Record<string, number>) => Object.values(v).filter(x => x != null).reduce((s, x) => s + x, 0)

  const hdr  = (key: string, name: string, color?: string): FRow => ({ key, _kind: 'hdr',  _name: name, _color: color, _total: 0, ...empty })
  const acct = (key: string, name: string, vals: Record<string, number>): FRow => ({ key, _kind: 'acct', _name: name, _total: sum(vals), ...vals })
  const sub  = (key: string, name: string, vals: Record<string, number>, kind: FKind = 'sub'): FRow => ({ key, _kind: kind, _name: name, _total: sum(vals), ...vals })

  const sVals = (getter: (d: FlujoEfectivoData) => number) =>
    Object.fromEntries(md.map(({ month: m, data }) => [m.yearMonth, data ? getter(data) : 0]))

  // Collect all unique adjustment labels
  const adjLabels = [...new Set(md.flatMap(m => m.data?.operating.adjustments.map(a => a.label) ?? []))]
  const invLabels = [...new Set(md.flatMap(m => m.data?.investing.items.map(a => a.label) ?? []))]
  const finLabels = [...new Set(md.flatMap(m => m.data?.financing.items.map(a => a.label) ?? []))]

  const labelVals = (section: 'adj' | 'inv' | 'fin', label: string) =>
    Object.fromEntries(md.map(({ month: m, data }) => {
      let items: { label: string; amount: number }[] = []
      if (section === 'adj') items = data?.operating.adjustments ?? []
      if (section === 'inv') items = data?.investing.items ?? []
      if (section === 'fin') items = data?.financing.items ?? []
      return [m.yearMonth, items.find(i => i.label === label)?.amount ?? 0]
    }))

  const rows: FRow[] = []

  // OPERACIÓN
  rows.push(hdr('hdr-op', 'ACTIVIDADES DE OPERACIÓN', colors.ink))
  rows.push(acct('op-ni', 'Utilidad Neta del Período', sVals(d => d.operating.netIncome)))
  adjLabels.forEach(lbl => rows.push(acct(`op-adj-${lbl}`, lbl, labelVals('adj', lbl))))
  rows.push(sub('sub-op', 'Total Operación', sVals(d => d.operating.total)))

  // INVERSIÓN
  rows.push(hdr('hdr-inv', 'ACTIVIDADES DE INVERSIÓN', colors.ink))
  invLabels.forEach(lbl => rows.push(acct(`inv-${lbl}`, lbl, labelVals('inv', lbl))))
  rows.push(sub('sub-inv', 'Total Inversión', sVals(d => d.investing.total)))

  // FINANCIACIÓN
  rows.push(hdr('hdr-fin', 'ACTIVIDADES DE FINANCIACIÓN', colors.ink))
  finLabels.forEach(lbl => rows.push(acct(`fin-${lbl}`, lbl, labelVals('fin', lbl))))
  rows.push(sub('sub-fin', 'Total Financiación', sVals(d => d.financing.total)))

  rows.push(sub('grand-net', 'CAMBIO NETO EN EFECTIVO', sVals(d => d.netCashChange), 'grand'))

  const nonZeroMonths = (r: FRow) => months.some(m => (r[m.yearMonth] ?? 0) !== 0)
  return rows.filter(r => r._kind !== 'acct' || r._total !== 0 || nonZeroMonths(r))
}

function MonthlyFlujoTable({ monthData, loading, enMoneda, moneda }: {
  monthData: Array<{ month: MonthRange; data: FlujoEfectivoData | null }>
  loading:   boolean
  /** Las filas en la moneda que se esté viendo. */
  enMoneda:  <T extends Record<string, any>>(filas: T[]) => T[]
  moneda:    MonedaDelReporte
}) {
  const months = monthData.map(m => m.month)
  const n      = months.length
  if (n === 0) return <Spin spinning={loading}><div style={{ height: 120 }} /></Spin>

  const cfg  = getColConfig(n)
  const rows = enMoneda(buildFlujoRows(monthData))

  const rowBg: Record<FKind, string | undefined> = {
    hdr:   colors.neutralSoft,
    acct:  undefined,
    sub:   undefined,
    grand: undefined,
  }

  const cell = (v: number | null, kind: FKind) => {
    if (v == null || kind === 'hdr') return null
    const bold = kind !== 'acct'
    const c    = bold ? (v < 0 ? colors.danger : colors.success) : (v < 0 ? colors.danger : undefined)
    return <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: PRESENTACION.cifra, fontWeight: bold ? 700 : 400, color: c }}>{fmtCol(v, cfg.useDecimals)}</span>
  }

  const columns: ColumnsType<FRow> = [
    {
      key: '_name', dataIndex: '_name' as const, width: ANCHOS.nombre,
      title: <div style={estiloEncabezado('left')}>Concepto</div>,
      render: (v: string, row) => (
        <span style={{ fontSize: PRESENTACION.nombre, fontWeight: row._kind === 'acct' ? 400 : 700, color: row._color ?? PRESENTACION.cifraNormal, paddingLeft: row._kind === 'acct' ? 14 : 0, display: 'inline-block' }}>
          {v}
        </span>
      ),
    },
    ...months.map(m => ({
      key: m.yearMonth, dataIndex: m.yearMonth as keyof FRow,
      width: ANCHOS.mes, align: 'right' as const,
      title: <div style={estiloEncabezado()}>{m.label}</div>,
      render: (v: number | null, row: FRow) => cell(v, row._kind),
    })),
    {
      key: '_total', dataIndex: '_total' as const, width: ANCHOS.acumulado, align: 'right' as const,
      title: <div style={estiloEncabezado()}>Acumulado</div>,
      render: (v: number | null, row) => {
        if (row._kind === 'hdr') return null
        if (v == null) return <span style={{ color: colors.muted2 }}>—</span>
        const bold = row._kind !== 'acct'
        const c    = bold ? (v < 0 ? colors.danger : colors.success) : (v < 0 ? colors.danger : undefined)
        return <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: PRESENTACION.cifra, fontWeight: bold ? 700 : 400, color: c }}>{fmtTotal(v)}</span>
      },
    },
  ]

  return (
    <>
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 6 }}>
        {moneda === 'USD'
          ? 'Cifras en dólares — cada mes convertido al tipo de cambio de su fin de mes'
          : 'Cifras en quetzales'}
      </Text>
      <Spin spinning={loading}>
      <ResponsiveTable
        size="small"
        dataSource={rows}
        columns={columns}
        rowKey="key"
        pagination={false}
        showHeader
        scroll={{ x: 'max-content', y: 'calc(100vh - 330px)' }}
        onRow={row => ({
          style: {
            background: row._kind === 'grand' && row._total < 0
              ? colors.dangerSoft
              : rowBg[row._kind],
            borderTop: row._kind === 'grand' ? '2px solid rgba(10,10,10,0.14)' : undefined,
          },
        })}
      />
    </Spin>
    </>
  )
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export default function FlujoEfectivoPage() {
  const [from,    setFrom]    = useState(dayjs().startOf('year').format('YYYY-MM-DD'))
  const [to,      setTo]      = useState(dayjs().format('YYYY-MM-DD'))
  const [preset,  setPreset]  = useState<string | null>('Este año')

  const [single,   setSingle]   = useState<FlujoEfectivoData | null>(null)
  const [sLoading, setSLoading] = useState(false)
  const [sError,   setSError]   = useState<string | null>(null)

  const [monthly,  setMonthly]  = useState<Array<{ month: MonthRange; data: FlujoEfectivoData | null }>>([])
  const [mLoading, setMLoading] = useState(false)

  const isMonthly = !!preset

  useEffect(() => {
    if (isMonthly) return
    setSLoading(true); setSError(null)
    getFlujoEfectivo({ fromDate: from, toDate: to })
      .then(setSingle).catch(e => setSError(mensajeDeError(e, 'No se pudo cargar el Flujo de Efectivo')))
      .finally(() => setSLoading(false))
  }, [from, to, isMonthly])

  useEffect(() => {
    if (!isMonthly) return
    const months = getMonthRanges(from, to)
    if (months.length === 0) return
    setMLoading(true)
    Promise.all(months.map(m => getFlujoEfectivo({ fromDate: m.from, toDate: m.to }).catch(() => null)))
      .then(results => setMonthly(months.map((m, i) => ({ month: m, data: results[i] }))))
      .finally(() => setMLoading(false))
  }, [from, to, isMonthly])

  /** Lo que es flujo se acumula convertido: cada mes con su tipo de cambio. */
  const { moneda, setMoneda, enMoneda, cargando, sinTasa } =
    useMonedaDelReporte(monthly.map(m => m.month), 'suma')

  return (
    <ReportLayout
      icon={<FundOutlined />}
      title="Flujo de Caja"
      subtitle="Estado de Flujo de Efectivo · Método Indirecto · NIC 7"
      tipoExport="flujo-efectivo"
      loading={isMonthly ? false : sLoading}
      error={isMonthly ? null : sError}
      fromDate={from}
      toDate={to}
      onRangeChange={(f, t) => { setFrom(f); setTo(t) }}
      onPresetChange={setPreset}
      exportParams={{ fromDate: from, toDate: to }}
      extra={isMonthly
        ? <SwitchDeMoneda moneda={moneda} onChange={setMoneda} cargando={cargando} sinTasa={sinTasa} />
        : undefined}
    >
      {isMonthly ? (
        <MonthlyFlujoTable monthData={monthly} loading={mLoading} enMoneda={enMoneda} moneda={moneda} />
      ) : (
        single && (
          <>
            <Etiqueta style={{ marginBottom: 16 }}>Del {single.period.from} al {single.period.to}</Etiqueta>

            {single.note && <Alert type="info" showIcon message={single.note} style={{ marginBottom: 16 }} />}

            <Row gutter={12} style={{ marginBottom: 16 }}>
              {[
                { label: 'Flujo Operativo',    value: single.operating.total,  color: colors.action },
                { label: 'Flujo Inversión',    value: single.investing.total,  color: colors.muted },
                { label: 'Flujo Financiación', value: single.financing.total,  color: colors.accent },
                { label: 'Cambio Neto Caja',   value: single.netCashChange,    color: single.netCashChange >= 0 ? colors.success : colors.danger },
              ].map(k => (
                <Col xs={12} sm={6} key={k.label}>
                  <Card size="small" style={{ borderRadius: 8, textAlign: 'center' }} styles={{ body: { padding: '12px 8px' } }}>
                    <Statistic
                      title={<span style={{ fontSize: 11 }}>{k.label}</span>}
                      value={k.value} precision={2} prefix="Q"
                      valueStyle={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: k.color }}
                      formatter={v => Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
                    />
                  </Card>
                </Col>
              ))}
            </Row>

            <FlowSection title="Actividades de Operación" total={single.operating.total} color={colors.action}
              icon={<BankOutlined style={{ color: colors.action }} />}
              items={[{ label: 'Utilidad Neta del Período', amount: single.operating.netIncome }, ...single.operating.adjustments]}
            />
            <FlowSection title="Actividades de Inversión" total={single.investing.total} color={colors.muted}
              icon={<ArrowUpOutlined style={{ color: colors.muted }} />} items={single.investing.items}
            />
            <FlowSection title="Actividades de Financiación" total={single.financing.total} color={colors.accent}
              icon={<ArrowDownOutlined style={{ color: colors.accent }} />} items={single.financing.items}
            />

            <Card size="small"
              style={{ borderRadius: 8, background: single.netCashChange >= 0 ? colors.neutralSoft : colors.dangerSoft, border: `1px solid ${single.netCashChange >= 0 ? 'rgba(10,10,10,0.08)' : colors.dangerSoft}` }}
              styles={{ body: { padding: '12px 16px' } }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <Text strong style={{ fontSize: 13 }}>Cambio Neto en Efectivo</Text>
                  <div><Text type="secondary" style={{ fontSize: 11 }}>Operación + Inversión + Financiación</Text></div>
                </div>
                <Text strong style={{ fontVariantNumeric: 'tabular-nums', fontSize: 16, color: single.netCashChange >= 0 ? colors.success : colors.danger }}>
                  {fmtQ(single.netCashChange)}
                </Text>
              </div>
            </Card>

            {single.cashAccounts.length > 0 && (
              <Card size="small" title={<Text strong style={{ fontSize: 12 }}>Cuentas de Efectivo y Equivalentes</Text>}
                style={{ marginTop: 12, borderRadius: 8 }} styles={{ body: { padding: 0 } }}
              >
                <Table size="small" dataSource={single.cashAccounts} rowKey="code" pagination={false}
                  columns={[
                    { dataIndex: 'code', width: 110, render: (v: string) => <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, color: colors.muted }}>{v}</Text> },
                    { dataIndex: 'name', render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text> },
                    { dataIndex: 'change', width: 140, align: 'right' as const, render: (v: number) => <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: v >= 0 ? colors.success : colors.danger }}>{fmtQ(v)}</Text> },
                  ]}
                />
              </Card>
            )}
          </>
        )
      )}
    </ReportLayout>
  )
}
