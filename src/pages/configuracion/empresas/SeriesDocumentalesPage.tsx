import { useState, useEffect } from 'react'
import { Table, Button, Modal, Form, InputNumber, Space, message, Typography, Tooltip } from 'antd'
import { EditOutlined, NumberOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import { companiesApi, type DocumentSeries } from '../../../api/companies'
import { useCompanyStore } from '../../../store/companyStore'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title } = Typography

type DocMeta = { label: string; color: string; group: string }

const DOC_META: Record<string, DocMeta> = {
  // Entidades
  cliente_local:           { label: 'Clientes Locales',         color: colors.action, group: 'Entidades' },
  cliente_exterior:        { label: 'Clientes Exterior',        color: colors.action, group: 'Entidades' },
  cliente_intercompany:    { label: 'Clientes Intercompany',    color: colors.action, group: 'Entidades' },
  proveedor_local:         { label: 'Proveedores Locales',      color: colors.muted, group: 'Entidades' },
  proveedor_exterior:      { label: 'Proveedores Exterior',     color: colors.muted, group: 'Entidades' },
  proveedor_intercompany:  { label: 'Proveedores Interco.',     color: colors.muted, group: 'Entidades' },
  empleado:                { label: 'Empleados',                color: colors.muted, group: 'Entidades' },
  // Ventas
  factura_venta:           { label: 'Facturas de Venta',        color: colors.action, group: 'Ventas' },
  cotizacion:              { label: 'Cotizaciones',              color: colors.action, group: 'Ventas' },
  nota_credito_venta:      { label: 'Notas de Crédito Venta',   color: colors.accent, group: 'Ventas' },
  pago_recibido:           { label: 'Pagos Recibidos',          color: colors.success, group: 'Ventas' },
  anticipo:                { label: 'Anticipos',                color: colors.success, group: 'Ventas' },
  // Compras
  factura_proveedor:       { label: 'Facturas Proveedor',       color: colors.muted, group: 'Compras' },
  nota_credito_compra:     { label: 'Notas Crédito Compra',     color: colors.accent, group: 'Compras' },
  pago_proveedor:          { label: 'Pagos a Proveedores',      color: colors.muted, group: 'Compras' },
  orden_compra:            { label: 'Órdenes de Compra',        color: colors.muted, group: 'Compras' },
  // Contabilidad
  diario_manual:           { label: 'Diarios Manuales',         color: colors.ink, group: 'Contabilidad' },
  diario_recurrente:       { label: 'Diarios Recurrentes',      color: colors.ink, group: 'Contabilidad' },
  poliza:                  { label: 'Pólizas Contables',        color: colors.ink, group: 'Contabilidad' },
  transferencia:           { label: 'Transferencias',            color: colors.muted, group: 'Contabilidad' },
  cheque:                  { label: 'Cheques',                  color: colors.muted, group: 'Contabilidad' },
  // Planillas
  corrida_planilla:        { label: 'Corridas de Planilla',     color: colors.success, group: 'Planillas' },
  finiquito:               { label: 'Finiquitos',               color: colors.success, group: 'Planillas' },
  // Activos Fijos (ISR Guatemala)
  activo_1000:             { label: 'AF: Terrenos',             color: colors.accent, group: 'Activos Fijos' },
  activo_2000:             { label: 'AF: Mobiliario y Equipo',  color: colors.accent, group: 'Activos Fijos' },
  activo_3000:             { label: 'AF: Equipo de Cómputo',    color: colors.accent, group: 'Activos Fijos' },
  activo_4000:             { label: 'AF: Programas de Cómputo', color: colors.accent, group: 'Activos Fijos' },
  activo_5000:             { label: 'AF: Vehículos',            color: colors.accent, group: 'Activos Fijos' },
  activo_6000:             { label: 'AF: Herramientas',         color: colors.accent, group: 'Activos Fijos' },
  activo_7000:             { label: 'AF: Maquinaria y Equipo',  color: colors.accent, group: 'Activos Fijos' },
  activo_8000:             { label: 'AF: Edificios',            color: colors.accent, group: 'Activos Fijos' },
  activo_9000:             { label: 'AF: Títulos y Derechos',   color: colors.accent, group: 'Activos Fijos' },
}

const GROUP_ORDER = ['Entidades', 'Ventas', 'Compras', 'Contabilidad', 'Planillas', 'Activos Fijos']

function formatNumber(s: DocumentSeries, n: number): string {
  const sep = s.separator ?? '-'
  const padded = String(n).padStart(s.padding, '0')
  const parts = [s.prefix, s.series, padded].filter(v => v != null && v !== '')
  return parts.join(sep)
}

export default function SeriesDocumentalesPage() {
  const activeCompany = useCompanyStore(st => st.activeCompany)
  const [series, setSeries]   = useState<DocumentSeries[]>([])
  const [loading, setLoading] = useState(false)
  const [modal, setModal]     = useState(false)
  const [editing, setEditing] = useState<DocumentSeries | null>(null)
  const [saving, setSaving]   = useState(false)
  const [form] = Form.useForm()

  const load = async () => {
    if (!activeCompany) return
    setLoading(true)
    try { setSeries(await companiesApi.getDocumentSeries(activeCompany.id)) }
    catch (e) { message.error(mensajeDeError(e, 'No se pudieron cargar las series')) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [activeCompany?.id])

  const openEdit = (s: DocumentSeries) => {
    setEditing(s)
    form.setFieldsValue({ currentNumber: s.currentNumber, padding: s.padding })
    setModal(true)
  }

  const handleSave = async () => {
    if (!editing) return
    const vals = await form.validateFields()
    setSaving(true)
    try {
      await companiesApi.updateDocumentSeries(editing.id, vals)
      message.success('Serie actualizada')
      setModal(false)
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }

  const grouped = GROUP_ORDER.map(group => ({
    group,
    items: series.filter(s => (DOC_META[s.documentType]?.group ?? 'Otros') === group),
  })).filter(g => g.items.length > 0)

  const columns: ColumnsType<DocumentSeries> = [
    {
      title: 'Tipo de Documento',
      dataIndex: 'documentType',
      render: (v: string) => {
        const meta = DOC_META[v]
        return meta
          ? <Etiqueta color={meta.color} style={{ fontSize: 12 }}>{meta.label}</Etiqueta>
          : <Etiqueta>{v}</Etiqueta>
      },
    },
    {
      title: 'Prefijo',
      dataIndex: 'prefix',
      width: 80,
      render: (v: string) => <code style={{ fontSize: 13, fontWeight: 600 }}>{v}</code>,
    },
    {
      title: 'Contador actual',
      dataIndex: 'currentNumber',
      width: 130,
      render: (v: number, r: DocumentSeries) => (
        <code style={{ fontSize: 13 }}>{formatNumber(r, v)}</code>
      ),
    },
    {
      title: 'Próximo',
      width: 140,
      render: (_: any, r: DocumentSeries) => (
        <span style={{ color: colors.action, fontWeight: 600 }}>
          → {formatNumber(r, r.currentNumber + 1)}
        </span>
      ),
    },
    {
      title: 'Dígitos',
      dataIndex: 'padding',
      width: 80,
      render: (v: number) => `${v} díg.`,
    },
    {
      title: '',
      width: 50,
      render: (_: any, r: DocumentSeries) => (
        <Tooltip title="Ajustar contador">
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
        </Tooltip>
      ),
    },
  ]

  if (!activeCompany) {
    return <div style={{ padding: 24, color: colors.muted2 }}>Seleccione una empresa para ver sus series.</div>
  }

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>
          <NumberOutlined style={{ marginRight: 8, color: colors.action }} />
          Correlativos Internos
        </Title>
        <div style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
          {activeCompany.legalName} — las series se inicializan automáticamente
        </div>
      </div>

      <Space direction="vertical" style={{ width: '100%' }} size={20}>
        {grouped.map(({ group, items }) => (
          <div key={group}>
            <div style={{ fontWeight: 600, fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>
              {group}
            </div>
            <ResponsiveTable
              scroll={{ y: 'calc(100vh - 330px)' }}
              rowKey="id"
              columns={columns}
              dataSource={items}
              loading={loading}
              size="small"
              pagination={false}
              style={{ background: colors.surface, borderRadius: 8 }}
              mobileEmptyText="Sin series en este grupo"
              renderMobileCard={(r: DocumentSeries) => (
                <MobileCard
                  chevron={false}
                  title={DOC_META[r.documentType]?.label ?? r.documentType}
                  subtitle={
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                      Prefijo {r.prefix} · {r.padding} díg.
                      <br />
                      Actual {formatNumber(r, r.currentNumber)}
                    </span>
                  }
                  /** Lo que se busca de una serie es qué número sale ahora. */
                  amount={<span style={{ color: colors.action }}>→ {formatNumber(r, r.currentNumber + 1)}</span>}
                  extra={
                    <Button size="small" icon={<EditOutlined />} block onClick={() => openEdit(r)}>
                      Ajustar contador
                    </Button>
                  }
                />
              )}
            />
          </div>
        ))}
      </Space>

      <Modal
        title={`Ajustar serie — ${editing ? (DOC_META[editing.documentType]?.label ?? editing.documentType) : ''}`}
        open={modal}
        onCancel={() => setModal(false)}
        onOk={handleSave}
        confirmLoading={saving}
        okText="Guardar"
        
      >
        <div style={{ color: colors.muted, fontSize: 12, marginBottom: 12 }}>
          Ajusta el contador si necesitas continuar desde un número específico (ej. al migrar datos).
        </div>
        <Form form={form} layout="vertical">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Form.Item name="currentNumber" label="Número actual" rules={[{ required: true }]}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="padding" label="Dígitos de relleno" rules={[{ required: true }]}>
              <InputNumber min={1} max={10} style={{ width: '100%' }} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </div>
  )
}
