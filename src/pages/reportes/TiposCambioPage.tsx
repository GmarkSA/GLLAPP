import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Col, DatePicker, Row, Space, Statistic, Table, Typography, message } from 'antd'
import { ArrowLeftOutlined, DollarOutlined, FileExcelOutlined, HistoryOutlined, SyncOutlined } from '@ant-design/icons'
import type { RangePickerProps } from 'antd/es/date-picker'
import * as XLSX from 'xlsx'
import dayjs from 'dayjs'
import { getExchangeRateHistory, importarHistorialBanguat, syncBanguatRate, type CurrencyExchangeRate } from '../../api/monedas'
import { getApiError } from '../../api/axios'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import { colors } from '../../styles/theme'
import { Etiqueta } from '../../components/ui'

const { Title, Text } = Typography

/**
 * Reportes › Tipos de cambio — historial USD/GTQ alimentado por Banguat.
 * Configuración › Monedas solo agrega/activa la moneda; desde ese día el cron
 * diario registra la tasa oficial y aquí se consulta, filtra y exporta.
 */
export default function TiposCambioPage() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<CurrencyExchangeRate[]>([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [trayendo, setTrayendo] = useState(false)
  const [range, setRange] = useState<[string, string] | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getExchangeRateHistory('USD', 365)
      setRows(Array.isArray(data) ? data : [])
    } catch { setRows([]) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const filtered = useMemo(() => {
    if (!range) return rows
    const [a, b] = range
    return rows.filter(r => {
      const d = dayjs(r.effectiveDate).format('YYYY-MM-DD')
      return d >= a && d <= b
    })
  }, [rows, range])

  // KPIs: última tasa oficial, variación vs día anterior y promedio de los últimos 30 registros
  const kpi = useMemo(() => {
    const sorted = [...rows].sort((x, y) => String(y.effectiveDate).localeCompare(String(x.effectiveDate)))
    const ultimo = sorted[0]; const previo = sorted[1]
    const oficial = (r?: CurrencyExchangeRate) => r?.officialRate ? Number(r.officialRate) : null
    const u = oficial(ultimo); const p = oficial(previo)
    const ult30 = sorted.slice(0, 30).map(oficial).filter((v): v is number => v != null)
    return {
      fecha:     ultimo ? dayjs(ultimo.effectiveDate).format('DD/MM/YYYY') : '—',
      ultimo:    u,
      variacion: u != null && p != null ? u - p : null,
      promedio:  ult30.length ? ult30.reduce((s, v) => s + v, 0) / ult30.length : null,
    }
  }, [rows])

  const handleSync = async () => {
    setSyncing(true)
    try {
      const r = await syncBanguatRate()
      message.success(`Banguat actualizado: 1 USD = ${Number(r.banguatRate ?? r.rate).toFixed(6)} GTQ`)
      await load()
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo sincronizar con Banguat'))
    } finally { setSyncing(false) }
  }

  /**
   * Trae de Banguat los días que falten. Un cliente que entra a mitad de año no
   * tiene las tasas de los meses anteriores y sus facturas en dólares las necesitan.
   * Sin rango seleccionado, se trae el año en curso.
   */
  const handleHistorial = async () => {
    const [desde, hasta] = range ?? [dayjs().startOf('year').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')]
    setTrayendo(true)
    try {
      const r = await importarHistorialBanguat(desde, hasta)
      const partes = [`${r.registrados} días nuevos`]
      if (r.actualizados) partes.push(`${r.actualizados} actualizados`)
      if (r.respetadosManual) partes.push(`${r.respetadosManual} con tasa manual, sin tocar`)
      message.success(`Historial de Banguat ${dayjs(desde).format('DD/MM/YYYY')} a ${dayjs(hasta).format('DD/MM/YYYY')}: ${partes.join(' · ')}`, 6)
      await load()
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo traer el historial de Banguat'))
    } finally { setTrayendo(false) }
  }

  const handleExcel = () => {
    const data = filtered.map(r => ({
      Fecha: dayjs(r.effectiveDate).format('DD/MM/YYYY'),
      'GTQ → USD': Number(r.rate),
      'Oficial Banguat (1 USD = GTQ)': r.officialRate ? Number(r.officialRate) : '',
      Fuente: r.source,
    }))
    const ws = XLSX.utils.json_to_sheet(data)
    ws['!cols'] = [{ wch: 12 }, { wch: 16 }, { wch: 28 }, { wch: 10 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Tipos de cambio')
    XLSX.writeFile(wb, `tipos-de-cambio-usd-gtq-${dayjs().format('YYYY-MM-DD')}.xlsx`)
  }

  // Las fechas se guardan en YYYY-MM-DD: el segundo argumento viene con el `format`
  // de la pantalla (DD/MM/YYYY) y comparado contra YYYY-MM-DD no filtraba nada.
  const onRange: RangePickerProps['onChange'] = (dates) =>
    setRange(dates?.[0] && dates?.[1]
      ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
      : null)

  const fmt6 = (v: number | null) => v == null ? '—' : `Q ${v.toFixed(6)}`

  return (
    <div style={{ padding: '24px 28px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/reportes')} style={{ marginTop: 2 }} />
          <DollarOutlined style={{ fontSize: 22, color: colors.action }} />
          <div>
            <Title level={4} style={{ margin: 0, color: colors.ink }}>Tipos de cambio</Title>
            <Text type="secondary" style={{ fontSize: 12 }}>
              USD / GTQ · tasa oficial del Banco de Guatemala, registrada diariamente desde que se activa la moneda USD
            </Text>
          </div>
        </div>
        <Space wrap>
          <DatePicker.RangePicker size="small" onChange={onRange} format="DD/MM/YYYY" />
          <Button icon={<SyncOutlined />} loading={syncing} onClick={handleSync}>Actualizar Banguat</Button>
          <Button icon={<HistoryOutlined />} loading={trayendo} onClick={handleHistorial}
            title="Trae de Banguat las tasas del rango seleccionado (o del año en curso) y llena los días que falten">
            Traer historial
          </Button>
          <Button icon={<FileExcelOutlined />} style={{ color: colors.success, borderColor: colors.success }} onClick={handleExcel}>Excel</Button>
        </Space>
      </div>

      <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={8}>
          <Card size="small" style={{ borderLeft: `4px solid ${colors.action}` }}>
            <Statistic title={<Text style={{ fontSize: 11, color: colors.muted }}>Último tipo de cambio · {kpi.fecha}</Text>}
              value={fmt6(kpi.ultimo)} valueStyle={{ fontSize: 18, color: colors.action }} />
            <Text style={{ fontSize: 11, color: colors.muted }}>1 USD en quetzales</Text>
          </Card>
        </Col>
        <Col xs={12} md={8}>
          <Card size="small" style={{ borderLeft: `4px solid ${(kpi.variacion ?? 0) >= 0 ? colors.success : colors.danger}` }}>
            <Statistic title={<Text style={{ fontSize: 11, color: colors.muted }}>Variación vs día anterior</Text>}
              value={kpi.variacion == null ? '—' : `${kpi.variacion >= 0 ? '+' : ''}${kpi.variacion.toFixed(6)}`}
              valueStyle={{ fontSize: 18, color: (kpi.variacion ?? 0) >= 0 ? colors.success : colors.danger }} />
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" style={{ borderLeft: `4px solid ${colors.ink}` }}>
            <Statistic title={<Text style={{ fontSize: 11, color: colors.muted }}>Promedio últimos 30 registros</Text>}
              value={fmt6(kpi.promedio)} valueStyle={{ fontSize: 18, color: colors.ink }} />
          </Card>
        </Col>
      </Row>

      <ResponsiveTable
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={filtered}
        pagination={{ pageSize: 31, showSizeChanger: false, showTotal: t => `${t} registros` }}
        scroll={{ x: 'max-content', y: 'calc(100vh - 420px)' }}
        style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
        columns={[
          { title: 'Fecha', dataIndex: 'effectiveDate', width: 130,
            render: (v: string) => <Text style={{ fontSize: 12 }}>{dayjs(v).format('DD/MM/YYYY')}</Text> },
          { title: 'Conversión GTQ → USD', dataIndex: 'rate',
            render: (v: number) => <Text code>1 GTQ = {Number(v).toFixed(8)} USD</Text> },
          { title: 'Oficial Banguat', dataIndex: 'officialRate',
            render: (v?: number) => v ? <Text style={{ fontVariantNumeric: 'tabular-nums' }}>1 USD = {Number(v).toFixed(6)} GTQ</Text> : <Text type="secondary">Manual</Text> },
          { title: 'Fuente', dataIndex: 'source', width: 110,
            render: (v: string) => <Etiqueta color={v === 'banguat' ? colors.action : 'default'}>{v}</Etiqueta> },
        ]}
      />
    </div>
  )
}
