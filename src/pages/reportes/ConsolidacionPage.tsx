import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  simulaciones, gastoParaIvaCero, type SimulacionDeFactura,
} from './simulacionFiscal'
import {
  ivaDelPeriodo, TITULO_IVA_PERIODO, AYUDA_IVA_PERIODO,
} from './ivaDelPeriodo'
import {
  Alert, Breadcrumb, Button, Card, Checkbox, Col, DatePicker, Empty, Modal,
  Row, Segmented, Space, Spin, Statistic, Table, Tabs, Tooltip, Typography,
} from 'antd'
import { ToolOutlined } from '@ant-design/icons'
import {
  ApartmentOutlined, ArrowLeftOutlined, BankOutlined, CheckCircleOutlined,
  DownloadOutlined, ExclamationCircleOutlined, FileTextOutlined, HomeOutlined,
  FundOutlined, RiseOutlined, SwapOutlined, WarningOutlined,
} from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import * as XLSX from 'xlsx'
import { useCompanyStore } from '../../store/companyStore'
import { companiesApi } from '../../api/companies'
import {
  getBalanceGeneral, getEstadoResultados, getPlanificacionFiscal,
  getFlujoCaja, getMovimientoCapital, getEliminacionIntercompany, getDetalleIva,
  type ConsolidacionQuery, type ResultadoConsolidado, type DetalleIva,
  type PlanificacionFiscal, type Recomendacion,
  type FlujoCaja, type MovimientoCapital, type EliminacionIntercompany,
} from '../../api/consolidacion'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Title, Text } = Typography

const Q = (n: number) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
const qStyle = { fontVariantNumeric: 'tabular-nums' as const }
const neg = (v: number) => v < 0 ? colors.danger : undefined
const posneg = (v: number) => v < 0 ? colors.danger : colors.success

type PeriodMode = 'mes' | 'trimestre' | 'año'

function computeRange(mode: PeriodMode, pick: Dayjs): { startDate: string; endDate: string; label: string } {
  if (mode === 'mes') {
    return {
      startDate: pick.startOf('month').format('YYYY-MM-DD'),
      endDate:   pick.endOf('month').format('YYYY-MM-DD'),
      label:     pick.format('MMMM YYYY'),
    }
  }
  if (mode === 'trimestre') {
    const q = Math.floor(pick.month() / 3)
    const start = pick.month(q * 3).startOf('month')
    const end   = pick.month(q * 3 + 2).endOf('month')
    return {
      startDate: start.format('YYYY-MM-DD'),
      endDate:   end.format('YYYY-MM-DD'),
      label:     `Q${q + 1} ${pick.year()}`,
    }
  }
  // año
  return {
    startDate: pick.startOf('year').format('YYYY-MM-DD'),
    endDate:   pick.endOf('year').format('YYYY-MM-DD'),
    label:     `Año ${pick.year()}`,
  }
}

// ── Tabla de filas consolidadas ────────────────────────────────────────────
function TablaConsolidada({ data, companyNames }: { data: ResultadoConsolidado; companyNames: Record<string, string> }) {
  const typeLabel: Record<string, string> = {
    asset: 'Activo', liability: 'Pasivo', equity: 'Capital',
    income: 'Ingresos', expense: 'Gastos', contra: 'Cuentas Contrarias',
  }

  const grouped: Record<string, any[]> = {}
  for (const r of data.filas) { (grouped[r.type] ??= []).push(r) }

  const allRows: any[] = []
  for (const [type, filas] of Object.entries(grouped)) {
    allRows.push({ _kind: 'hdr', key: `hdr_${type}`, accountName: typeLabel[type] ?? type })
    for (const f of filas) allRows.push({ ...f, _kind: 'acct', key: `${f.type}_${f.accountName}` })
    const sub: any = { _kind: 'sub', key: `sub_${type}`, accountName: `Total ${typeLabel[type] ?? type}`, porEmpresa: {}, total: 0, normalBalance: filas[0]?.normalBalance ?? 'debit' }
    for (const id of data.companyIds) sub.porEmpresa[id] = filas.reduce((s, f) => s + (f.porEmpresa[id] ?? 0), 0)
    sub.total = filas.reduce((s, f) => s + f.total, 0)
    allRows.push(sub)
  }

  const cols: any[] = [
    {
      title: 'Cuenta',
      dataIndex: 'accountName',
      width: 260,
      render: (v: string, r: any) => {
        if (r._kind === 'hdr') return <span style={{ fontWeight: 700, fontSize: 12, color: colors.inkSoft }}>{v}</span>
        if (r._kind === 'sub') return <span style={{ fontWeight: 600, fontSize: 12 }}>{v}</span>
        return (
          <span>
            <Text type="secondary" style={{ fontSize: 10, marginRight: 6 }}>{r.subType}</Text>
            <span style={{ fontSize: 12 }}>{v}</span>
          </span>
        )
      },
    },
    ...data.companyIds.map(id => ({
      title: <span style={{ fontSize: 11 }}>{companyNames[id] ?? id.slice(0, 8)}</span>,
      key: id,
      align: 'right' as const,
      width: 140,
      render: (_: any, r: any) => {
        if (r._kind === 'hdr') return null
        const v = r._kind === 'sub'
          ? (r.normalBalance === 'credit' ? -(r.porEmpresa[id] ?? 0) : (r.porEmpresa[id] ?? 0))
          : (r.normalBalance === 'credit' ? -(r.porEmpresa[id] ?? 0) : (r.porEmpresa[id] ?? 0))
        return <span style={{ ...qStyle, fontSize: 12, color: neg(v), fontWeight: r._kind === 'sub' ? 600 : 400 }}>{Q(v)}</span>
      },
    })),
    {
      title: 'Total',
      key: 'total',
      align: 'right' as const,
      width: 150,
      render: (_: any, r: any) => {
        if (r._kind === 'hdr') return null
        const v = r.normalBalance === 'credit' ? -r.total : r.total
        return <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: neg(v) ?? colors.inkSoft }}>{Q(v)}</span>
      },
    },
  ]

  return (
    <Table
      dataSource={allRows}
      columns={cols}
      size="small"
      rowKey="key"
      pagination={false}
      scroll={{ x: 'max-content' }}
      onRow={(r: any) => ({
        style: {
          background: r._kind === 'hdr' ? colors.neutralSoft : r._kind === 'sub' ? colors.neutralSoft : undefined,
          borderTop: r._kind === 'sub' ? `1px solid ${colors.borderStrong}` : undefined,
        },
      })}
    />
  )
}

// ── Panel de planificación fiscal ─────────────────────────────────────────
/**
 * Detalle del IVA de una empresa: qué documentos forman la cifra, qué incidencias
 * tienen y si lo del período ya se declaró. Se abre desde el cuadro.
 */
function DetalleIvaModal({ empresa, periodo, onClose }: {
  empresa: { companyId: string; legalName: string } | null
  periodo: { startDate: string; endDate: string }
  onClose: () => void
}) {
  const [detalle, setDetalle] = useState<DetalleIva | null>(null)
  const [cargando, setCargando] = useState(false)
  const [soloIncidencias, setSoloIncidencias] = useState(false)

  useEffect(() => {
    if (!empresa) { setDetalle(null); return }
    setCargando(true)
    getDetalleIva({ companyId: empresa.companyId, ...periodo })
      .then(setDetalle)
      .catch(() => setDetalle(null))
      .finally(() => setCargando(false))
  }, [empresa?.companyId, periodo.startDate, periodo.endDate])

  const documentos = (detalle?.documentos ?? [])
    .filter(d => !soloIncidencias || d.incidencias.length > 0)

  const estadoDeclaracion: Record<string, { color: string; texto: string }> = {
    presentada:      { color: 'green',  texto: 'Presentada' },
    poliza_generada: { color: 'blue',   texto: 'Póliza generada' },
    borrador:        { color: 'orange', texto: 'Borrador' },
  }

  return (
    <Modal
      open={!!empresa}
      onCancel={onClose}
      footer={null}
      width={1100}
      title={<span>Detalle del IVA — {empresa?.legalName}</span>}
      destroyOnClose
    >
      {cargando ? <Spin /> : !detalle ? <Empty description="Sin datos" /> : (
        <>
          <Row gutter={12} style={{ marginBottom: 14 }}>
            {[
              { t: 'IVA débito (ventas)',  v: detalle.resumen.ivaDebito,  c: colors.accent },
              { t: 'IVA crédito (compras)', v: detalle.resumen.ivaCredito, c: colors.success },
              { t: detalle.resumen.ivaNeto >= 0 ? 'IVA pagado' : 'IVA a favor', v: Math.abs(detalle.resumen.ivaNeto), c: detalle.resumen.ivaNeto >= 0 ? colors.accent : colors.success },
            ].map(x => (
              <Col span={8} key={x.t}>
                <Card size="small"><Statistic title={<span style={{ fontSize: 12 }}>{x.t}</span>} value={x.v}
                  prefix="Q" precision={2} valueStyle={{ color: x.c, fontSize: 16, ...qStyle }} /></Card>
              </Col>
            ))}
          </Row>

          {detalle.declaraciones.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <Text strong style={{ fontSize: 13 }}>Declaraciones del período</Text>
              <Table
                size="small" pagination={false} rowKey={r => `${r.anio}-${r.mes}`}
                dataSource={detalle.declaraciones}
                style={{ marginTop: 6 }}
                columns={[
                  { title: 'Período', render: (_, r) => `${String(r.mes).padStart(2, '0')}/${r.anio}` },
                  { title: 'Estado', render: (_, r) => {
                      const e = estadoDeclaracion[r.status] ?? { color: 'default', texto: r.status }
                      return <Etiqueta color={e.color}>{e.texto}</Etiqueta>
                    } },
                  { title: 'Débito declarado', align: 'right', render: (_, r) => <span style={qStyle}>{Q(r.ivaDebitoDeclarado)}</span> },
                  { title: 'Crédito declarado', align: 'right', render: (_, r) => <span style={qStyle}>{Q(r.ivaCreditoDeclarado)}</span> },
                  { title: 'Neto declarado', align: 'right', render: (_, r) => <span style={{ ...qStyle, fontWeight: 600 }}>{Q(r.ivaNetoDeclarado)}</span> },
                ]}
              />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Text strong style={{ fontSize: 13 }}>
              {detalle.resumen.documentos} documentos
            </Text>
            {detalle.resumen.conIncidencias > 0 && (
              <Etiqueta color="orange" style={{ cursor: 'pointer' }} onClick={() => setSoloIncidencias(v => !v)}>
                {detalle.resumen.conIncidencias} con incidencias {soloIncidencias ? '(mostrando solo estos)' : '— ver solo estos'}
              </Etiqueta>
            )}
            {detalle.resumen.sinContabilizar > 0 && (
              <Etiqueta color="red">{detalle.resumen.sinContabilizar} sin póliza</Etiqueta>
            )}
          </div>

          <Table
            size="small" rowKey="id" dataSource={documentos} pagination={{ pageSize: 15 }}
            columns={[
              { title: 'Documento', render: (_, r) => (
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>{r.numero}</span>
                    {r.esNotaCredito && <Etiqueta color="purple" style={{ marginLeft: 6, fontSize: 10 }}>N/C</Etiqueta>}
                    <div style={{ fontSize: 11, color: colors.muted }}>
                      {r.lado === 'venta' ? 'Venta' : 'Compra'} · {r.contraparte ?? '—'}{r.nit ? ` · NIT ${r.nit}` : ''}
                    </div>
                  </div>
                ) },
              { title: 'Fecha', dataIndex: 'fecha', width: 110, render: (v: string, r) => (
                  <div style={{ fontSize: 12 }}>
                    {dayjs(v).format('DD/MM/YYYY')}
                    {r.fechaContable && r.fechaContable.slice(0, 7) !== v.slice(0, 7) && (
                      <div style={{ fontSize: 10, color: colors.accent }}>contab. {dayjs(r.fechaContable).format('DD/MM/YYYY')}</div>
                    )}
                  </div>
                ) },
              { title: 'Base', dataIndex: 'base', align: 'right', render: (v: number, r) => (
                  <span style={{ ...qStyle, fontSize: 12 }}>{Q(r.esNotaCredito ? -v : v)}</span>
                ) },
              { title: 'IVA', dataIndex: 'iva', align: 'right', render: (v: number, r) => (
                  <span style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: r.lado === 'venta' ? colors.accent : colors.success }}>
                    {Q(r.esNotaCredito ? -v : v)}
                  </span>
                ) },
              { title: 'Revisar', render: (_, r) => r.incidencias.length === 0
                  ? <span style={{ fontSize: 11, color: colors.muted2 }}>—</span>
                  : <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {r.incidencias.map((i, k) => <Etiqueta key={k} color="orange" style={{ fontSize: 10, whiteSpace: 'normal' }}>{i}</Etiqueta>)}
                    </div> },
            ]}
          />
        </>
      )}
    </Modal>
  )
}

function PanelFiscal({ data }: { data: PlanificacionFiscal }) {
  const navigate      = useNavigate()
  const activeCompany = useCompanyStore(s => s.activeCompany)
  // Empresa cuyo IVA se está revisando en el detalle
  const [detalleDe, setDetalleDe] = useState<{ companyId: string; legalName: string } | null>(null)

  // Crear la factura sugerida: solo desde la empresa EMISORA (la factura se emite
  // con la empresa activa) — si está en otra, el botón lo indica en lugar de emitir mal.
  const crearFactura = (r: Recomendacion) => {
    const receptor = data.empresas.find(e => e.companyId === r.receptor?.id)
    navigate(`/ventas/facturas/nueva?icNit=${encodeURIComponent(receptor?.taxId ?? '')}`
      + `&icNombre=${encodeURIComponent(r.receptor?.nombre ?? '')}`
      + `&icBase=${r.montoSugerido ?? 0}`)
  }
  const prioridadColor = (p: string) => p === 'alta' ? 'red' : p === 'media' ? 'orange' : 'blue'

  // Cada empresa puede estar en un régimen distinto: la etiqueta del total solo
  // menciona los tramos si TODAS las que determinan ISR están en el Simplificado.
  const reglasIsr = new Set(data.empresas.filter(e => e.aplicaIsr).map(e => e.isrRegla ?? 'simplificado'))
  const tituloIsr = reglasIsr.size !== 1 ? ''
    : reglasIsr.has('sobre_utilidades') ? ' (25% s/ utilidades)'
    : ' (5% / 7%)'

  return (
    <div>
      <Row gutter={16} style={{ marginBottom: 20 }}>
        {[
          { title: 'Ingresos consolidados', value: data.totalIngresos, color: colors.success },
          { title: 'Compras realizadas',    value: data.totalGastos,   color: colors.danger },
          { title: 'Resultado consolidado', value: data.utilidadConsolidada, color: posneg(data.utilidadConsolidada) },
          { title: `ISR determinado${tituloIsr}`, value: data.isrDeterminadoTotal, color: colors.accent },
        ].map(s => (
          <Col span={6} key={s.title}>
            <Card size="small" style={{ borderRadius: 8 }}>
              <Statistic title={<span style={{ fontSize: 12 }}>{s.title}</span>} value={s.value}
                prefix="Q" precision={2} valueStyle={{ color: s.color, fontSize: 18, ...qStyle }} />
            </Card>
          </Col>
        ))}
      </Row>

      <Table
        dataSource={data.empresas}
        rowKey="companyId"
        size="small"
        pagination={false}
        style={{ marginBottom: 20 }}
        columns={[
          { title: 'Empresa', dataIndex: 'legalName', render: (v, r: any) => <><span style={{ fontSize: 12, fontWeight: 600 }}>{v}</span><div style={{ fontSize: 11, color: colors.muted }}>{r.regNombre} · NIT {r.taxId}</div></> },
          { title: <span title="Base del ISR del régimen de cada empresa: los ingresos facturados afectos (Opcional Simplificado) o la utilidad del período (Sobre las Utilidades).">Renta imponible</span>, dataIndex: 'rentaImponible', align: 'right',
            render: (v: number, r: any) => r.aplicaIsr
              ? <Tooltip title={r.isrRegla === 'sobre_utilidades'
                  ? 'Utilidad del período: ingresos y otros ingresos, menos costos, gastos y otros gastos.'
                  : 'Ingresos facturados afectos del período: sin exentas y menos notas de crédito.'}>
                  <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(v ?? 0)}</span></Tooltip>
              : <Tooltip title={`Ingresos contables del período: ${Q(r.ingresos ?? 0)}`}><span style={{ ...qStyle, fontSize: 12, color: colors.muted2 }}>{Q(v ?? 0)}</span></Tooltip> },
          { title: 'Compras realizadas', dataIndex: 'gastos', align: 'right', render: (v: number) => <span style={{ ...qStyle, fontSize: 12, color: colors.danger }}>{Q(v)}</span> },
          { title: <span title="Resultado contable del período: ingresos menos gastos según la contabilidad. No se calcula con la renta imponible, que es una base fiscal.">Resultado del período</span>,
            dataIndex: 'utilidad', align: 'right',
            render: (v: number, r: any) => (
              <Tooltip title={`Ingresos contables del período: ${Q(r.ingresos ?? 0)}`}>
                <span style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: posneg(v) }}>{Q(v)}</span>
              </Tooltip>
            ) },
          // IVA del período (mes / trimestre / año), misma base que la Declaración IVA: débito
          // (ventas), crédito (compras) y la variación = débito − crédito. Antes solo se veían el
          // crédito y el neto etiquetado "IVA por Pagar", que se leía como un saldo.
          // Las cifras de IVA se abren: muestran los documentos que las forman, sus
          // incidencias y si el período ya se declaró.
          { title: <span title="IVA débito fiscal de las ventas del período. Clic para ver los documentos.">IVA por Pagar (débito)</span>, dataIndex: 'ivaDebito', align: 'right',
            render: (v: number, r: any) => <a onClick={() => setDetalleDe({ companyId: r.companyId, legalName: r.legalName })}
              style={{ ...qStyle, fontSize: 12, color: colors.accent }}>{Q(v ?? 0)}</a> },
          { title: <span title="IVA crédito fiscal de las compras del período. Clic para ver los documentos.">IVA Crédito Fiscal</span>, dataIndex: 'ivaCredito', align: 'right',
            render: (v: number, r: any) => <a onClick={() => setDetalleDe({ companyId: r.companyId, legalName: r.legalName })}
              style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(v ?? 0)}</a> },
          { title: <span title="Saldo a favor que viene de la declaración del mes anterior al período. Reduce el IVA por pagar de este mes y ya está considerado en las recomendaciones.">Remanente mes anterior</span>, dataIndex: 'remanenteMesAnterior', align: 'right',
            render: (v: number) => (v ?? 0) > 0.005
              ? <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(v)}</span>
              : <span style={{ fontSize: 12, color: colors.muted2 }}>—</span> },
          /*
           * Entre paréntesis lo que queda POR PAGAR y con signo más el crédito
           * a favor, como en la columna de crédito fiscal. Antes decía
           * «Q 9,301.95 pagado» y «Q 2,691.52 a favor»: dos cifras positivas
           * que solo se distinguían por una palabra al final, así que había
           * que leer cada celda para saber de qué lado estaba.
           */
          { title: <span title={AYUDA_IVA_PERIODO}>{TITULO_IVA_PERIODO}</span>,
            dataIndex: 'ivaPorPagar', align: 'right',
            render: (v: number, r: any) => {
              const iva = ivaDelPeriodo(v)
              return (
                <a onClick={() => setDetalleDe({ companyId: r.companyId, legalName: r.legalName })}
                   style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: iva.color }}>
                  {iva.texto}
                </a>
              )
            } },
          // ISR del Opcional Simplificado: se paga sobre los INGRESOS facturados, no
          // sobre la utilidad, y el tramo del 5% es mensual. Se lee igual que el IVA:
          // lo determinado, lo que ya le retuvieron, y el saldo.
          { title: <span title="ISR del régimen de cada empresa: 5% / 7% sobre ingresos con tramo mensual (SAT-1311), o 25% sobre la utilidad del período (Sobre las Utilidades).">ISR determinado</span>, dataIndex: 'isrDeterminado', align: 'right',
            render: (v: number, r: any) => r.aplicaIsr
              ? <Tooltip title={r.isrRegla === 'sobre_utilidades'
                  ? `${r.isrTasa ?? 25}% sobre la utilidad del período. Es un impuesto anual: se paga en cuatro trimestres y se liquida al cierre.`
                  : '5% sobre los primeros Q30,000 de cada mes y 7% sobre el excedente (SAT-1311).'}>
                  <span style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: colors.accent }}>{Q(v ?? 0)}</span></Tooltip>
              : <Tooltip title="Este régimen no determina ISR"><span style={{ fontSize: 12, color: colors.muted2 }}>No aplica</span></Tooltip> },
          { title: <span title="Retenciones de ISR que ya le practicaron sus clientes en el período">ISR retenido</span>, dataIndex: 'isrRetenido', align: 'right',
            render: (v: number, r: any) => r.aplicaIsr
              ? <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(v ?? 0)}</span>
              : <span style={{ fontSize: 12, color: colors.muted2 }}>—</span> },
          // El ISR de este régimen es definitivo: lo retenido no queda a favor para otro
          // período, se paga el excedente y ese pago es gasto del período.
          { title: <span title="Determinado menos lo ya retenido: es lo que se paga. En este régimen el ISR es definitivo, no queda saldo a favor.">Excedente ISR pagado</span>, dataIndex: 'isrPorPagar', align: 'right',
            render: (v: number, r: any) => {
              if (!r.aplicaIsr) return <span style={{ fontSize: 12, color: colors.muted2 }}>—</span>
              const retenidoDeMas = (r.isrRetenido ?? 0) - (r.isrDeterminado ?? 0)
              const monto = <span style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: colors.accent }}>{Q(v ?? 0)}</span>
              if (retenidoDeMas <= 0.005) return monto
              return <Tooltip title={r.isrRegla === 'sobre_utilidades'
                ? `Le retuvieron ${Q(retenidoDeMas)} más que el impuesto determinado. En este régimen el ISR es anual: ese exceso se acredita en la liquidación del cierre.`
                : `Le retuvieron ${Q(retenidoDeMas)} más que el impuesto determinado. En este régimen no queda a favor.`}>{monto}</Tooltip>
            } },
        ]}
        summary={() => {
          /*
           * Lo que pasaría si se siguen las recomendaciones, debajo de las
           * empresas. La recomendación ya lo dice en su párrafo; puesto aquí
           * se lee de un vistazo, en las mismas columnas que el resto del
           * cuadro.
           */
          const sims = simulaciones(data.recomendaciones, data.empresas as any)
          if (!sims.length) return null

          return (
            <Table.Summary>
              {sims.map((sim: SimulacionDeFactura, i: number) => [
                /* Lo que pasa si la factura se emite dentro del grupo. */
                <Table.Summary.Row key={`sim-${i}`} style={{ background: colors.successSoft }}>
                  <Table.Summary.Cell index={0}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: colors.success }}>
                      Si {sim.emisor} factura a {sim.receptor}
                    </span>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="right">
                    <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(sim.base)}</span>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    <Tooltip title={`Factura: ${Q(sim.base)} + IVA ${Q(sim.iva)} = ${Q(sim.total)}`}>
                      <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>{Q(sim.total)}</span>
                    </Tooltip>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} />
                  <Table.Summary.Cell index={4} />
                  <Table.Summary.Cell index={5} align="right">
                    <span style={{ ...qStyle, fontSize: 12, color: colors.success }}>+{Q(sim.iva)}</span>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={6} />
                  <Table.Summary.Cell index={7} align="right">
                    <Tooltip title={`Antes: ${ivaDelPeriodo(sim.ivaAntes).texto}`}>
                      <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: colors.success }}>
                        {ivaDelPeriodo(sim.ivaDespues).texto}
                      </span>
                    </Tooltip>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={8} />
                  <Table.Summary.Cell index={9} />
                  <Table.Summary.Cell index={10} />
                </Table.Summary.Row>,

                /*
                 * La referencia: cuánto habría que gastar DE VERDAD para dejar
                 * el IVA en cero. Después de la factura entre empresas todavía
                 * queda saldo; borrarlo comprándole a un tercero cuesta nueve
                 * veces el impuesto que evita, y ese dinero sale del grupo.
                 */
                (() => {
                  const g = gastoParaIvaCero(sim)
                  if (!g) return null
                  return (
                    <Table.Summary.Row key={`ref-${i}`} style={{ background: colors.accentSoft }}>
                      <Table.Summary.Cell index={0}>
                        <span style={{ fontSize: 11, color: colors.ink }}>
                          Referencia — para dejar el IVA en cero, {sim.receptor} tendría
                          que comprarle a un tercero
                        </span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={1} align="right">
                        <span style={{ ...qStyle, fontSize: 12, color: colors.ink }}>{Q(g.base)}</span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={2} align="right">
                        <Tooltip title={`${Q(g.base)} + IVA ${Q(g.iva)}. Para no pagar ${Q(g.iva)} de impuesto hay que desembolsar ${Q(g.total)}, y ese dinero sale del grupo.`}>
                          <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: colors.ink }}>
                            {Q(g.total)}
                          </span>
                        </Tooltip>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={3} />
                      <Table.Summary.Cell index={4} />
                      <Table.Summary.Cell index={5} align="right">
                        <span style={{ ...qStyle, fontSize: 12, color: colors.ink }}>+{Q(g.iva)}</span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={6} />
                      <Table.Summary.Cell index={7} align="right">
                        <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: colors.ink }}>
                          {ivaDelPeriodo(0).texto}
                        </span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={8} />
                      <Table.Summary.Cell index={9} />
                      <Table.Summary.Cell index={10} />
                    </Table.Summary.Row>
                  )
                })(),
              ])}
            </Table.Summary>
          )
        }}
      />

      <DetalleIvaModal
        empresa={detalleDe}
        periodo={data.periodo}
        onClose={() => setDetalleDe(null)}
      />

      {data.recomendaciones.length === 0 ? (
        <Alert type="success" icon={<CheckCircleOutlined />} showIcon
          message="Sin oportunidades de optimización fiscal identificadas para este período." />
      ) : (
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <Text strong style={{ color: colors.inkSoft }}>Recomendaciones de planificación fiscal</Text>
          {data.recomendaciones.map((r: Recomendacion, i) => (
            <Alert key={i}
              type={r.prioridad === 'alta' ? 'error' : r.prioridad === 'media' ? 'warning' : 'info'}
              icon={r.tipo.startsWith('intercompany_billing') ? <RiseOutlined /> : <WarningOutlined />}
              showIcon style={{ borderRadius: 8 }}
              message={
                <Space>
                  <Etiqueta color={prioridadColor(r.prioridad)} style={{ fontSize: 10 }}>Prioridad {r.prioridad}</Etiqueta>
                  {r.ahorroEstimadoIsr && <Etiqueta color="green" style={{ fontSize: 10 }}>Ahorro ISR estimado: {Q(r.ahorroEstimadoIsr)}</Etiqueta>}
                  {r.ahorroEstimadoIva && <Etiqueta color="cyan" style={{ fontSize: 10 }}>Reduce IVA por pagar: {Q(r.ahorroEstimadoIva)}</Etiqueta>}
                </Space>
              }
              description={
                <div style={{ marginTop: 4 }}>
                  <div style={{ fontSize: 12, marginBottom: 4 }}>{r.descripcion}</div>
                  <Text type="secondary" style={{ fontSize: 11 }}>⚠ {r.nota}</Text>
                </div>
              }
              action={r.tipo.startsWith('intercompany_billing') && r.emisor && r.montoSugerido ? (
                activeCompany?.id === r.emisor.id ? (
                  <Button size="small" type="primary" onClick={() => crearFactura(r)}>
                    Crear factura
                  </Button>
                ) : (
                  <Tooltip title={`Cambia a la empresa ${r.emisor.nombre} (selector superior) para emitir esta factura`}>
                    <Button size="small" disabled>Crear factura</Button>
                  </Tooltip>
                )
              ) : undefined}
            />
          ))}
        </Space>
      )}
    </div>
  )
}

// ── Panel de Flujo de Caja ─────────────────────────────────────────────────
function PanelFlujoCaja({ data, companyNames }: { data: FlujoCaja; companyNames: Record<string, string> }) {
  const filas = [
    { label: 'Utilidad neta del período',          key: 'utilidad',    kind: 'acct' },
    { label: '(+/-) Variación Cuentas por Cobrar', key: 'arChange',    kind: 'acct' },
    { label: '(+/-) Variación Cuentas por Pagar',  key: 'apChange',    kind: 'acct' },
    { label: 'Flujo neto de operación',             key: 'operating',   kind: 'sub',  hdr: 'Actividades de Operación' },
    { label: 'Compra/venta de activos fijos',       key: 'faInvesting', kind: 'acct', hdr: 'Actividades de Inversión' },
    { label: 'Flujo neto de inversión',             key: 'investing',   kind: 'sub' },
    { label: '(+/-) Variación de Capital',          key: 'capChange',   kind: 'acct', hdr: 'Actividades de Financiamiento' },
    { label: 'Flujo neto de financiamiento',        key: 'financing',   kind: 'sub' },
    { label: 'FLUJO NETO TOTAL',                    key: 'netCash',     kind: 'grand' },
  ] as const

  // Insertar headers de sección
  const rows: any[] = []
  let lastHdr = ''
  for (const f of filas) {
    if ((f as any).hdr && (f as any).hdr !== lastHdr) {
      lastHdr = (f as any).hdr
      rows.push({ _kind: 'hdr', key: `hdr_${lastHdr}`, label: lastHdr })
    }
    rows.push({ ...f, _kind: f.kind })
  }

  const cols: any[] = [
    {
      title: 'Concepto', dataIndex: 'label', width: 280,
      render: (v: string, r: any) => {
        if (r._kind === 'hdr') return <span style={{ fontWeight: 700, fontSize: 12, color: colors.inkSoft }}>{v}</span>
        return <span style={{ fontSize: 12, fontWeight: r._kind !== 'acct' ? 600 : 400, paddingLeft: r._kind === 'acct' ? 12 : 0 }}>{v}</span>
      },
    },
    ...data.porEmpresa.map(e => ({
      title: <span style={{ fontSize: 11 }}>{companyNames[e.companyId] ?? e.companyId.slice(0, 8)}</span>,
      key: e.companyId, align: 'right' as const, width: 150,
      render: (_: any, r: any) => {
        if (r._kind === 'hdr') return null
        const v = Number((e as any)[r.key] ?? 0)
        return <span style={{ ...qStyle, fontSize: 12, fontWeight: r._kind !== 'acct' ? 600 : 400, color: r._kind !== 'acct' ? posneg(v) : neg(v) }}>{Q(v)}</span>
      },
    })),
    {
      title: 'Consolidado', key: 'consolidado', align: 'right' as const, width: 160,
      render: (_: any, r: any) => {
        if (r._kind === 'hdr') return null
        const v = Number((data.consolidado as any)[r.key] ?? 0)
        return <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: posneg(v) }}>{Q(v)}</span>
      },
    },
  ]

  return (
    <Table
      dataSource={rows}
      columns={cols}
      size="small"
      rowKey="key"
      pagination={false}
      scroll={{ x: 'max-content' }}
      onRow={(r: any) => ({
        style: {
          background: r._kind === 'hdr' ? colors.neutralSoft : r._kind === 'grand' ? colors.actionSoft : r._kind === 'sub' ? colors.neutralSoft : undefined,
          borderTop: r._kind === 'sub' || r._kind === 'grand' ? `1px solid ${colors.borderStrong}` : undefined,
          fontWeight: r._kind === 'grand' ? 700 : undefined,
        },
      })}
    />
  )
}

// ── Panel de Movimiento de Capital ─────────────────────────────────────────
function PanelMovimientoCapital({ data, companyNames }: { data: MovimientoCapital; companyNames: Record<string, string> }) {
  const filas = [
    { label: 'Saldo inicial de capital', key: 'saldoInicial',      kind: 'acct' },
    { label: '+ Utilidad del período',   key: 'utilidad',          kind: 'acct' },
    { label: '+ Movimientos de capital', key: 'movimientoCapital', kind: 'acct' },
    { label: 'SALDO FINAL DE CAPITAL',   key: 'saldoFinal',        kind: 'grand' },
  ]

  const cols: any[] = [
    {
      title: 'Concepto', dataIndex: 'label', width: 260,
      render: (v: string, r: any) => <span style={{ fontSize: 12, fontWeight: r.kind === 'grand' ? 700 : 400 }}>{v}</span>,
    },
    ...data.porEmpresa.map(e => ({
      title: <span style={{ fontSize: 11 }}>{companyNames[e.companyId] ?? e.companyId.slice(0, 8)}</span>,
      key: e.companyId, align: 'right' as const, width: 150,
      render: (_: any, r: any) => {
        const v = Number((e as any)[r.key] ?? 0)
        return <span style={{ ...qStyle, fontSize: 12, fontWeight: r.kind === 'grand' ? 700 : 400, color: neg(v) }}>{Q(v)}</span>
      },
    })),
    {
      title: 'Consolidado', key: 'consolidado', align: 'right' as const, width: 160,
      render: (_: any, r: any) => {
        const v = Number((data.consolidado as any)[r.key] ?? 0)
        return <span style={{ ...qStyle, fontSize: 12, fontWeight: 700, color: posneg(v) }}>{Q(v)}</span>
      },
    },
  ]

  return (
    <div>
      <Table
        dataSource={filas}
        columns={cols}
        size="small"
        rowKey="key"
        pagination={false}
        scroll={{ x: 'max-content' }}
        onRow={(r: any) => ({
          style: {
            background: r.kind === 'grand' ? colors.actionSoft : undefined,
            borderTop: r.kind === 'grand' ? `2px solid ${colors.ink}` : undefined,
          },
        })}
      />

      {data.porEmpresa.some(e => e.movimientos.length > 0) && (
        <div style={{ marginTop: 20 }}>
          <Text strong style={{ display: 'block', marginBottom: 12, fontSize: 12, color: colors.inkSoft }}>
            Detalle de movimientos de capital por empresa
          </Text>
          <Row gutter={[16, 16]}>
            {data.porEmpresa.filter(e => e.movimientos.length > 0).map(e => (
              <Col key={e.companyId} xs={24} md={12}>
                <Card size="small" title={<span style={{ fontSize: 12 }}>{companyNames[e.companyId] ?? e.companyId}</span>} style={{ borderRadius: 8 }}>
                  <Table
                    dataSource={e.movimientos}
                    rowKey="code"
                    size="small"
                    pagination={false}
                    showHeader={false}
                    columns={[
                      { dataIndex: 'code', width: 80, render: (v: string) => <Text type="secondary" style={{ fontSize: 11 }}>{v}</Text> },
                      { dataIndex: 'name', render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span> },
                      { dataIndex: 'movimiento', align: 'right', render: (v: number) => <span style={{ ...qStyle, fontSize: 12, color: posneg(v) }}>{Q(v)}</span> },
                    ]}
                  />
                </Card>
              </Col>
            ))}
          </Row>
        </div>
      )}
    </div>
  )
}

// ── Panel de Eliminación Intercompany ─────────────────────────────────────
function PanelIntercompany({ data, companyNames }: { data: EliminacionIntercompany; companyNames: Record<string, string> }) {
  return (
    <div>
      <Row gutter={16} style={{ marginBottom: 20 }}>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic title={<span style={{ fontSize: 12 }}>Transacciones intercompany</span>}
              value={data.transacciones.length} valueStyle={{ color: colors.inkSoft, fontSize: 24 }} />
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic title={<span style={{ fontSize: 12 }}>Total a eliminar</span>}
              value={data.totalEliminado} prefix="Q" precision={2}
              valueStyle={{ color: data.totalEliminado > 0 ? colors.accent : colors.muted, fontSize: 18, ...qStyle }} />
          </Card>
        </Col>
      </Row>

      {data.transacciones.length === 0 ? (
        <Alert type="success" icon={<CheckCircleOutlined />} showIcon
          message={<span style={{ fontSize: 12 }}>{data.nota ?? 'No se encontraron transacciones intercompany en el período seleccionado.'}</span>} />
      ) : (
        <>
          <Alert type="warning" icon={<WarningOutlined />} showIcon style={{ marginBottom: 16, borderRadius: 8 }}
            message={<span style={{ fontSize: 12 }}>{data.nota}</span>} />
          <Table
            dataSource={data.transacciones}
            rowKey="invoiceNumber"
            size="small"
            pagination={false}
            scroll={{ x: 'max-content' }}
            columns={[
              { title: 'Fecha',    dataIndex: 'fecha',               width: 100, render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span> },
              { title: 'Número',   dataIndex: 'invoiceNumber',        width: 120, render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span> },
              { title: 'Emisor',   dataIndex: 'emisorNombre',         render: (v, r: any) => <span style={{ fontSize: 12 }}>{companyNames[r.emisorId] ?? v}</span> },
              { title: 'Receptor', dataIndex: 'receptorEmpresaNombre',render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span> },
              { title: 'NIT',      dataIndex: 'receptorNit',          width: 110, render: (v: string) => <Text type="secondary" style={{ fontSize: 11 }}>{v}</Text> },
              { title: 'Moneda',   dataIndex: 'currency',             width: 80, align: 'center', render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span> },
              { title: 'Total',    dataIndex: 'total',                align: 'right', width: 140,
                render: (v: number) => <span style={{ ...qStyle, fontSize: 12, fontWeight: 600, color: colors.accent }}>{Q(v)}</span> },
            ]}
          />
        </>
      )}
    </div>
  )
}

// ── Exportar a Excel ───────────────────────────────────────────────────────
function exportarExcel(params: {
  periodo: string
  companyNames: Record<string, string>
  bgData:  ResultadoConsolidado    | null
  erData:  ResultadoConsolidado    | null
  pfData:  PlanificacionFiscal     | null
  fcData:  FlujoCaja               | null
  mcData:  MovimientoCapital       | null
  icData:  EliminacionIntercompany | null
}) {
  const wb = XLSX.utils.book_new()
  const { periodo, companyNames, bgData, erData, pfData, fcData, mcData, icData } = params

  const toSheet = (filas: ResultadoConsolidado) => {
    const headers = ['Tipo', 'SubTipo', 'Cuenta', ...filas.companyIds.map(id => companyNames[id] ?? id), 'Total']
    const rows = filas.filas.map(f => [
      f.type, f.subType, f.accountName,
      ...filas.companyIds.map(id => f.porEmpresa[id] ?? 0),
      f.total,
    ])
    return XLSX.utils.aoa_to_sheet([headers, ...rows])
  }

  if (bgData) XLSX.utils.book_append_sheet(wb, toSheet(bgData), 'Balance General')
  if (erData) XLSX.utils.book_append_sheet(wb, toSheet(erData), 'Est. Resultados')

  if (pfData) {
    const headers = ['Empresa', 'NIT', 'Régimen', 'Renta imponible', 'Compras realizadas', 'Resultado del período', 'IVA por Pagar (débito)', 'IVA Crédito Fiscal', 'Remanente mes anterior', `${TITULO_IVA_PERIODO} (positivo = por pagar)`, 'ISR determinado', 'ISR retenido', 'Excedente ISR pagado']
    const rows = pfData.empresas.map(e => [e.legalName, e.taxId, e.regNombre, e.rentaImponible, e.gastos, e.utilidad, e.ivaDebito ?? 0, e.ivaCredito ?? 0, e.remanenteMesAnterior ?? 0, e.ivaPorPagar ?? 0, e.aplicaIsr ? e.isrDeterminado : 'No aplica', e.aplicaIsr ? e.isrRetenido : '', e.aplicaIsr ? e.isrPorPagar : ''])
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'Plan. Fiscal')
  }

  if (fcData) {
    const empHeaders = fcData.porEmpresa.map(e => companyNames[e.companyId] ?? e.companyId)
    const keys = ['utilidad','arChange','apChange','operating','faInvesting','investing','capChange','financing','netCash'] as const
    const labels: Record<string, string> = { utilidad:'Utilidad neta', arChange:'Var. CxC', apChange:'Var. CxP', operating:'Flujo operación', faInvesting:'Activos fijos', investing:'Flujo inversión', capChange:'Var. capital', financing:'Flujo financiamiento', netCash:'Flujo neto total' }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Concepto', ...empHeaders, 'Consolidado'],
      ...keys.map(k => [labels[k], ...fcData.porEmpresa.map(e => (e as any)[k] ?? 0), (fcData.consolidado as any)[k] ?? 0]),
    ]), 'Flujo de Caja')
  }

  if (mcData) {
    const empHeaders = mcData.porEmpresa.map(e => companyNames[e.companyId] ?? e.companyId)
    const keys = ['saldoInicial','utilidad','movimientoCapital','saldoFinal'] as const
    const labels: Record<string, string> = { saldoInicial:'Saldo inicial', utilidad:'Utilidad', movimientoCapital:'Movimientos capital', saldoFinal:'Saldo final' }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Concepto', ...empHeaders, 'Consolidado'],
      ...keys.map(k => [labels[k], ...mcData.porEmpresa.map(e => (e as any)[k] ?? 0), (mcData.consolidado as any)[k] ?? 0]),
    ]), 'Mov. Capital')
  }

  if (icData && icData.transacciones.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Fecha','Número','Emisor','Receptor','NIT','Moneda','Total'],
      ...icData.transacciones.map(t => [t.fecha, t.invoiceNumber, t.emisorNombre, t.receptorEmpresaNombre, t.receptorNit, t.currency, t.total]),
    ]), 'Intercompany')
  }

  XLSX.writeFile(wb, `Consolidacion_${periodo.replace(/\s/g, '_')}.xlsx`)
}

// ── Página principal ───────────────────────────────────────────────────────
export default function ConsolidacionPage() {
  const navigate = useNavigate()
  const { companies, activeCompany, loadCompanies } = useCompanyStore()

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [mode, setMode]               = useState<PeriodMode>('mes')
  const [pick, setPick]               = useState(dayjs().subtract(1, 'month'))
  const [activeTab, setActiveTab]     = useState('balance')

  const [bgData, setBgData] = useState<ResultadoConsolidado    | null>(null)
  const [erData, setErData] = useState<ResultadoConsolidado    | null>(null)
  const [pfData, setPfData] = useState<PlanificacionFiscal     | null>(null)
  const [fcData, setFcData] = useState<FlujoCaja               | null>(null)
  const [mcData, setMcData] = useState<MovimientoCapital       | null>(null)
  const [icData, setIcData] = useState<EliminacionIntercompany | null>(null)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)
  const [migrando, setMigrando] = useState(false)
  const autoSelected = useRef(false)

  useEffect(() => {
    loadCompanies()
  }, [])

  // Auto-seleccionar la empresa activa la primera vez que se cargan las empresas
  useEffect(() => {
    if (autoSelected.current || companies.length === 0 || selectedIds.length > 0) return
    if (activeCompany) {
      autoSelected.current = true
      setSelectedIds([activeCompany.id])
    }
  }, [companies, activeCompany, selectedIds])

  const companyNames: Record<string, string> = Object.fromEntries(
    companies.map(c => [c.id, c.tradeName || c.legalName])
  )
  const activeCompanies = companies.filter(c => (c as any).isActive !== false)
  // El límite para consolidar es cuántas empresas existen — el plan ya controló la creación
  const maxCompanies = Math.max(activeCompanies.length, 2)

  const toggleEmpresa = (id: string) =>
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id)
        : prev.length >= maxCompanies ? prev
        : [...prev, id]
    )

  const range = computeRange(mode, pick)

  const generar = useCallback(async () => {
    if (selectedIds.length < 2) return
    const { startDate, endDate } = computeRange(mode, pick)
    const q: ConsolidacionQuery = { companyIds: selectedIds, startDate, endDate }
    setLoading(true); setError(null)
    try {
      const results = await Promise.allSettled([
        getBalanceGeneral(q), getEstadoResultados(q), getPlanificacionFiscal(q),
        getFlujoCaja(q), getMovimientoCapital(q), getEliminacionIntercompany(q),
      ])
      const ok = <T,>(r: PromiseSettledResult<T>): T | null =>
        r.status === 'fulfilled' ? r.value : null
      const [bgR, erR, pfR, fcR, mcR, icR] = results
      const bg = ok(bgR); const er = ok(erR); const pf = ok(pfR)
      const fc = ok(fcR); const mc = ok(mcR); const ic = ok(icR)
      setBgData(bg); setErData(er); setPfData(pf); setFcData(fc); setMcData(mc); setIcData(ic)

      // Si algún endpoint F1/F2 falló con error no-404, mostrar el error
      const f12Errors = [bgR, erR, pfR].filter(
        r => r.status === 'rejected' && (r as any).reason?.response?.status !== 404
      )
      if (f12Errors.length > 0) {
        const firstErr = (f12Errors[0] as PromiseRejectedResult).reason
        setError(firstErr?.response?.data?.message ?? 'Error al generar el reporte consolidado')
      }

      // Detectar si todos los resultados están vacíos — posible causa: companyId NULL en asientos
      const sinDatos = (!bg?.filas?.length) && (!er?.filas?.length)
      if (sinDatos && f12Errors.length === 0) {
        const diag: any = await companiesApi.diagnoseData().catch(() => null)
        const hayLegacy = diag && Object.values(diag).some((v: any) =>
          Array.isArray(v) && v.some((r: any) => r.companyId === null && Number(r.total) > 0)
        )
        if (hayLegacy) {
          // Empresa principal (default o primera seleccionada) a la que migrar los datos legados
          const targetId = selectedIds[0]
          const targetName = companies.find(c => c.id === targetId)?.tradeName
            ?? companies.find(c => c.id === targetId)?.legalName
            ?? targetId
          Modal.confirm({
            title: 'Asientos sin empresa asignada detectados',
            content: (
              <div>
                <p style={{ marginBottom: 8 }}>
                  Se encontraron registros contables sin empresa asignada.
                  Esto ocurre cuando los datos fueron creados antes de activar el módulo multi-empresa.
                </p>
                <p style={{ marginBottom: 0 }}>
                  ¿Deseas asignar esos registros a <strong>{targetName}</strong> para incluirlos en
                  la consolidación? Esta acción es reversible solo manualmente.
                </p>
              </div>
            ),
            okText: `Migrar a ${targetName}`,
            cancelText: 'Cancelar',
            okButtonProps: { danger: false },
            icon: <ToolOutlined />,
            width: 520,
            onOk: async () => {
              setMigrando(true)
              try {
                await companiesApi.migrateLegacy(targetId)
                setError(null)
                // Re-generar automáticamente tras la migración — también con allSettled
                const q2: ConsolidacionQuery = { companyIds: selectedIds, startDate, endDate }
                const r2 = await Promise.allSettled([
                  getBalanceGeneral(q2), getEstadoResultados(q2), getPlanificacionFiscal(q2),
                  getFlujoCaja(q2), getMovimientoCapital(q2), getEliminacionIntercompany(q2),
                ])
                setBgData(ok(r2[0])); setErData(ok(r2[1])); setPfData(ok(r2[2]))
                setFcData(ok(r2[3])); setMcData(ok(r2[4])); setIcData(ok(r2[5]))
              } catch {
                setError('Error al migrar datos legados. Inténtalo desde Configuración → Empresas.')
              } finally {
                setMigrando(false)
              }
            },
          })
        }
      }
    } catch (e: any) {
      setError(mensajeDeError(e, 'No se pudo generar el reporte consolidado'))
    } finally {
      setLoading(false)
    }
  }, [selectedIds, mode, pick])

  const hayResultados = bgData || erData || pfData

  return (
    <div style={{ background: colors.surface, borderRadius: 12, padding: 24, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <Space align="start">
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/reportes')} style={{ marginTop: 2 }} />
          <span style={{ fontSize: 22, color: colors.action, lineHeight: 1, display: 'flex', alignItems: 'center' }}><ApartmentOutlined /></span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16, color: colors.ink }}>Consolidación Financiera</div>
            <Text type="secondary" style={{ fontSize: 12 }}>Reportes consolidados multi-empresa: balance, resultados, fiscal, flujo y capital</Text>
          </div>
        </Space>
      </div>

      {/* Selector de empresas y período */}
      <Card size="small" style={{ borderRadius: 8, marginBottom: 20 }}>
        <Row gutter={[24, 16]} align="middle">
          <Col xs={24} md={12}>
            <Text strong style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
              Empresas a consolidar
              <Text type="secondary" style={{ fontWeight: 400, marginLeft: 8, fontSize: 11 }}>
                seleccionadas: {selectedIds.length} de {activeCompanies.length}
              </Text>
            </Text>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {activeCompanies.map(c => {
                const checked  = selectedIds.includes(c.id)
                const disabled = !checked && selectedIds.length >= maxCompanies
                return (
                  <div key={c.id} onClick={() => !disabled && toggleEmpresa(c.id)}
                    style={{
                      border: `2px solid ${checked ? colors.action : colors.borderStrong}`,
                      borderRadius: 8, padding: '6px 12px',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      background: checked ? colors.actionSoft : colors.neutralSoft,
                      opacity: disabled ? 0.5 : 1,
                      transition: 'all 0.15s',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}
                  >
                    <Checkbox checked={checked} disabled={disabled} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{c.tradeName || c.legalName}</div>
                      <div style={{ fontSize: 11, color: colors.muted }}>{(c as any).taxId ?? ''}</div>
                    </div>
                  </div>
                )
              })}
              {activeCompanies.length === 0 && <Text type="secondary" style={{ fontSize: 12 }}>No hay empresas activas en este tenant.</Text>}
            </div>
          </Col>

          <Col xs={24} md={8}>
            <Text strong style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>Período</Text>
            <Space direction="vertical" size={6} style={{ width: '100%' }}>
              <Segmented
                size="small"
                value={mode}
                onChange={v => setMode(v as PeriodMode)}
                options={[
                  { label: 'Mes',       value: 'mes' },
                  { label: 'Trimestre', value: 'trimestre' },
                  { label: 'Año',       value: 'año' },
                ]}
                style={{ width: '100%' }}
              />
              {mode === 'mes' && (
                <DatePicker picker="month" value={pick} onChange={v => v && setPick(v)}
                  format="MMMM YYYY" style={{ width: '100%' }} disabledDate={d => d.isAfter(dayjs())} />
              )}
              {mode === 'trimestre' && (
                <DatePicker picker="quarter" value={pick} onChange={v => v && setPick(v)}
                  format="[Q]Q YYYY" style={{ width: '100%' }} disabledDate={d => d.isAfter(dayjs())} />
              )}
              {mode === 'año' && (
                <DatePicker picker="year" value={pick} onChange={v => v && setPick(v)}
                  format="YYYY" style={{ width: '100%' }} disabledDate={d => d.isAfter(dayjs())} />
              )}
            </Space>
          </Col>

          <Col xs={24} md={4}>
            <Button type="primary" block size="middle" icon={<FileTextOutlined />}
              disabled={selectedIds.length < 2} loading={loading || migrando} onClick={generar}
              style={{ marginTop: 22 }}>
              Generar
            </Button>
            {selectedIds.length < 2 && (
              <Text type="secondary" style={{ fontSize: 11, display: 'block', textAlign: 'center', marginTop: 4 }}>
                Mínimo 2 empresas
              </Text>
            )}
          </Col>
        </Row>
      </Card>

      {error && <Alert type="error" message={error} style={{ marginBottom: 16, borderRadius: 8 }} showIcon />}

      {(loading || migrando) && (
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <Spin size="large" />
          <div style={{ marginTop: 12, color: colors.muted, fontSize: 12 }}>
            {migrando ? 'Migrando datos legados y consolidando…' : 'Consolidando datos…'}
          </div>
        </div>
      )}

      {/* Resultados */}
      {!loading && !migrando && hayResultados && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Período: <strong>{range.label}</strong> ({range.startDate} → {range.endDate}) ·
              Empresas: <strong>{selectedIds.map(id => companyNames[id] ?? id).join(', ')}</strong>
            </Text>
            <Button icon={<DownloadOutlined />} size="small"
              onClick={() => exportarExcel({ periodo: range.label, companyNames, bgData, erData, pfData, fcData, mcData, icData })}>
              Exportar Excel
            </Button>
          </div>

          <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
            {
              key: 'balance',
              label: <span style={{ fontSize: 13 }}><BankOutlined /> Balance General</span>,
              children: bgData ? <TablaConsolidada data={bgData} companyNames={companyNames} /> : <Empty description="Sin datos" />,
            },
            {
              key: 'resultados',
              label: <span style={{ fontSize: 13 }}><RiseOutlined /> Estado de Resultados</span>,
              children: erData ? <TablaConsolidada data={erData} companyNames={companyNames} /> : <Empty description="Sin datos" />,
            },
            {
              key: 'fiscal',
              label: (
                <span style={{ fontSize: 13 }}>
                  <ExclamationCircleOutlined /> Planificación Fiscal
                  {pfData?.recomendaciones?.length
                    ? <Etiqueta color="orange" style={{ marginLeft: 6, fontSize: 10 }}>{pfData.recomendaciones.length}</Etiqueta>
                    : null}
                </span>
              ),
              children: pfData ? <PanelFiscal data={pfData} /> : <Empty description="Sin datos" />,
            },
            {
              key: 'flujo',
              label: <span style={{ fontSize: 13 }}><FundOutlined /> Flujo de Caja</span>,
              children: fcData ? <PanelFlujoCaja data={fcData} companyNames={companyNames} /> : <Empty description="Sin datos" />,
            },
            {
              key: 'capital',
              label: <span style={{ fontSize: 13 }}><BankOutlined /> Mov. Capital</span>,
              children: mcData ? <PanelMovimientoCapital data={mcData} companyNames={companyNames} /> : <Empty description="Sin datos" />,
            },
            {
              key: 'intercompany',
              label: (
                <span style={{ fontSize: 13 }}>
                  <SwapOutlined /> Intercompany
                  {icData && icData.transacciones.length > 0
                    ? <Etiqueta color="orange" style={{ marginLeft: 6, fontSize: 10 }}>{icData.transacciones.length}</Etiqueta>
                    : null}
                </span>
              ),
              children: icData ? <PanelIntercompany data={icData} companyNames={companyNames} /> : <Empty description="Sin datos" />,
            },
          ]} />
        </div>
      )}

      {!loading && !migrando && !hayResultados && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: colors.muted2 }}>
          <ApartmentOutlined style={{ fontSize: 56, display: 'block', marginBottom: 16 }} />
          <Text type="secondary" style={{ fontSize: 13 }}>Selecciona al menos 2 empresas y el período, luego haz clic en Generar.</Text>
          {companies.length > 0 && selectedIds.length === 1 && (
            <div style={{ marginTop: 12 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Tienes 1 empresa seleccionada — selecciona al menos una más para habilitar la consolidación.
              </Text>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
