import { useEffect, useState, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Card, Table, Button, Space, Typography, Tag, Input,
  DatePicker, Tooltip, Popconfirm, message, Row, Col, Statistic,
  Modal, Form, Popover, Drawer, InputNumber, Divider, Badge, Select, Alert,
} from 'antd'
import {
  PlusOutlined, SearchOutlined, FileTextOutlined,
  EyeOutlined, DeleteOutlined, SendOutlined, EditOutlined,
  StopOutlined, SettingOutlined, FilterOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import type { ColumnsType } from 'antd/es/table'
import {
  getNotasCredito, deleteNotaCredito, emitirNotaCredito, anularNotaCredito,
  type NotaCredito, NC_STATUS_CONFIG,
} from '../../../api/notas-credito'
import ColumnConfigurator, {
  loadColConfig, type ColConfig, type ColMeta,
} from '../../../components/ColumnConfigurator'
import { useCan } from '../../../auth/can'
import MontoDual from '../../../components/Moneda/MontoDual'
import { fmtQ, enQuetzales, esLocal, fmtMoneda } from '../../../utils/moneda'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'

const { Text, Title } = Typography
const { RangePicker } = DatePicker


// ── Configurador de columnas ──────────────────────────────────────────────────
const STORAGE_KEY = 'contaerp_cols_notas_credito'

const ALL_COL_META: ColMeta[] = [
  { key: 'invoiceNumber',      label: 'N° NC',             description: 'Número de la nota de crédito' },
  { key: 'invoiceDate',        label: 'Fecha' },
  { key: 'customer',           label: 'Cliente',            description: 'Nombre y NIT del cliente' },
  { key: 'customerTaxId',      label: 'NIT Cliente',        description: 'Solo el NIT, columna separada' },
  { key: 'originalInvoice',    label: 'Factura Original',   description: 'Número de la factura que se rectifica' },
  { key: 'creditNoteReason',   label: 'Motivo' },
  { key: 'currency',           label: 'Moneda' },
  { key: 'subtotal',           label: 'Subtotal (Base)' },
  { key: 'taxAmount',          label: 'IVA' },
  { key: 'total',              label: 'Total' },
  { key: 'creditBalance',      label: 'Crédito disponible' },
  { key: 'appliedCreditAmount',label: 'Crédito aplicado' },
  { key: 'status',             label: 'Estado' },
  { key: 'felStatus',          label: 'Estado FEL' },
  { key: 'felSerie',           label: 'Serie FEL' },
  { key: 'felNumero',          label: 'Número SAT' },
  { key: 'notes',              label: 'Notas' },
  { key: 'itemsCount',         label: '# Líneas' },
]

const DEFAULT_COL_CONFIG: ColConfig[] = ALL_COL_META.map((c, i) => ({
  key: c.key,
  visible: ['invoiceNumber', 'invoiceDate', 'customer', 'originalInvoice', 'creditNoteReason', 'status', 'felStatus', 'total', 'creditBalance'].includes(c.key),
  sortOrder: i + 1,
}))

const COL_WIDTHS: Record<string, number> = {
  invoiceNumber: 155, invoiceDate: 105, customer: 200,
  customerTaxId: 120, originalInvoice: 150, creditNoteReason: 160,
  currency: 80, subtotal: 110, taxAmount: 100,
  total: 120, creditBalance: 120, appliedCreditAmount: 130,
  status: 130, felStatus: 100, felSerie: 80,
  felNumero: 100, notes: 150, itemsCount: 80,
}

// ── Definiciones de columna ───────────────────────────────────────────────────
function buildColDef(key: string): ColumnsType<NotaCredito>[number] | null {
  const base = { key }
  switch (key) {
    case 'invoiceNumber':
      return { ...base, title: 'N° NC', dataIndex: 'invoiceNumber', width: 155, fixed: 'left' as const,
        sorter: (a: NotaCredito, b: NotaCredito) => String(a.invoiceNumber ?? '').localeCompare(String(b.invoiceNumber ?? '')),
        render: (v: string) => <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: '#1faec2', fontSize: 12 }}>{v}</Text> }
    case 'invoiceDate':
      return { ...base, title: 'Fecha', dataIndex: 'invoiceDate', width: 105,
        sorter: (a: NotaCredito, b: NotaCredito) => String(a.invoiceDate ?? '').localeCompare(String(b.invoiceDate ?? '')),
        render: (v: string) => <span style={{ fontSize: 12 }}>{v ? dayjs(v).format('DD/MM/YYYY') : '—'}</span> }
    case 'customer':
      return { ...base, title: 'Cliente', dataIndex: 'customerName',
        sorter: (a: NotaCredito, b: NotaCredito) => String(a.customerName ?? '').localeCompare(String(b.customerName ?? '')),
        render: (_: any, r: NotaCredito) => (
          <div>
            <div style={{ fontWeight: 500, fontSize: 13 }}>{r.customerName}</div>
            {r.customerTaxId && <Text type="secondary" style={{ fontSize: 11 }}>{r.customerTaxId}</Text>}
          </div>
        ) }
    case 'customerTaxId':
      return { ...base, title: 'NIT Cliente', dataIndex: 'customerTaxId', width: 120,
        sorter: (a: NotaCredito, b: NotaCredito) => String(a.customerTaxId ?? '').localeCompare(String(b.customerTaxId ?? '')),
        render: (v: string) => <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{v || '—'}</Text> }
    case 'originalInvoice':
      return { ...base, title: 'Factura Original', width: 150,
        render: (_: any, r: NotaCredito) => r.originalInvoice
          ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{r.originalInvoice.invoiceNumber}</Text>
          : <Text type="secondary" style={{ fontSize: 11 }}>—</Text> }
    case 'creditNoteReason':
      return { ...base, title: 'Motivo', dataIndex: 'creditNoteReason', ellipsis: true,
        render: (v: string) => <Text type="secondary" style={{ fontSize: 12 }}>{v ?? '—'}</Text> }
    case 'currency':
      return { ...base, title: 'Moneda', dataIndex: 'currency', width: 80,
        render: (v: string) => <Tag style={{ fontSize: 11 }}>{v || 'GTQ'}</Tag> }
    case 'subtotal':
      return { ...base, title: 'Subtotal', dataIndex: 'subtotal', width: 110, align: 'right' as const,
        sorter: (a: NotaCredito, b: NotaCredito) => Number(a.subtotal ?? 0) - Number(b.subtotal ?? 0),
        render: (v: number, r: NotaCredito) => <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate} tamano={12} /> }
    case 'taxAmount':
      return { ...base, title: 'IVA', dataIndex: 'taxAmount', width: 100, align: 'right' as const,
        render: (v: number, r: NotaCredito) => <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate} tamano={12} /> }
    case 'total':
      return { ...base, title: 'Total', dataIndex: 'total', width: 120, align: 'right' as const,
        sorter: (a: NotaCredito, b: NotaCredito) => Number(a.total ?? 0) - Number(b.total ?? 0),
        render: (v: number, r: NotaCredito) => <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate} fuerte /> }
    case 'creditBalance':
      return { ...base, title: 'Crédito disp.', dataIndex: 'creditBalance', width: 120, align: 'right' as const,
        sorter: (a: NotaCredito, b: NotaCredito) => Number(a.creditBalance ?? 0) - Number(b.creditBalance ?? 0),
        render: (v: number, r: NotaCredito) => (
          <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate}
                     fuerte color={Number(v) > 0 ? '#2ea172' : '#bbb'} />
        ) }
    case 'appliedCreditAmount':
      return { ...base, title: 'Crédito aplicado', dataIndex: 'appliedCreditAmount', width: 130, align: 'right' as const,
        render: (v: number, r: NotaCredito) => Number(v) > 0
          ? <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate} tamano={12} color="#1faec2" />
          : <Text type="secondary">—</Text> }
    case 'status':
      return { ...base, title: 'Estado', dataIndex: 'status', width: 130,
        sorter: (a: NotaCredito, b: NotaCredito) => String(a.status ?? '').localeCompare(String(b.status ?? '')),
        render: (v: string) => {
          const cfg = NC_STATUS_CONFIG[v as keyof typeof NC_STATUS_CONFIG]
          return <Tag color={cfg?.color ?? 'default'}>{cfg?.label ?? v}</Tag>
        } }
    case 'felStatus':
      return { ...base, title: 'FEL', dataIndex: 'felStatus', width: 100,
        render: (v: string) => v
          ? <Tag color={v === 'certificada' ? '#2ea172' : v === 'error' ? '#e5484d' : 'default'}>{v}</Tag>
          : <Text type="secondary">—</Text> }
    case 'felSerie':
      return { ...base, title: 'Serie FEL', dataIndex: 'felSerie', width: 80,
        render: (v: string) => <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{v || '—'}</span> }
    case 'felNumero':
      return { ...base, title: 'No. SAT', dataIndex: 'felNumero', width: 100,
        render: (v: string) => <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{v || '—'}</span> }
    case 'notes':
      return { ...base, title: 'Notas', dataIndex: 'notes', width: 150, ellipsis: true,
        render: (v: string) => v
          ? <Text style={{ fontSize: 12 }} ellipsis={{ tooltip: v }}>{v}</Text>
          : <Text type="secondary">—</Text> }
    case 'itemsCount':
      return { ...base, title: '# Líneas', width: 80, align: 'center' as const,
        render: (_: any, r: NotaCredito) => <Tag style={{ fontSize: 11 }}>{r.items?.length ?? 0}</Tag> }
    default: return null
  }
}

// ── Filtros avanzados ─────────────────────────────────────────────────────────
interface NcAdFilters {
  filterInvoiceNumber?: string
  filterCustomerName?: string
  filterCustomerTaxId?: string
  filterStatus?: string[]
  filterTotalMin?: number | null
  filterTotalMax?: number | null
}
function applyNcFilters(data: NotaCredito[], f: NcAdFilters): NotaCredito[] {
  return data.filter(r => {
    if (f.filterInvoiceNumber && !String(r.invoiceNumber ?? '').toLowerCase().includes(f.filterInvoiceNumber.toLowerCase())) return false
    if (f.filterCustomerName  && !String(r.customerName  ?? '').toLowerCase().includes(f.filterCustomerName.toLowerCase()))  return false
    if (f.filterCustomerTaxId && !String(r.customerTaxId ?? '').toLowerCase().includes(f.filterCustomerTaxId.toLowerCase())) return false
    if (f.filterStatus?.length && !f.filterStatus.includes(r.status)) return false
    if (f.filterTotalMin != null && Number(r.total) < f.filterTotalMin) return false
    if (f.filterTotalMax != null && Number(r.total) > f.filterTotalMax) return false
    return true
  })
}

// ── Página principal ──────────────────────────────────────────────────────────
export default function NotasCreditoPage() {
  const navigate = useNavigate()
  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const today = dayjs()

  /**
   * El listado abre SIN filtro de fecha: muestra todo.
   *
   * Abría con el mes en curso. El 1 de diciembre eso era del 01-12 al 02-12:
   * una nota de febrero quedaba invisible y parecía no existir. Se buscó
   * durante horas un documento que estaba ahí.
   *
   * Un listado no esconde documentos por omisión. El rango está para acotar
   * cuando el usuario quiera, no para decidir por él qué puede ver.
   */
  const [fromDate, setFromDate] = useState<string | undefined>(undefined)
  const [toDate,   setToDate]   = useState<string | undefined>(undefined)
  const [search,   setSearch]   = useState('')
  const [page,     setPage]     = useState(1)
  const [data,     setData]     = useState<NotaCredito[]>([])
  const [total,    setTotal]    = useState(0)
  const [loading,  setLoading]  = useState(false)
  /** Lo que falló al cargar, si falló: vacío y fallido no son lo mismo. */
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [emitting, setEmitting] = useState<string | null>(null)
  const [voidTarget, setVoidTarget] = useState<NotaCredito | null>(null)
  const [voiding,    setVoiding]    = useState(false)
  const [voidForm]   = Form.useForm()

  // Column config
  const [colConfig, setColConfig] = useState<ColConfig[]>(() => loadColConfig(STORAGE_KEY, ALL_COL_META, DEFAULT_COL_CONFIG))
  const [colPopover, setColPopover] = useState(false)

  // Filtros avanzados
  const [ncFilters,    setNcFilters]    = useState<NcAdFilters>({})
  const [ncDraft,      setNcDraft]      = useState<NcAdFilters>({})
  const [ncFilterOpen, setNcFilterOpen] = useState(false)
  const ncActiveCount = useMemo(() => Object.entries(ncFilters).filter(([, v]) =>
    v != null && (Array.isArray(v) ? v.length > 0 : v !== '')
  ).length, [ncFilters])
  const openNcFilters  = () => { setNcDraft({ ...ncFilters }); setNcFilterOpen(true) }
  const applyNcFilters2 = () => { setNcFilters({ ...ncDraft }); setNcFilterOpen(false) }
  const clearNcFilters  = () => { setNcDraft({}); setNcFilters({}); setNcFilterOpen(false) }
  const filteredNc = useMemo(() => applyNcFilters(data, ncFilters), [data, ncFilters])

  /**
   * El listado NO esconde el error.
   *
   * Antes el catch dejaba la tabla vacía sin decir nada: un 403 por permisos,
   * un 400 o una caída del servidor se veían exactamente igual que «no hay
   * notas de crédito». La NCV-00001 de LUUM existía, estaba emitida y ya
   * afectaba la declaración, y la pantalla decía que no había nada.
   *
   * Vacío y fallido son dos cosas distintas y tienen que verse distintas.
   */
  const load = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const res = await getNotasCredito({ page, limit: 20, search: search || undefined, fromDate, toDate })
      setData(res.data ?? [])
      /**
       * El total viene en `meta.total`. Leer `res.total` daba SIEMPRE cero:
       * el contador decía «Total NCs: 0» con una nota en la tabla, y el aviso
       * de «no hay ninguna» salía encima del listado que sí las mostraba.
       */
      setTotal((res as any)?.meta?.total ?? res.total ?? (res.data?.length ?? 0))
    } catch (e: any) {
      setData([]); setTotal(0)
      const status = e?.response?.status
      setErrorCarga(
        status === 403
          ? 'Su usuario no tiene permiso para ver las notas de crédito (ventas:notas-credito:read). No es que no haya: no se pueden consultar.'
          : (e?.response?.data?.message ?? e?.message ?? 'No se pudo cargar el listado.'),
      )
    }
    finally { setLoading(false) }
  }, [page, search, fromDate, toDate])

  useEffect(() => { load() }, [load])

  const handleEmitir = async (id: string) => {
    setEmitting(id)
    try { await emitirNotaCredito(id); message.success('Nota de crédito emitida'); load() }
    catch (e: any) { message.error(e?.response?.data?.message || 'Error al emitir') }
    finally { setEmitting(null) }
  }

  const handleDelete = async (id: string) => {
    try { await deleteNotaCredito(id); message.success('Nota de crédito eliminada'); load() }
    catch (e: any) { message.error(e?.response?.data?.message || 'Error al eliminar') }
  }

  const handleVoid = async () => {
    if (!voidTarget) return
    try { await voidForm.validateFields() } catch { return }
    setVoiding(true)
    try {
      const { reason } = voidForm.getFieldsValue()
      await anularNotaCredito(voidTarget.id, reason)
      message.success(`${voidTarget.invoiceNumber} anulada correctamente`)
      setVoidTarget(null); voidForm.resetFields(); load()
    } catch (e: any) { message.error(e?.response?.data?.message || 'Error al anular') }
    finally { setVoiding(false) }
  }

  /** Notas de varias monedas: cada una entra convertida con SU tasa. */
  const totalMonto   = data.reduce((s, nc) => s + enQuetzales(nc.total, nc), 0)
  const totalCredito = data.reduce((s, nc) => s + enQuetzales(nc.creditBalance, nc), 0)

  // ── Scroll horizontal dinámico según columnas visibles ──────────────────────
  const scrollX = useMemo(() => {
    const dataWidth = colConfig
      .filter(c => c.visible)
      .reduce((sum, c) => sum + (COL_WIDTHS[c.key] ?? 120), 0)
    return dataWidth + 150 // +acciones
  }, [colConfig])

  // ── Columnas dinámicas ──────────────────────────────────────────────────────
  const activeColumns: ColumnsType<NotaCredito> = [
    ...[...colConfig]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter(c => c.visible)
      .map(c => buildColDef(c.key))
      .filter((c): c is ColumnsType<NotaCredito>[number] => c !== null),
    // Acciones — siempre fija al final (inline buttons, no dropdown)
    {
      key: '_actions',
      title: 'Acciones',
      width: 150,
      align: 'center' as const,
      fixed: 'right' as const,
      render: (_: any, r: NotaCredito) => (
        <Space size={4}>
          <Tooltip title="Ver detalle">
            <Button size="small" type="text" icon={<EyeOutlined />}
              onClick={() => navigate(`/ventas/notas-credito/${r.id}`)} />
          </Tooltip>
          {r.status === 'draft' && can('ventas:notas-credito:update') && (
            <Tooltip title="Editar">
              <Button size="small" type="text" icon={<EditOutlined style={{ color: '#1faec2' }} />}
                onClick={() => navigate(`/ventas/notas-credito/${r.id}/editar`)} />
            </Tooltip>
          )}
          {r.status === 'draft' && can('ventas:notas-credito:update') && (
            <Tooltip title="Emitir FEL">
              <Button size="small" type="text" icon={<SendOutlined style={{ color: '#2ea172' }} />}
                loading={emitting === r.id}
                onClick={() => handleEmitir(r.id)} />
            </Tooltip>
          )}
          {(r.status === 'sent' || r.status === 'partial') && can('ventas:notas-credito:update') && (
            <Tooltip title="Anular">
              <Button size="small" type="text" icon={<StopOutlined style={{ color: '#fa541c' }} />}
                onClick={() => setVoidTarget(r)} />
            </Tooltip>
          )}
          {can('ventas:notas-credito:delete') && (
            <Tooltip title="Eliminar">
              <Popconfirm
                title="¿Eliminar esta nota de crédito?"
                description={r.status !== 'draft' ? 'Se eliminarán también las pólizas contables.' : 'Esta acción no se puede deshacer.'}
                onConfirm={() => handleDelete(r.id)}
                okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}
              >
                <Button size="small" type="text" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            </Tooltip>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <FileTextOutlined style={{ fontSize: 22, color: '#1faec2' }} />
          <div>
            <Title level={4} style={{ margin: 0, color: '#0a0a0a' }}>Notas de Crédito</Title>
            <Text type="secondary">Gestión de devoluciones y ajustes a clientes</Text>
          </div>
        </div>
        {can('ventas:notas-credito:create') && (
          <Button type="primary" icon={<PlusOutlined />} style={{ background: '#1faec2' }}
            onClick={() => navigate('/ventas/notas-credito/nueva')}>
            Nueva Nota de Crédito
          </Button>
        )}
      </div>

      {/*
        Si la consulta falló, se dice. Antes la tabla quedaba vacía y era
        imposible distinguir «no hay» de «no se pudo».
      */}
      {errorCarga && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }}
          message="No se pudo cargar el listado" description={errorCarga}
          action={<Button size="small" onClick={load}>Reintentar</Button>} />
      )}

      {/*
        Y si no falló pero no hay nada EN ESTE RANGO, también se dice: la
        pantalla abre mostrando solo el mes en curso, así que un documento de
        un mes anterior queda invisible sin avisar. Fue lo que pasó con la
        NCV-00001 de febrero.
      */}
      {/* Se guía por las FILAS, no por el total: si hay una en la tabla, hay. */}
      {!errorCarga && !loading && data.length === 0 && (
        <Alert type="info" showIcon style={{ marginBottom: 12 }}
          message={fromDate && toDate
            ? `No hay notas de crédito entre ${fromDate} y ${toDate}`
            : 'No hay notas de crédito registradas'}
          description={fromDate && toDate
            ? 'Hay un rango de fechas puesto. Quítelo para ver todas.'
            : 'El listado no tiene filtro de fechas: está mostrando todo.'}
          action={fromDate && toDate
            ? <Button size="small" onClick={() => {
                setFromDate(undefined); setToDate(undefined); setPage(1)
              }}>Quitar el rango</Button>
            : undefined} />
      )}

      {/* Filtros */}
      <Card bordered={false} style={{ borderRadius: 10, marginBottom: 12, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }} bodyStyle={{ padding: '12px 16px' }}>
        <Space wrap>
          <RangePicker
            format="YYYY-MM-DD"
            allowClear
            value={fromDate && toDate ? [dayjs(fromDate), dayjs(toDate)] : null}
            onChange={(_, strs) => {
              // Al limpiarlo vuelve a mostrarlo todo, no a un rango inventado.
              setFromDate(strs[0] || undefined)
              setToDate(strs[1] || undefined)
              setPage(1)
            }}
          />
          <Input
            prefix={<SearchOutlined />}
            placeholder="Buscar NC, cliente, motivo..."
            style={{ width: 260 }}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            allowClear
          />
          <Popover
            open={colPopover}
            onOpenChange={setColPopover}
            trigger="click"
            placement="bottomRight"
            title={null}
            content={
              <ColumnConfigurator
                config={colConfig}
                allColMeta={ALL_COL_META}
                defaultConfig={DEFAULT_COL_CONFIG}
                storageKey={STORAGE_KEY}
                onChange={setColConfig}
              />
            }
          >
            <Tooltip title="Configurar columnas">
              <Button size="small" icon={<SettingOutlined />}
                style={{ border: colPopover ? '1px solid #1faec2' : undefined, color: colPopover ? '#1faec2' : undefined }}>
                Columnas
              </Button>
            </Tooltip>
          </Popover>
          <Badge count={ncActiveCount} size="small" color="#1faec2" offset={[-4, 4]}>
            <Button size="small" icon={<FilterOutlined />} onClick={openNcFilters}
              style={ncActiveCount > 0 ? { borderColor: '#1faec2', color: '#1faec2' } : undefined}>
              Filtros
            </Button>
          </Badge>
        </Space>
      </Card>

      {/* KPIs */}
      <Row gutter={12} style={{ marginBottom: 12 }}>
        {[
          { title: 'Total NCs',          value: total,        fmt: (v: number) => String(v) },
          { title: 'Monto total',        value: totalMonto,   fmt: fmtQ },
          { title: 'Crédito disponible', value: totalCredito, fmt: fmtQ },
        ].map(s => (
          <Col span={8} key={s.title}>
            <Card bordered={false} style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}>
              <Statistic title={s.title} value={s.value} formatter={v => s.fmt(Number(v))} valueStyle={{ fontSize: 16, color: '#0a0a0a' }} />
            </Card>
          </Col>
        ))}
      </Row>

      {/* Tabla */}
      <Card bordered={false} style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }} bodyStyle={{ padding: 0 }}>
        <ResponsiveTable
          columns={activeColumns}
          dataSource={filteredNc}
          rowKey="id"
          loading={loading}
          size="middle"
          showSorterTooltip={false}
          scroll={{ x: scrollX, y: 'calc(100vh - 312px)' }}
          pagination={{ total, current: page, pageSize: 20, onChange: setPage, showTotal: t => `${t} notas de crédito`, showSizeChanger: false }}
          locale={{ emptyText: 'No hay notas de crédito en el período' }}
          mobileEmptyText="No hay notas de crédito en el período"
          renderMobileCard={(r: NotaCredito) => {
            const cfg = NC_STATUS_CONFIG[r.status as keyof typeof NC_STATUS_CONFIG]
            return (
              <MobileCard
                title={r.customerName}
                subtitle={
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {r.invoiceNumber}{r.invoiceDate ? ` · ${dayjs(r.invoiceDate).format('DD/MM/YYYY')}` : ''}
                  </span>
                }
                amount={fmtMoneda(r.total, r.currency)}
                amountSub={esLocal(r.currency) ? undefined : fmtQ(enQuetzales(r.total, r))}
                status={cfg ? <Tag color={cfg.color} style={{ margin: 0 }}>{cfg.label}</Tag> : undefined}
                onClick={() => navigate(`/ventas/notas-credito/${r.id}`)}
              />
            )
          }}
        />
      </Card>

      {/* Modal anular */}
      <Modal
        title={`Anular ${voidTarget?.invoiceNumber}`}
        open={!!voidTarget}
        onCancel={() => { setVoidTarget(null); voidForm.resetFields() }}
        onOk={handleVoid}
        confirmLoading={voiding}
        okText="Anular nota de crédito"
        okButtonProps={{ danger: true }}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
          Esta acción eliminará las pólizas contables asociadas y marcará la nota como anulada.
        </Text>
        <Form form={voidForm} layout="vertical">
          <Form.Item name="reason" label="Motivo de anulación" rules={[{ required: true, message: 'Ingresa el motivo' }]}>
            <Input.TextArea rows={3} placeholder="Ej: Emitida por error — datos incorrectos" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Drawer filtros avanzados */}
      <Drawer
        title={<Space><FilterOutlined style={{ color: '#1faec2' }} /><span>Filtros avanzados</span></Space>}
        open={ncFilterOpen}
        onClose={() => setNcFilterOpen(false)}
        width={480}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={clearNcFilters}>Limpiar todo</Button>
            <Button type="primary" style={{ background: '#1faec2' }} onClick={applyNcFilters2}>
              Aplicar{ncActiveCount > 0 ? ` (${ncActiveCount})` : ''}
            </Button>
          </div>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px' }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>Identificación</Text>
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>N° Nota de crédito</div>
            <Input size="small" allowClear placeholder="NC-00001..."
              value={ncDraft.filterInvoiceNumber ?? ''}
              onChange={e => setNcDraft(d => ({ ...d, filterInvoiceNumber: e.target.value || undefined }))} />
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>Cliente</div>
            <Input size="small" allowClear placeholder="Nombre del cliente..."
              value={ncDraft.filterCustomerName ?? ''}
              onChange={e => setNcDraft(d => ({ ...d, filterCustomerName: e.target.value || undefined }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <div style={{ fontSize: 12, marginBottom: 4 }}>NIT cliente</div>
            <Input size="small" allowClear placeholder="12345678..."
              value={ncDraft.filterCustomerTaxId ?? ''}
              onChange={e => setNcDraft(d => ({ ...d, filterCustomerTaxId: e.target.value || undefined }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <Divider style={{ margin: '4px 0 8px' }} />
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>Clasificación</Text>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <div style={{ fontSize: 12, marginBottom: 4 }}>Estado</div>
            <Select mode="multiple" size="small" style={{ width: '100%' }} allowClear placeholder="Todos"
              value={ncDraft.filterStatus ?? []}
              options={[
                { value: 'draft',   label: 'Borrador' },
                { value: 'sent',    label: 'Emitida' },
                { value: 'partial', label: 'Parcial' },
                { value: 'paid',    label: 'Aplicada total' },
                { value: 'voided',  label: 'Anulada' },
              ]}
              onChange={v => setNcDraft(d => ({ ...d, filterStatus: v.length ? v : undefined }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <Divider style={{ margin: '4px 0 8px' }} />
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 }}>Monto total</Text>
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>Desde</div>
            <InputNumber size="small" style={{ width: '100%' }} min={0} placeholder="0.00" addonBefore="Q"
              value={ncDraft.filterTotalMin ?? null}
              onChange={v => setNcDraft(d => ({ ...d, filterTotalMin: v ?? null }))} />
          </div>
          <div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>Hasta</div>
            <InputNumber size="small" style={{ width: '100%' }} min={0} placeholder="sin límite" addonBefore="Q"
              value={ncDraft.filterTotalMax ?? null}
              onChange={v => setNcDraft(d => ({ ...d, filterTotalMax: v ?? null }))} />
          </div>
        </div>
      </Drawer>
    </div>
  )
}
