import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  Button, Space, Typography, Table, Divider,
  Spin, message, Modal, Form, Input, Popconfirm, Alert,
} from 'antd'
import {
  ArrowLeftOutlined, SendOutlined, PrinterOutlined,
  EditOutlined, FileTextOutlined, DeleteOutlined, CopyOutlined,
  CalendarOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getEstimate, sendEstimate, convertEstimate, duplicateEstimate, deleteEstimate, updateEstimate,
  ESTIMATE_STATUS_CONFIG, type Estimate, type InvoiceItem,
} from '../../../api/facturas'
import { getEmisor } from '../../../api/emisor'
import type { OrganizationProfile } from '../../../api/configuracion'
import { useCan } from '../../../auth/can'
import { totalDeLinea } from '../../../components/DocumentForm/montosDeLinea'
import { esPequenoContribuyente, tasaDeIvaDelDocumento, documentoLlevaIva } from '../../../components/Print/regimenFiscal'
import { textoDeCierreInicial } from '../../../components/DocumentForm/textoDeCierre'
import { esLocal, fmtQ, fmtMoneda, enQuetzales } from '../../../utils/moneda'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title, Text } = Typography

export default function EstimacionDetallePage() {
  const { id }   = useParams<{ id: string }>()
  const navigate = useNavigate()

  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const [est,       setEst]       = useState<Estimate | null>(null)
  const [company,   setCompany]   = useState<OrganizationProfile>({ name: '' })
  const [loading,   setLoading]   = useState(true)
  const [sending,   setSending]   = useState(false)
  const [converting, setConverting] = useState(false)
  const [showSend,  setShowSend]  = useState(false)
  // El texto de cierre se edita en la propia cotización, sin entrar a editarla
  // entera. Arranca con lo que tenga escrito y, si no tiene, con el borrador.
  const [cierre, setCierre] = useState('')
  const [guardandoCierre, setGuardandoCierre] = useState(false)
  const [sendForm]  = Form.useForm()

  const loadEst = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      // El emisor, con la empresa DE LA COTIZACIÓN: así el detalle y la
      // impresión leen el mismo régimen y no se contradicen en pantalla.
      const data = await getEstimate(id)
      setEst(data)
      setCierre(textoDeCierreInicial(data.notes))
      setCompany(await getEmisor(data.companyId).catch(() => ({ name: '' } as OrganizationProfile)))
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar la cotización')) }
    finally { setLoading(false) }
  }, [id])

  useEffect(() => { loadEst() }, [loadEst])

  const guardarCierre = async () => {
    if (!est) return
    setGuardandoCierre(true)
    try {
      await updateEstimate(est.id, { notes: cierre.trim() || undefined } as any)
      message.success('Texto de cierre guardado')
      loadEst()
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo guardar')) }
    finally { setGuardandoCierre(false) }
  }

  const handleSend = async () => {
    try { await sendForm.validateFields() } catch { return }
    setSending(true)
    try {
      const { to, message: cierre } = sendForm.getFieldsValue()
      // El texto va con el correo Y queda guardado en la cotización, para que
      // el PDF que se imprima después diga lo mismo que recibió el cliente.
      await sendEstimate(est!.id, { to, message: (cierre ?? '').trim() || undefined })
      message.success(`Cotización enviada a ${to}`)
      setShowSend(false); sendForm.resetFields(); loadEst()
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo enviar')) }
    finally { setSending(false) }
  }

  const handleConvert = async () => {
    if (!est) return
    setConverting(true)
    try {
      const invoice = await convertEstimate(est.id)
      message.success('Cotización convertida a factura')
      navigate(`/ventas/facturas/${(invoice as any).id}`)
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo convertir')) }
    finally { setConverting(false) }
  }

  const handleDuplicate = async () => {
    if (!est) return
    try {
      const copy = await duplicateEstimate(est.id)
      message.success('Cotización duplicada')
      navigate(`/ventas/estimaciones/${(copy as any).id}`)
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo duplicar')) }
  }

  const handleDelete = async () => {
    if (!est) return
    try {
      await deleteEstimate(est.id)
      message.success('Cotización eliminada')
      navigate('/ventas/estimaciones')
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo eliminar')) }
  }

  if (loading) return <div style={{ textAlign: 'center', padding: 80 }}><Spin size="large" /></div>
  if (!est)    return <div style={{ padding: 40 }}><Text>Cotización no encontrada</Text></div>

  /** La cotización está en una moneda: así se muestra, y así la lee el cliente. */
  const enMoneda = !esLocal(est.currency)
  const m        = (n: unknown) => fmtMoneda(n, est.currency)

  const statusCfg = ESTIMATE_STATUS_CONFIG[est.status] ?? { label: est.status, color: 'default' }
  const isExpired = est.expiryDate && dayjs(est.expiryDate).isBefore(dayjs(), 'day') && est.status !== 'invoiced' && est.status !== 'declined'
  const canConvert = est.status === 'accepted' || est.status === 'sent'
  const canEdit    = est.status !== 'invoiced'

  /**
   * Un Pequeño Contribuyente no traslada IVA: su documento no lleva columna
   * de IVA ni línea de IVA, aunque los montos salgan en cero. El régimen es
   * el de la empresa que emite, que llega con el emisor.
   */
  const sinIva  = esPequenoContribuyente(est.fiscalRegimeCode ?? company.fiscalRegimeCode)
    || !documentoLlevaIva(est.items, est.taxAmount)
  const tasaIva = tasaDeIvaDelDocumento(est.items)

  const itemColumns = [
    { title: '#', width: 36, render: (_: any, __: any, i: number) => <Text type="secondary" style={{ fontSize: 12 }}>{i + 1}</Text> },
    {
      title: 'Descripción', dataIndex: 'description',
      render: (v: string, row: InvoiceItem) => (
        <div>
          <div style={{ fontWeight: 500, fontSize: 13 }}>{v}</div>
          {row.unit && <Text type="secondary" style={{ fontSize: 11 }}>{row.unit}</Text>}
        </div>
      ),
    },
    { title: 'Cant.', dataIndex: 'quantity', width: 70, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12 }}>{v}</Text> },
    { title: 'Precio', dataIndex: 'unitPrice', width: 120, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{m(v)}</Text> },
    { title: 'Dto.%', dataIndex: 'discountPercent', width: 70, align: 'center' as const, render: (v: number) => v ? <Etiqueta color={colors.accent}>{v}%</Etiqueta> : null },
    // La tasa que trae la línea, sin suponer 12%: el documento puede ser exento.
    { title: 'IVA%', dataIndex: 'taxPercent', width: 70, align: 'center' as const, render: (v: number) => <Etiqueta>{Number(v ?? 0)}%</Etiqueta> },
    {
      title: 'Total línea', dataIndex: 'lineTotal', width: 130, align: 'right' as const,
      // Del monto guardado, y si la cotización es de antes de que se guardara,
      // calculado: si no, la columna entera salía «Q NaN».
      render: (_: number, row: InvoiceItem) => (
        <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action, fontSize: 13 }}>
          {m(totalDeLinea(row))}
        </Text>
      ),
    },
  ].filter(c => !(sinIva && c.title === 'IVA%'))

  const ribbonColors: Record<string, string> = {
    draft: colors.muted, sent: colors.action, accepted: colors.success,
    declined: colors.danger, invoiced: colors.muted, expired: colors.accent,
  }
  const ribbonColor = ribbonColors[est.status] ?? colors.muted

  return (
    <div data-ficha style={{ maxWidth: 960, margin: '0 auto' }}>

      {/* ── Barra de acciones ─────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center',
        marginBottom: 16, padding: '10px 0', borderBottom: '1px solid rgba(10,10,10,0.08)',
      }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/ventas/estimaciones')}>
          Cotizaciones
        </Button>
        <Divider type="vertical" />
        <Etiqueta color={statusCfg.color} style={{ margin: 0, fontSize: 12 }}>{statusCfg.label}</Etiqueta>
        {isExpired && <Etiqueta color={colors.accent}><CalendarOutlined style={{ marginRight: 4 }} />Vencida</Etiqueta>}
        <Divider type="vertical" />
        {can('ventas:estimaciones:update') && canEdit && (
          <Button icon={<EditOutlined />} onClick={() => navigate(`/ventas/estimaciones/${est.id}/editar`)}>
            Editar
          </Button>
        )}
        {can('ventas:estimaciones:send') && (est.status === 'draft' || est.status === 'sent') ? (
          <Button icon={<SendOutlined />} onClick={() => {
            // El cuadro se abre con el texto de cierre ya puesto: el que la
            // cotización tenga escrito, y si no, el borrador.
            sendForm.setFieldsValue({ message: cierre })
            setShowSend(true)
          }}>
            Enviar correo
          </Button>
        ) : null}
        <Button icon={<PrinterOutlined />} onClick={() => window.open(`/ventas/estimaciones/${est.id}/imprimir`, '_blank')}>
          Imprimir / PDF
        </Button>
        {can('ventas:facturas:create') && canConvert && (
          <Button
            type="primary" icon={<FileTextOutlined />} loading={converting} onClick={handleConvert}
           
          >
            Convertir a factura
          </Button>
        )}
        {est.status === 'invoiced' && est.invoiceId && (
          <Link to={`/ventas/facturas/${est.invoiceId}`}>
            <Button icon={<FileTextOutlined />} style={{ color: colors.muted, borderColor: colors.muted }}>Ver factura</Button>
          </Link>
        )}
        {can('ventas:estimaciones:create') && (
          <Button icon={<CopyOutlined />} onClick={handleDuplicate}>Duplicar</Button>
        )}
        {can('ventas:estimaciones:delete') && (
          <Popconfirm title="¿Eliminar esta cotización?" onConfirm={handleDelete} okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}>
            <Button danger icon={<DeleteOutlined />}>Eliminar</Button>
          </Popconfirm>
        )}
      </div>

      {/* ── Alerta vencimiento ────────────────────────────────────────────── */}
      {isExpired && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message={`Esta cotización venció el ${dayjs(est.expiryDate).format('DD/MM/YYYY')}. Si el cliente aún desea continuar, puedes editar la fecha de vencimiento.`} />
      )}

      {/* ── Documento ─────────────────────────────────────────────────────── */}
      <div style={{ background: colors.surface, borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.08)', overflow: 'hidden', position: 'relative' }}>

        {/* Ribbon */}
        <div style={{
          position: 'absolute', top: 18, left: -28, width: 120, textAlign: 'center',
          background: ribbonColor, color: colors.surface, fontSize: 11, fontWeight: 700,
          padding: '3px 0', transform: 'rotate(-45deg)', letterSpacing: 1,
          boxShadow: '0 2px 4px rgba(0,0,0,0.2)', zIndex: 1, textTransform: 'uppercase',
        }}>
          {statusCfg.label}
        </div>

        {/* Cabecera */}
        <div style={{ padding: '32px 40px 24px', display: 'grid', gridTemplateColumns: '1fr auto', gap: 24 }}>
          <div>
            {company.logoUrl && (
              <img src={company.logoUrl} alt="logo" style={{ maxHeight: 56, maxWidth: 160, objectFit: 'contain', marginBottom: 12 }} />
            )}
            <Title level={4} style={{ margin: 0, color: colors.ink }}>{company.name}</Title>
            {company.address && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{company.address}</Text>}
            {(company.city || company.country) && (
              <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                {[company.city, company.state, company.country].filter(Boolean).join(', ')}
              </Text>
            )}
            {company.taxId && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>NIT: {company.taxId}</Text>}
          </div>
          <div style={{ textAlign: 'right', minWidth: 240 }}>
            <Title level={3} style={{ margin: '0 0 4px', color: colors.ink }}>Cotización</Title>
            <Text style={{ fontSize: 11, color: colors.muted, display: 'block', marginBottom: 12 }}>
              {est.estimateNumber}
            </Text>
            <div>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>
                Total
              </Text>
              <Text style={{ fontSize: 22, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: colors.action }}>
                {m(Number(est.total))}
              </Text>
              {enMoneda && (
                <Text type="secondary" style={{ fontSize: 12, display: 'block', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtQ(enQuetzales(est.total, est))} · T/C {Number(est.exchangeRate ?? 1).toFixed(6)}
                </Text>
              )}
            </div>
          </div>
        </div>

        <Divider style={{ margin: '0 40px' }} />

        {/* Cliente + Metadatos */}
        <div style={{ padding: '20px 40px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
              Cotizando a
            </Text>
            <Text strong style={{ fontSize: 15, color: colors.action, display: 'block' }}>{est.customerName}</Text>
            {est.customerTaxId && <Text type="secondary" style={{ fontSize: 12 }}>NIT: {est.customerTaxId}</Text>}
          </div>
          <div>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6, width: '50%' }}>Número</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                    <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{est.estimateNumber}</Text>
                  </td>
                </tr>
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6 }}>Fecha</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                    <Text strong>{dayjs(est.estimateDate).format('DD MMM YYYY')}</Text>
                  </td>
                </tr>
                {est.expiryDate && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Vence</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text strong style={{ color: isExpired ? colors.accent : undefined }}>
                        {dayjs(est.expiryDate).format('DD MMM YYYY')}
                      </Text>
                    </td>
                  </tr>
                )}
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6 }}>Moneda</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong>{est.currency}</Text></td>
                </tr>
                {est.invoiceId && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Factura</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Link to={`/ventas/facturas/${est.invoiceId}`} style={{ color: colors.muted, fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
                        Ver factura
                      </Link>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ítems */}
        <div style={{ padding: '0 40px 24px' }}>
          <ResponsiveTable
            columns={itemColumns}
            dataSource={est.items ?? []}
            rowKey={(_, i) => String(i)}
            pagination={false}
            size="small"
            scroll={{ x: 600 }}
            style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <div style={{ minWidth: 280 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                <Text type="secondary">Subtotal</Text>
                <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{m(Number(est.subtotal))}</Text>
              </div>
              {Number(est.discountAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text type="secondary">Descuento</Text>
                  <Text style={{ color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>−{m(Number(est.discountAmount))}</Text>
                </div>
              )}
              {/*
                * Un Pequeño Contribuyente no traslada IVA, así que la línea no
                * va. Y cuando va, la tasa es la de las líneas del documento:
                * antes decía «12%» fijo, aunque el documento fuera exento.
                */}
              {!sinIva && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text type="secondary">IVA{tasaIva != null ? ` (${tasaIva}%)` : ''}</Text>
                  <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{m(Number(est.taxAmount))}</Text>
                </div>
              )}
              <Divider style={{ margin: '8px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <Text strong style={{ fontSize: 14 }}>Total</Text>
                <Text strong style={{ fontSize: 14, color: colors.action, fontVariantNumeric: 'tabular-nums' }}>{m(Number(est.total))}</Text>
              </div>
              {enMoneda && (
                <>
                  <Divider style={{ margin: '8px 0' }} dashed />
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Tipo de cambio</Text>
                    <Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {Number(est.exchangeRate ?? 1).toFixed(6)}
                    </Text>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Total en quetzales</Text>
                    <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtQ(enQuetzales(est.total, est))}</Text>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/*
          * Texto de cierre: lo último que lee el cliente.
          *
          * Se edita aquí mismo, sin entrar a editar la cotización entera, y
          * está SIEMPRE a la vista —aunque no haya nada escrito— con el
          * borrador puesto. Antes solo aparecía si alguien ya había escrito
          * notas, así que nadie sabía que el espacio existía.
          */}
        <Divider style={{ margin: 0 }} />
        <div style={{ padding: '20px 40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ fontSize: 11, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Texto de cierre
            </Text>
            {cierre.trim() !== (est.notes ?? '').trim() && (
              <Button size="small" type="primary" loading={guardandoCierre}
                onClick={guardarCierre}>
                Guardar
              </Button>
            )}
          </div>
          <Input.TextArea
            value={cierre}
            onChange={e => setCierre(e.target.value)}
            autoSize={{ minRows: 3, maxRows: 10 }}
            style={{ fontSize: 13 }}
          />
          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 6 }}>
            Sale al final de la cotización impresa y en el correo. Se puede ajustar también al enviarla.
          </Text>

          {est.termsAndConditions && (
            <div style={{ marginTop: 20 }}>
              <Text style={{ fontSize: 11, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
                Términos y condiciones
              </Text>
              <Text style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{est.termsAndConditions}</Text>
            </div>
          )}
        </div>
        {/* ── Más información ───────────────────────────────────────────────── */}
        <Divider style={{ margin: 0 }} />
        <div style={{ padding: '20px 40px 28px', background: colors.neutralSoft }}>
          <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 14 }}>
            Más información
          </Text>
          <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '10px 0', fontSize: 13 }}>
            <Text type="secondary">N° Cotización</Text>
            <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{est.estimateNumber}</Text>
            {company.name && <><Text type="secondary">Empresa</Text><Text>{company.name}</Text></>}
            <Text type="secondary">Moneda</Text><Text>{est.currency}</Text>
            <Text type="secondary">Fecha creación</Text>
            <Text>{dayjs(est.createdAt).format('DD/MM/YYYY HH:mm')}</Text>
            {est.invoiceId && (
              <>
                <Text type="secondary">Factura generada</Text>
                <Link to={`/ventas/facturas/${est.invoiceId}`} style={{ color: colors.muted }}>
                  Ver factura vinculada
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Modal enviar por correo ───────────────────────────────────────── */}
      <Modal
        title={`Enviar cotización ${est.estimateNumber}`}
        open={showSend}
        onCancel={() => { setShowSend(false); sendForm.resetFields() }}
        onOk={handleSend} confirmLoading={sending} okText="Enviar" okButtonProps={{ style: { background: colors.action } }}
      >
        <Form form={sendForm} layout="vertical">
          <Form.Item name="to" label="Correo del cliente"
            rules={[{ required: true, message: 'El correo es requerido' }, { type: 'email', message: 'Correo inválido' }]}
          >
            <Input placeholder="cliente@empresa.com" />
          </Form.Item>
          {/*
            * Lo último que lee el cliente. Viene con un borrador para no
            * escribirlo desde cero, y se edita aquí —con el cliente ya a la
            * vista— en vez de tener que volver a la cotización.
            */}
          <Form.Item name="message" label="Texto de cierre"
            extra="Se envía en el correo y queda al final de la cotización impresa."
          >
            <Input.TextArea rows={4} autoSize={{ minRows: 3, maxRows: 8 }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
