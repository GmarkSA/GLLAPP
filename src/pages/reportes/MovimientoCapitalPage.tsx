import { useEffect, useState } from 'react'
import { Card, Col, Row, Typography, Statistic, Table, Space, Divider } from 'antd'
import { ArrowUpOutlined, ArrowDownOutlined, BarChartOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import ReportLayout from '../../components/ReportLayout'
import AccountDrilldownDrawer, { type DrilldownTarget } from '../../components/AccountDrilldownDrawer'
import { getMovimientoCapital, type MovimientoCapitalData } from '../../api/reportes'
import { useMonedaDeUnCorte, SwitchDeMoneda } from './useMonedaDelReporte'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Text, Title } = Typography

const fmtQ = (n: number) =>
  `Q ${n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const accentColor = (n: number) => (n >= 0 ? colors.success : colors.danger)

function CapitalRow({ label, value, indent = 0, highlight = false, border = false, onClick, fmt = fmtQ }: {
  label: string; value: number; indent?: number; highlight?: boolean; border?: boolean
  onClick?: () => void
  /** Cómo se escribe la cifra: depende de la moneda en que se esté viendo. */
  fmt?: (n: number) => string
}) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: `${highlight ? 10 : 6}px ${16 + indent * 16}px`,
        borderTop: border ? '2px solid rgba(10,10,10,0.08)' : undefined,
        background: highlight && value < 0 ? colors.dangerSoft : undefined,
        borderRadius: highlight ? 6 : 0,
        margin: highlight ? '4px 0' : 0,
        cursor: onClick ? 'pointer' : undefined,
      }}>
      <Text strong={highlight} style={{ fontSize: highlight ? 13 : 12, color: highlight ? (value >= 0 ? colors.ink : colors.danger) : colors.ink }}>
        {label}
      </Text>
      <Text strong={highlight} style={{
        fontVariantNumeric: 'tabular-nums', fontSize: highlight ? 14 : 12, color: value < 0 ? colors.danger : colors.ink,
        textDecoration: onClick ? 'underline' : undefined,
        textDecorationStyle: onClick ? 'dotted' : undefined,
      }}>
        {fmt(value)}
      </Text>
    </div>
  )
}

export default function MovimientoCapitalPage() {
  const [from,    setFrom]    = useState(dayjs().startOf('year').format('YYYY-MM-DD'))
  const [to,      setTo]      = useState(dayjs().format('YYYY-MM-DD'))
  /** Un solo corte: una sola tasa, la del día del corte. */
  const { moneda, setMoneda, fmt, cargando, sinTasa } = useMonedaDeUnCorte(to)
  const [data,    setData]    = useState<MovimientoCapitalData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const [drilldown, setDrilldown] = useState<DrilldownTarget | null>(null)

  const fetch = async (f: string, t: string) => {
    setLoading(true); setError(null)
    try {
      const res = await getMovimientoCapital({ fromDate: f, toDate: t })
      setData(res)
    } catch (e: any) {
      setError(mensajeDeError(e, 'No se pudo cargar el Movimiento de Capital'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetch(from, to) }, [from, to])

  return (
    <ReportLayout
      icon={<BarChartOutlined />}
      title="Movimiento de Capital"
      subtitle="Estado de Cambios en el Patrimonio · NIC 1"
      tipoExport="movimiento-capital"
      loading={loading}
      error={error}
      fromDate={from}
      toDate={to}
      onRangeChange={(f, t) => { setFrom(f); setTo(t) }}
      exportParams={{ fromDate: from, toDate: to }}
      extra={<SwitchDeMoneda moneda={moneda} onChange={setMoneda} cargando={cargando} sinTasa={sinTasa} />}
    >
      {data && (
        <>
          <Etiqueta style={{ marginBottom: 16 }}>Del {data.period.from} al {data.period.to}</Etiqueta>

          {/* KPI strip */}
          <Row gutter={12} style={{ marginBottom: 16 }}>
            {[
              { label: 'Saldo Inicial Capital', value: data.openingBalance,    color: colors.action },
              { label: 'Movimientos del Período', value: data.accounts.reduce((s: number, a: any) => s + a.balance, 0), color: colors.muted },
              { label: 'Utilidad del Período',  value: data.netIncomePeriod,  color: accentColor(data.netIncomePeriod) },
              { label: 'Saldo Final Capital',   value: data.closingBalance,   color: accentColor(data.closingBalance) },
            ].map(k => (
              <Col xs={12} sm={6} key={k.label}>
                <Card size="small" style={{ borderRadius: 8, textAlign: 'center' }} bodyStyle={{ padding: '12px 8px' }}>
                  {/* La cifra y su signo salen de la misma regla que el resto. */}
                  <Statistic
                    title={<span style={{ fontSize: 11 }}>{k.label}</span>}
                    value={k.value}
                    valueStyle={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: k.color }}
                    formatter={v => fmt(Number(v))}
                  />
                </Card>
              </Col>
            ))}
          </Row>

          {/* Summary reconciliation */}
          <Card
            size="small"
            title={<Text strong style={{ fontSize: 13 }}>Resumen de Capital</Text>}
            style={{ borderRadius: 8, marginBottom: 16 }}
            bodyStyle={{ padding: 0 }}
          >
            <CapitalRow fmt={fmt} label="Saldo inicial de Capital" value={data.openingBalance} />
            <Divider style={{ margin: 0 }} />
            {data.capitalContribuciones.accounts.length > 0 && (
              <>
                <div style={{ padding: '6px 16px', color: colors.muted, fontSize: 11, fontWeight: 600, background: colors.neutralSoft }}>
                  CAPITAL APORTADO
                </div>
                {data.capitalContribuciones.accounts.map((a: any) => (
                  <CapitalRow fmt={fmt} key={a.id} label={`${a.code} ${a.name}`} value={a.balance} indent={1}
                    onClick={() => setDrilldown({ accountId: a.id, accountName: a.name, fromDate: from, toDate: to })} />
                ))}
                <CapitalRow fmt={fmt} label="Subtotal Capital Aportado" value={data.capitalContribuciones.total} indent={0} />
              </>
            )}
            {data.utilidadesRetenidas.accounts.length > 0 && (
              <>
                <Divider style={{ margin: 0 }} />
                <div style={{ padding: '6px 16px', color: colors.muted, fontSize: 11, fontWeight: 600, background: colors.neutralSoft }}>
                  UTILIDADES RETENIDAS
                </div>
                {data.utilidadesRetenidas.accounts.map((a: any) => (
                  <CapitalRow fmt={fmt} key={a.id} label={`${a.code} ${a.name}`} value={a.balance} indent={1}
                    onClick={() => setDrilldown({ accountId: a.id, accountName: a.name, fromDate: from, toDate: to })} />
                ))}
                <CapitalRow fmt={fmt} label="Subtotal Utilidades Retenidas" value={data.utilidadesRetenidas.total} indent={0} />
              </>
            )}
            <Divider style={{ margin: 0 }} />
            <CapitalRow fmt={fmt} label="Utilidad / Pérdida del Período" value={data.netIncomePeriod} indent={1} />
            <CapitalRow fmt={fmt} label="SALDO FINAL DE CAPITAL" value={data.closingBalance} highlight border />
          </Card>

          {/* Movement detail */}
          {data.movements.length > 0 && (
            <Card
              size="small"
              title={<Text strong style={{ fontSize: 13 }}>Movimientos Detallados</Text>}
              style={{ borderRadius: 8 }}
              bodyStyle={{ padding: 0 }}
            >
              <ResponsiveTable
        scroll={{ y: 'calc(100vh - 330px)' }}
                size="small"
                dataSource={data.movements}
                rowKey={(r: any) => `${r.entry_number}-${r.code}`}
                pagination={{ pageSize: 25, showTotal: t => `${t} movimientos` }}
                columns={[
                  {
                    title: 'Fecha',
                    dataIndex: 'entry_date',
                    width: 100,
                    render: (v: string) => <Text style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>{v?.substring(0, 10)}</Text>,
                  },
                  {
                    title: 'Asiento',
                    dataIndex: 'entry_number',
                    width: 110,
                    render: (v: string) => <Text style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', color: colors.action }}>{v}</Text>,
                  },
                  {
                    title: 'Cuenta',
                    render: (_: any, r: any) => (
                      <div>
                        <Text style={{ fontSize: 12, fontWeight: 600 }}>{r.code}</Text>
                        <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>{r.name}</Text>
                      </div>
                    ),
                  },
                  {
                    title: 'Descripción',
                    dataIndex: 'description',
                    render: (v: string) => <Text style={{ fontSize: 11 }}>{v}</Text>,
                  },
                  {
                    title: 'Débito',
                    dataIndex: 'debit',
                    width: 110,
                    align: 'right' as const,
                    render: (v: number) => v > 0 ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{fmt(v)}</Text> : <Text type="secondary">—</Text>,
                  },
                  {
                    title: 'Crédito',
                    dataIndex: 'credit',
                    width: 110,
                    align: 'right' as const,
                    render: (v: number) => v > 0 ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{fmt(v)}</Text> : <Text type="secondary">—</Text>,
                  },
                  {
                    title: 'Movimiento',
                    dataIndex: 'net_movement',
                    width: 120,
                    align: 'right' as const,
                    render: (v: number) => (
                      <Space size={4}>
                        {v >= 0
                          ? <ArrowUpOutlined style={{ color: colors.success, fontSize: 10 }} />
                          : <ArrowDownOutlined style={{ color: colors.danger, fontSize: 10 }} />}
                        <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, color: accentColor(v) }}>
                          {fmt(Math.abs(v))}
                        </Text>
                      </Space>
                    ),
                  },
                ]}
              />
            </Card>
          )}
          <AccountDrilldownDrawer target={drilldown} onClose={() => setDrilldown(null)} />
        </>
      )}
    </ReportLayout>
  )
}
