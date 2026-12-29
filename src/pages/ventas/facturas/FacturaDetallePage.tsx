import { useEffect, useRef, useState } from 'react'
import {
  Button, Table, Space, Modal, Form,
  InputNumber, DatePicker, Select, Input, Divider,
  message, Spin, Typography, Alert, Tooltip, Popconfirm, Drawer, Upload, Timeline, Radio, Popover,
} from 'antd'
import {
  ArrowLeftOutlined, DollarOutlined, SendOutlined, StopOutlined,
  PrinterOutlined, CopyOutlined, CheckCircleOutlined,
  FileTextOutlined, ExclamationCircleOutlined,
  SafetyCertificateOutlined, GlobalOutlined, BookOutlined,
  ThunderboltOutlined, SyncOutlined, DeleteOutlined, EditOutlined,
  PaperClipOutlined, CommentOutlined, UploadOutlined, UserOutlined,
  FileOutlined, EyeOutlined, DownloadOutlined, TagOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom'
import { useAuthStore } from '../../../store/authStore'
import dayjs from 'dayjs'
import {
  getInvoice, recordInvoicePayment, voidInvoice, sendInvoice, emitirFelInvoice, anularFelInvoice, deleteInvoice,
  recomputeJournalLines, reprocessPaymentJournal, getAnticipos, applyAnticipo, duplicateInvoice,
  reclasificarSatInvoice,
  attachInvoiceFile, removeInvoiceAttachment, addInvoiceComment,
  INVOICE_STATUS_CONFIG, PAYMENT_MODES,
  type Invoice, type InvoiceItem, type Anticipo,
} from '../../../api/facturas'
import { deletePagoRecibido } from '../../../api/pagos-recibidos'
import { getTaxes, type Tax } from '../../../api/impuestos'
import { getApiError } from '../../../api/axios'
import AccountSelect from '../../../components/AccountSelect'
import { getAccountDefaults } from '../../../api/compras'
import { getAccounts } from '../../../api/catalogo'
import { getCustomer } from '../../../api/contactos'
import { getBankAccounts, type BankAccount } from '../../../api/bancos'
import { getEmisor } from '../../../api/emisor'
import type { OrganizationProfile } from '../../../api/configuracion'
import PrintInvoiceButton from '../../../components/Print/PrintInvoiceButton'
import DocumentLink from '../../../components/DocumentLink'
import { requestDownloadUrl } from '../../../api/storage'
import { getEmailTemplates, getDefaultEmailTemplate, replaceVars, type EmailTemplate } from '../../../api/emailTemplates'
import { useCan } from '../../../auth/can'
import { esLocal, fmtQ, fmtMoneda, enQuetzales } from '../../../utils/moneda'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const isPdfFile   = (ct?: string, name?: string) => !!ct?.includes('pdf') || /\.pdf$/i.test(name ?? '')
const isImageFile = (ct?: string, name?: string) => !!ct?.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name ?? '')

const { Text, Title } = Typography

/**
 * Las líneas de la póliza de la factura, tal como se contabilizaron.
 *
 * Antes, si la factura no tenía póliza, esta función INVENTABA una con códigos
 * escritos a mano ('1130 — Cuentas por Cobrar', '4110 — Ingresos', '2210 — IVA')
 * que no existen en ningún catálogo: la pantalla mostraba como contabilizada una
 * factura que no lo estaba. Ahora, sin póliza, no devuelve nada y la pantalla
 * muestra el aviso «Sin partida contable».
 */
function buildJournalEntries(inv: Invoice) {
  return (inv.journalLines ?? []).map(l => ({
    key:    l.key,
    cuenta: `${l.accountCode} — ${l.accountName}`,
    debe:   Number(l.debe),
    haber:  Number(l.haber),
    tipo:   l.tipo,
  }))
}

export default function FacturaDetallePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const location = useLocation()
  const fromCustomerId = (location.state as any)?.fromCustomerId as string | undefined
  const currentUser = useAuthStore().user

  const [invoice,  setInvoice]  = useState<Invoice | null>(null)
  const [loading,  setLoading]  = useState(true)
  /**
   * Clasificación SAT: cambiar el impuesto sin tocar importes.
   *
   * Compras ya lo tenía. Sirve para mover el documento de renglón en el
   * formulario 2237 —de local a exportación— sin anularlo: la alternativa
   * era anular y volver a emitir, desarmando contabilidad correcta para
   * corregir una etiqueta.
   */
  const [showClasif,   setShowClasif]   = useState(false)
  const [clasifTaxId,  setClasifTaxId]  = useState<string | undefined>()
  const [clasificando, setClasificando] = useState(false)
  const [taxOptions,   setTaxOptions]   = useState<Tax[]>([])
  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [company,  setCompany]  = useState<OrganizationProfile>({ name: '' })

  const [payModal,       setPayModal]       = useState(false)
  const [voidModal,      setVoidModal]      = useState(false)
  const [sendModal,      setSendModal]      = useState(false)
  const [loadingEmail,   setLoadingEmail]   = useState(false)
  const [anticipoModal,  setAnticipoModal]  = useState(false)
  const [emitirFelModal, setEmitirFelModal] = useState(false)
  const [saving,         setSaving]         = useState(false)
  const [emittingFel,    setEmittingFel]    = useState(false)
  const [anticipos,      setAnticipos]      = useState<Anticipo[]>([])
  const [loadingAnt,     setLoadingAnt]     = useState(false)
  const [selectedAntId,  setSelectedAntId]  = useState<string | undefined>()
  const [anticipoAmount, setAnticipoAmount] = useState<number>(0)

  const [comentariosDrawer, setComentariosDrawer] = useState(false)
  const [newComment,        setNewComment]        = useState('')
  const [savingComment,     setSavingComment]     = useState(false)
  const [uploadingFile,     setUploadingFile]     = useState(false)

  type Attachment = NonNullable<Invoice['attachments']>[number]
  const [previewFile,    setPreviewFile]    = useState<Attachment | null>(null)
  const [previewUrl,     setPreviewUrl]     = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [payIsrEnabled, setPayIsrEnabled] = useState(false)
  const [payIsrAmount,  setPayIsrAmount]  = useState<number>(0)
  /**
   * Comisión que se queda el procesador de la tarjeta. Se calcula sola —lo que
   * falta entre el saldo y lo que de verdad entró al banco— y se puede
   * corregir a mano. Solo aparece con tarjeta de crédito.
   */
  const [payComision,        setPayComision]        = useState<number>(0)
  const [payComisionCuenta,  setPayComisionCuenta]  = useState<string | undefined>()
  const [payModoEsTarjeta,   setPayModoEsTarjeta]   = useState(false)

  /**
   * La cuenta de gasto de Cuentas por defecto, ya elegida. Dejarla en blanco
   * obligaba a buscarla en cada cobro, teniéndola configurada.
   */
  useEffect(() => {
    if (!payModoEsTarjeta || payComisionCuenta) return
    let vivo = true
    ;(async () => {
      const codigo = (await getAccountDefaults().catch(() => ({} as any))).cardCommissionAccountCode
      if (!codigo || !vivo) return
      const cuentas: any = await getAccounts({ activas: true }).catch(() => [])
      const lista = Array.isArray(cuentas) ? cuentas : (cuentas?.data ?? [])
      const cuenta = lista.find((c: any) => String(c.code) === String(codigo))
      if (cuenta && vivo) setPayComisionCuenta(cuenta.id)
    })()
    return () => { vivo = false }
  }, [payModoEsTarjeta, payComisionCuenta])

  const [emailTemplates,    setEmailTemplates]    = useState<EmailTemplate[]>([])
  const [selectedEmailTplId, setSelectedEmailTplId] = useState<string | undefined>()

  const [payForm]  = Form.useForm()
  const [voidForm] = Form.useForm()
  const [sendForm] = Form.useForm()

  const load = async () => {
    if (!id) return
    setLoading(true)
    try {
      const [inv, accts, org] = await Promise.all([
        getInvoice(id),
        getBankAccounts({ status: 'active' }).catch(() => []),
        getEmisor().catch(() => ({ name: '' } as OrganizationProfile)),
      ])
      setInvoice(inv)
      setAccounts(Array.isArray(accts) ? accts : [])
      setCompany(org)
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar la factura')) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [id])

  if (loading) return <div style={{ textAlign: 'center', padding: 80 }}><Spin size="large" /></div>
  if (!invoice) return <Alert type="error" message="Factura no encontrada" />

  /**
   * Una factura tiene UNA moneda, y todos sus montos están en ella: el
   * precio de cada línea, el IVA, el total y el saldo. Escribirlos con «Q»
   * cuando la factura es en dólares es decir una cifra siete veces menor.
   * El equivalente en quetzales se muestra aparte, con la tasa del documento.
   */
  const enMoneda = !esLocal(invoice.currency)
  const simbolo  = enMoneda ? String(invoice.currency).toUpperCase() : 'Q'
  const m        = (n: unknown) => fmtMoneda(n, invoice.currency)
  const equivale = (n: unknown) => fmtQ(enQuetzales(n, invoice))

  const cfg         = INVOICE_STATUS_CONFIG[invoice.status as keyof typeof INVOICE_STATUS_CONFIG] ?? { label: invoice.status, color: 'default' }
  const isEditable  = invoice.status === 'draft'
  const isPaid      = invoice.status === 'paid'
  const isVoided    = invoice.status === 'voided'
  const isWritten   = invoice.status === 'written_off'
  const isSent      = invoice.status === 'sent' || invoice.status === 'partial' || invoice.status === 'overdue'
  const canPay      = !isPaid && !isVoided && !isWritten && Number(invoice.balance) > 0
  const canVoid     = !isVoided && !isPaid && !isWritten
  const isFelCertified = !!invoice.felUuid
  const journalEntries = buildJournalEntries(invoice)
  const journalTotal   = journalEntries.reduce((s, r) => s + r.debe, 0)

  // ── Handlers ────────────────────────────────────────────────────────────────
  const handlePayment = async () => {
    const v = await payForm.validateFields()
    if (payIsrEnabled && payIsrAmount <= 0) {
      message.error('Ingrese el monto de ISR retenido')
      return
    }
    // Con ISR activo: amount = efectivo adicional en banco (puede ser 0 si es solo retención)
    // El ISR va por separado — el backend suma ambos para rebajar el saldo.
    const cashAmount = Number(v.amount ?? 0)
    if (cashAmount > 0 && !v.bankAccountId) {
      message.error('Seleccione una cuenta bancaria para registrar el efectivo recibido')
      return
    }
    setSaving(true)
    try {
      await recordInvoicePayment(invoice.id, {
        paymentDate:          v.paymentDate.format('YYYY-MM-DD'),
        amount:               cashAmount,
        mode:                 v.mode,
        reference:            v.reference,
        bankAccountId:        v.bankAccountId,
        notes:                v.notes,
        ...(payIsrEnabled && payIsrAmount > 0 ? { isrRetentionAmount: payIsrAmount } : {}),
        // El procesador de la tarjeta deposita menos de lo facturado: la
        // diferencia es un gasto y así la factura se cancela al 100%.
        ...(payComision > 0
          ? { commissionAmount: payComision, ...(payComisionCuenta ? { commissionAccountId: payComisionCuenta } : {}) }
          : {}),
      })
      message.success('Pago registrado exitosamente')
      setPayModal(false)
      setPayIsrEnabled(false)
      setPayIsrAmount(0)
      setPayComision(0)
      setPayComisionCuenta(undefined)
      setPayModoEsTarjeta(false)
      payForm.resetFields()
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo registrar pago'))
    } finally { setSaving(false) }
  }

  const handleVoid = async () => {
    const v = await voidForm.validateFields()
    setSaving(true)
    try {
      if (isFelCertified) {
        await anularFelInvoice(invoice.id, v.reason)
        message.success('Factura anulada ante el SAT y en el sistema')
      } else {
        await voidInvoice(invoice.id, v.reason)
        message.success('Factura anulada')
      }
      setVoidModal(false)
      voidForm.resetFields()
      load()
    } catch (e: any) {
      const data   = e?.response?.data
      const raw    = data?.message ?? data?.error ?? data
      const errMsg = Array.isArray(raw) ? raw.join(' | ') : (typeof raw === 'string' ? raw : JSON.stringify(raw))
      message.error(errMsg || 'Error al anular', 10)
    } finally { setSaving(false) }
  }

  const applyEmailTemplate = (tplId: string | undefined, tpls: EmailTemplate[]) => {
    const tpl = tpls.find(t => t.id === tplId)
    if (!tpl) return
    const vars: Record<string, string> = {
      nombreCliente:  invoice.customerName   ?? '',
      numeroFactura:  invoice.invoiceNumber  ?? '',
      total:          `${invoice.currency ?? 'GTQ'} ${Number(invoice.total ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`,
      saldo:          `${invoice.currency ?? 'GTQ'} ${Number(invoice.balance ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`,
      fecha:          invoice.invoiceDate ? new Date(invoice.invoiceDate + 'T12:00:00').toLocaleDateString('es-GT') : '',
      nombreEmpresa:  company.name ?? '',
      moneda:         invoice.currency ?? 'GTQ',
    }
    sendForm.setFieldsValue({
      subject: replaceVars(tpl.subject, vars),
      message: replaceVars(tpl.message,  vars),
    })
  }

  const openSendModal = async () => {
    const tpls = getEmailTemplates()
    const defTpl = getDefaultEmailTemplate('factura')
    setEmailTemplates(tpls)
    setSelectedEmailTplId(defTpl?.id)
    sendForm.resetFields()
    if (defTpl) applyEmailTemplate(defTpl.id, tpls)
    setSendModal(true)
    if (invoice.customerId) {
      setLoadingEmail(true)
      getCustomer(invoice.customerId)
        .then((c: any) => { if (c?.email) sendForm.setFieldValue('to', c.email) })
        .catch(() => null)
        .finally(() => setLoadingEmail(false))
    }
  }

  const handleSend = async () => {
    const v = await sendForm.validateFields()
    setSaving(true)
    try {
      await sendInvoice(invoice.id, { to: v.to, cc: v.cc || undefined, subject: v.subject, message: v.message })
      message.success(`Factura enviada a ${v.to}`)
      setSendModal(false)
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo enviar'))
    } finally { setSaving(false) }
  }

  const handleEmitirFel = async () => {
    setEmittingFel(true)
    try {
      const updated = await emitirFelInvoice(invoice.id)
      if (updated.felUuid) {
        message.success({ content: `Factura certificada · UUID: ${updated.felUuid}`, duration: 8 })
      } else {
        message.warning(`FEL procesado: ${updated.felMensaje ?? 'Sin mensaje'}`)
      }
      setEmitirFelModal(false)
      load()
    } catch (e: any) {
      const raw = e?.response?.data?.message
      message.error(Array.isArray(raw) ? raw.join(' | ') : (raw ?? 'Error al emitir FEL'), 8)
    } finally { setEmittingFel(false) }
  }

  const handleDelete = () => {
    Modal.confirm({
      title: `Eliminar factura ${invoice.invoiceNumber}`,
      icon: <ExclamationCircleOutlined style={{ color: colors.danger }} />,
      content: (
        <div>
          <p>Esta acción eliminará <strong>permanentemente</strong> la factura y revertirá pagos, pólizas, movimientos bancarios e inventario.</p>
          <p style={{ color: colors.danger, fontWeight: 500 }}>Esta acción no se puede deshacer.</p>
        </div>
      ),
      okText: 'Sí, eliminar todo', okButtonProps: { danger: true }, cancelText: 'Cancelar',
      onOk: async () => {
        try {
          await deleteInvoice(invoice.id)
          message.success('Factura eliminada')
          navigate('/ventas/facturas')
        } catch (e: any) {
          message.error(mensajeDeError(e, 'No se pudo eliminar'))
        }
      },
    })
  }

  const handleRecompute = async () => {
    setSaving(true)
    try {
      const updated = await recomputeJournalLines(invoice.id)
      setInvoice(updated)
      message.success('Partida contable recalculada')
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo recalcular'))
    } finally { setSaving(false) }
  }

  /** Los impuestos se cargan al abrir: la pantalla no los trae de entrada. */
  const abrirClasificacion = async () => {
    setClasifTaxId(undefined)
    setShowClasif(true)
    if (taxOptions.length === 0) {
      await getTaxes()
        .then((res: any) => setTaxOptions(Array.isArray(res) ? res : (res?.data ?? [])))
        .catch(() => message.error('No se pudieron cargar los impuestos'))
    }
  }

  const handleReclasificar = async () => {
    if (!clasifTaxId || !invoice) return
    setClasificando(true)
    try {
      const updated = await reclasificarSatInvoice(invoice.id, clasifTaxId)
      setInvoice(updated)
      setShowClasif(false)
      /**
       * Si la declaración clasifica este documento por sí mismo —exento,
       * FAPE o con consignatario e incoterm— el libro cambia pero el 2237
       * no. Se dice, en vez de dejar al usuario buscando un efecto que no
       * va a ver.
       */
      if (updated.avisoClasificacionFija) {
        Modal.info({
          title: 'Impuesto actualizado, pero el formulario no cambia',
          content: updated.avisoClasificacionFija,
          okText: 'Entendido',
          width: 520,
        })
      } else {
        message.success('Clasificación SAT actualizada y póliza regenerada')
      }
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo reclasificar'))
    } finally { setClasificando(false) }
  }

  const handleDuplicate = async () => {
    setSaving(true)
    try {
      const copy = await duplicateInvoice(invoice.id)
      message.success(`Factura duplicada → ${copy.invoiceNumber}`)
      navigate(`/ventas/facturas/${copy.id}`)
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo duplicar'))
    } finally { setSaving(false) }
  }

  const handleAddComment = async () => {
    if (!newComment.trim()) return
    setSavingComment(true)
    try {
      await addInvoiceComment(invoice.id, newComment.trim())
      setNewComment('')
      load()
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo guardar el comentario')) }
    finally { setSavingComment(false) }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingFile(true)
    try {
      await attachInvoiceFile(invoice.id, file, invoice)
      message.success(`Archivo "${file.name}" adjuntado`)
      load()
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo adjuntar el archivo')) }
    finally { setUploadingFile(false); if (fileInputRef.current) fileInputRef.current.value = '' }
  }

  // ── Vista previa de adjuntos (estado declarado arriba con los demás hooks) ──
  const openPreview = async (att: Attachment) => {
    if (!att.key) return
    setPreviewFile(att)
    setPreviewUrl(null)
    setPreviewLoading(true)
    try {
      const { downloadUrl } = await requestDownloadUrl(att.key)
      setPreviewUrl(downloadUrl)
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar la vista previa')) }
    finally { setPreviewLoading(false) }
  }

  const downloadAttachment = async (att: Attachment) => {
    if (!att.key) return
    try {
      const { downloadUrl } = await requestDownloadUrl(att.key)
      window.open(downloadUrl, '_blank', 'noopener,noreferrer')
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo abrir el archivo')) }
  }

  const closePreview = () => { setPreviewFile(null); setPreviewUrl(null) }

  const attachments = (((invoice as any).customFields?.attachments ?? invoice.attachments ?? []) as Attachment[])

  const handleRemoveAttachment = async (att: Attachment) => {
    if (!att.key) return
    try {
      await removeInvoiceAttachment(invoice.id, att.key, invoice)
      message.success('Archivo eliminado')
      if (previewFile?.key === att.key) closePreview()
      load()
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo eliminar el archivo')) }
  }

  const openAnticipoModal = async () => {
    setSelectedAntId(undefined)
    setAnticipoAmount(0)
    setLoadingAnt(true)
    setAnticipoModal(true)
    try {
      const res = await getAnticipos({ customerId: invoice!.customerId })
      setAnticipos(res.data ?? [])
    } catch (e) { message.error(mensajeDeError(e, 'No se pudieron cargar los anticipos')) }
    finally { setLoadingAnt(false) }
  }

  const handleApplyAnticipo = async () => {
    if (!selectedAntId) { message.warning('Seleccione un anticipo'); return }
    setSaving(true)
    try {
      await applyAnticipo(selectedAntId, invoice!.id, anticipoAmount || undefined)
      message.success('Anticipo aplicado correctamente')
      setAnticipoModal(false)
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo aplicar el anticipo'))
    } finally { setSaving(false) }
  }

  const handleReprocessPayment = async (paymentId: string) => {
    try {
      const res = await reprocessPaymentJournal(paymentId)
      message.success(res.message ?? 'Póliza del pago reprocesada correctamente')
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo reprocesar la póliza del pago'))
    }
  }

  const handleDeletePayment = async (paymentId: string) => {
    try {
      await deletePagoRecibido(paymentId)
      message.success('Pago eliminado y saldo de factura revertido')
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo eliminar el pago'))
    }
  }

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
    { title: 'Tipo', dataIndex: 'unit', width: 80, render: (v: string) => <Text style={{ fontSize: 12 }}>{v ?? 'UND'}</Text> },
    { title: 'Cant.', dataIndex: 'quantity', width: 70, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12 }}>{v}</Text> },
    { title: 'Precio', dataIndex: 'unitPrice', width: 120, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12 }}>{m(v)}</Text> },
    {
      title: 'Total', dataIndex: 'lineTotal', width: 120, align: 'right' as const,
      render: (v: number) => <Text strong style={{ color: colors.action, fontSize: 13 }}>{m(v)}</Text>,
    },
  ]

  const paymentColumns = [
    { title: '# Pago', dataIndex: 'paymentNumber', width: 140 },
    { title: 'Fecha', dataIndex: 'paymentDate', width: 110, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    { title: 'Forma', dataIndex: 'mode', width: 130, render: (v: string) => PAYMENT_MODES.find(m => m.value === v)?.label ?? v },
    { title: 'Referencia', dataIndex: 'reference' },
    { title: 'Monto', dataIndex: 'amount', align: 'right' as const, render: (v: number) => <Text strong style={{ color: colors.success }}>{m(v)}</Text> },
    {
      title: 'Póliza', dataIndex: 'journalEntryId', width: 70, align: 'center' as const,
      render: (jeId: string | undefined, row: any) => jeId
        ? <Tooltip title="Póliza contable generada"><CheckCircleOutlined style={{ color: colors.success }} /></Tooltip>
        : can('ventas:pagos:create') ? <Tooltip title="Sin póliza — click para reprocesar">
            <Button size="small" icon={<SyncOutlined />} style={{ borderColor: colors.accent, color: colors.accent, padding: '0 6px' }} onClick={() => handleReprocessPayment(row.id)} />
          </Tooltip> : null,
    },
    {
      title: '', width: 50, align: 'center' as const,
      render: (_: any, row: any) => can('ventas:pagos:delete') ? (
        <Popconfirm title={`¿Eliminar el pago ${row.paymentNumber}?`} description="Se revertirá el saldo y se eliminará la póliza y movimiento bancario asociados." okText="Sí, eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }} onConfirm={() => handleDeletePayment(row.id)}>
          <Tooltip title="Eliminar pago"><Button size="small" danger icon={<DeleteOutlined />} style={{ padding: '0 6px' }} /></Tooltip>
        </Popconfirm>
      ) : null,
    },
  ]

  const journalCols = [
    {
      title: 'CUENTA', dataIndex: 'cuenta',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'UBICACIÓN', width: 160,
      render: () => <Text type="secondary" style={{ fontSize: 12 }}>{company.name ?? '—'}</Text>,
    },
    {
      title: 'DÉBITO', dataIndex: 'debe', width: 130, align: 'right' as const,
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{v > 0 ? Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 }) : '0.00'}</Text>,
    },
    {
      title: 'CRÉDITO', dataIndex: 'haber', width: 130, align: 'right' as const,
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: v > 0 ? colors.success : undefined }}>{v > 0 ? Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 }) : '0.00'}</Text>,
    },
  ]

  // ── Ribbon de estado ────────────────────────────────────────────────────────
  const ribbonColors: Record<string, string> = { voided: colors.danger, draft: colors.muted, paid: colors.success, sent: colors.action, partial: colors.action, overdue: colors.danger }
  const ribbonColor = ribbonColors[invoice.status] ?? colors.action

  return (
    <div data-ficha style={{ maxWidth: 960, margin: '0 auto' }}>

      {/* ── Barra de acciones ────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center',
        marginBottom: 16, padding: '10px 0',
        borderBottom: '1px solid rgba(10,10,10,0.08)',
      }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/ventas/facturas')}>
          Facturas
        </Button>
        <Divider type="vertical" />
        <Etiqueta color={cfg.color} style={{ margin: 0, fontSize: 12 }}>{cfg.label}</Etiqueta>
        {isFelCertified && <Etiqueta color={colors.success} icon={<SafetyCertificateOutlined />} style={{ margin: 0 }}>FEL</Etiqueta>}
        {invoice.felTipoDocumento && <Etiqueta style={{ margin: 0, fontSize: 11 }}>{invoice.felTipoDocumento}</Etiqueta>}
        <Divider type="vertical" />
        {can('ventas:facturas:update') && (
          <Button
            icon={<EditOutlined />}
            disabled={isVoided || isWritten}
            onClick={() => navigate(`/ventas/facturas/${invoice.id}/editar`, { state: { fromCustomerId } })}
          >
            Editar
          </Button>
        )}
        {can('ventas:facturas:send') && (
          <Button icon={<SendOutlined />} onClick={openSendModal}>
            Enviar correo
          </Button>
        )}
        <span id="__print_btn__">
          <PrintInvoiceButton invoice={invoice} company={company} />
        </span>
        {canPay && can('ventas:pagos:create') && (
          <Button
            type="primary"
            icon={<DollarOutlined />}
           
            onClick={() => { payForm.resetFields(); payForm.setFieldValue('amount', Number(invoice.balance)); setPayIsrEnabled(false); setPayIsrAmount(0); setPayModal(true) }}
          >
            Registrar pago
          </Button>
        )}
        {!isVoided && !isWritten && !isFelCertified && can('fel:certify') && (
          <Button size="small"
            icon={<SafetyCertificateOutlined />}
            style={{ borderColor: colors.action, color: colors.action }}
            onClick={() => setEmitirFelModal(true)}
          >
            Emitir FEL
          </Button>
        )}
        {canVoid && can('ventas:facturas:update') && (
          <Button size="small" danger icon={<StopOutlined />} onClick={() => setVoidModal(true)}>
            {isFelCertified ? 'Anulación FEL' : 'Anular'}
          </Button>
        )}
        {can('ventas:facturas:delete') && (
          <Button size="small" danger icon={<DeleteOutlined />} onClick={handleDelete}>
            Eliminar
          </Button>
        )}
        {!isEditable && !isVoided && can('ventas:facturas:update') && (
          <Button size="small" icon={<BookOutlined />} loading={saving} onClick={handleRecompute}>
            Recalcular
          </Button>
        )}
        {/*
          Se puede aunque esté pagada: no cambia importes, solo la casilla del
          formulario 2237. Antes, para corregir una etiqueta había que anular
          el documento y volver a emitirlo.
        */}
        {!isVoided && can('ventas:facturas:update') && (
          <Button size="small" icon={<TagOutlined />} onClick={abrirClasificacion}
            style={{ color: colors.action, borderColor: colors.action }}>
            Clasificación SAT
          </Button>
        )}
        {can('ventas:facturas:create') && (
          <Button size="small" icon={<CopyOutlined />} loading={saving} onClick={handleDuplicate}>
            Duplicar
          </Button>
        )}
        {canPay && can('ventas:pagos:create') && (
          <Button size="small"
            icon={<ThunderboltOutlined />}
            style={{ borderColor: colors.muted, color: colors.muted }}
            onClick={openAnticipoModal}
          >
            Aplicar anticipo
          </Button>
        )}
        <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleFileUpload} />
        {can('ventas:facturas:update') && (
          <Button size="small" icon={<PaperClipOutlined />} loading={uploadingFile} onClick={() => fileInputRef.current?.click()}>
            Cargar archivo
          </Button>
        )}
        {attachments.length > 0 && (
          <Popover
            trigger="click"
            placement="bottomRight"
            title="Archivos adjuntos"
            content={
              <div style={{ minWidth: 260, maxWidth: 360 }}>
                {attachments.map((a, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
                    <FileOutlined style={{ color: colors.muted }} />
                    <Text ellipsis style={{ flex: 1, fontSize: 12 }} title={a.name}>{a.name}</Text>
                    {a.key ? (
                      <>
                        <Tooltip title="Vista previa"><Button size="small" type="text" icon={<EyeOutlined />} onClick={() => openPreview(a)} /></Tooltip>
                        <Tooltip title="Descargar"><Button size="small" type="text" icon={<DownloadOutlined />} onClick={() => downloadAttachment(a)} /></Tooltip>
                        {can('ventas:facturas:update') && (
                          <Popconfirm
                            title="¿Eliminar este archivo?"
                            okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}
                            onConfirm={() => handleRemoveAttachment(a)}
                          >
                            <Tooltip title="Eliminar"><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                          </Popconfirm>
                        )}
                      </>
                    ) : (
                      <Text type="secondary" style={{ fontSize: 11 }}>sin archivo</Text>
                    )}
                  </div>
                ))}
              </div>
            }
          >
            <Button size="small" icon={<EyeOutlined />}>
              Ver archivos
              <Etiqueta color={colors.action} style={{ marginLeft: 4, fontSize: 10, padding: '0 4px' }}>{attachments.length}</Etiqueta>
            </Button>
          </Popover>
        )}
        <Button size="small" icon={<CommentOutlined />} onClick={() => setComentariosDrawer(true)}>
          Comentarios
          {(invoice.history?.length ?? 0) > 0 && (
            <Etiqueta color={colors.muted} style={{ marginLeft: 4, fontSize: 10, padding: '0 4px' }}>
              {invoice.history!.length}
            </Etiqueta>
          )}
        </Button>
      </div>

      {/* ── Vista previa de adjunto ──────────────────────────────────────── */}
      <Modal
        open={!!previewFile}
        title={previewFile?.name}
        onCancel={closePreview}
        width={900}
        footer={[
          <Button
            key="tab"
            icon={<GlobalOutlined />}
            disabled={!previewUrl}
            onClick={() => previewUrl && window.open(previewUrl, '_blank', 'noopener,noreferrer')}
          >
            Abrir en pestaña
          </Button>,
          <Button key="close" onClick={closePreview}>Cerrar</Button>,
        ]}
      >
        {previewLoading || !previewUrl ? (
          <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>
        ) : isImageFile(previewFile?.contentType, previewFile?.name) ? (
          <img src={previewUrl} alt={previewFile?.name} style={{ maxWidth: '100%', display: 'block', margin: '0 auto' }} />
        ) : isPdfFile(previewFile?.contentType, previewFile?.name) ? (
          <iframe title={previewFile?.name} src={previewUrl} style={{ width: '100%', height: '70vh', border: 0 }} />
        ) : (
          <div style={{ textAlign: 'center', padding: 32 }}>
            <Text type="secondary">Este tipo de archivo no se puede previsualizar aquí. Usá "Abrir en pestaña" para descargarlo.</Text>
          </div>
        )}
      </Modal>

      {/* ── Alertas de estado ────────────────────────────────────────────── */}
      {invoice.status === 'overdue' && (
        <Alert
          type="error" showIcon icon={<ExclamationCircleOutlined />}
          message={`Factura vencida desde ${invoice.dueDate ? dayjs(invoice.dueDate).format('DD/MM/YYYY') : ''}. Saldo pendiente: ${m(invoice.balance)}`}
          action={canPay && can('ventas:pagos:create') ? <Button size="small" type="primary" danger onClick={() => { payForm.resetFields(); payForm.setFieldValue('amount', Number(invoice.balance)); setPayIsrEnabled(false); setPayIsrAmount(0); setPayModal(true) }}>Registrar pago</Button> : null}
          style={{ marginBottom: 12 }}
        />
      )}
      {!isVoided && !invoice.journalEntryId && invoice.status !== 'draft' && (
        <Alert
          type="warning" showIcon
          message="Esta factura no tiene póliza contable"
          description={<Space size={4} direction="vertical" style={{ fontSize: 12 }}>
            <span>Configure la cuenta CxC en <strong>Ventas → Clientes → {invoice.customerName}</strong> y luego regenere la póliza.</span>
            <Button size="small" icon={<SyncOutlined />} loading={saving} onClick={handleRecompute}>Regenerar póliza ahora</Button>
          </Space>}
          style={{ marginBottom: 12 }}
        />
      )}

      {/* ── Documento de factura ─────────────────────────────────────────── */}
      <div style={{ background: colors.surface, borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.08)', overflow: 'hidden', position: 'relative' }}>

        {/* Ribbon de estado */}
        <div style={{
          position: 'absolute', top: 18, left: -28, width: 120, textAlign: 'center',
          background: ribbonColor, color: colors.surface, fontSize: 11, fontWeight: 700,
          padding: '3px 0', transform: 'rotate(-45deg)', letterSpacing: 1,
          boxShadow: '0 2px 4px rgba(0,0,0,0.2)', zIndex: 1,
          textTransform: 'uppercase',
        }}>
          {cfg.label}
        </div>

        {/* Cabecera del documento */}
        <div style={{ padding: '32px 40px 24px', display: 'grid', gridTemplateColumns: '1fr auto', gap: 24 }}>
          {/* Izquierda: datos de la empresa */}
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
            {company.website && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{company.website}</Text>}
          </div>

          {/* Derecha: tipo documento + saldo adeudado */}
          <div style={{ textAlign: 'right', minWidth: 240 }}>
            <Title level={3} style={{ margin: '0 0 4px', color: colors.ink }}>
              {invoice.felTipoDocumento ?? 'Factura'}
            </Title>
            {invoice.facturaExenta && (
              <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                No genera derecho a crédito fiscal
              </Text>
            )}
            <div style={{ marginTop: 8 }}>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>
                {isPaid ? 'Pagado' : 'Saldo adeudado'}
              </Text>
              <Text style={{
                fontSize: 22, fontWeight: 800, fontVariantNumeric: 'tabular-nums',
                color: isPaid ? colors.success : Number(invoice.balance) > 0 ? colors.action : colors.success,
              }}>
                {m(invoice.balance)}
              </Text>
              {enMoneda && (
                <Text type="secondary" style={{ fontSize: 12, display: 'block', fontVariantNumeric: 'tabular-nums' }}>
                  {equivale(invoice.balance)} · T/C {Number(invoice.exchangeRate ?? 1).toFixed(6)}
                </Text>
              )}
            </div>
          </div>
        </div>

        <Divider style={{ margin: '0 40px' }} />

        {/* Datos de cliente + metadatos de factura */}
        <div style={{ padding: '20px 40px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
              Facturar a
            </Text>
            <Link to={`/ventas/clientes/${invoice.customerId}`} style={{ fontSize: 15, fontWeight: 600, color: colors.action, display: 'block' }}>
              {invoice.customerName}
            </Link>
            {invoice.customerTaxId && (
              <Text type="secondary" style={{ fontSize: 12 }}>NIT: {invoice.customerTaxId}</Text>
            )}
          </div>
          <div>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6, width: '50%' }}>Fecha de la factura</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong>{dayjs(invoice.invoiceDate).format('DD MMM YYYY')}</Text></td>
                </tr>
                {invoice.dueDate && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Fecha de vencimiento</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text strong style={{ color: !isPaid && dayjs(invoice.dueDate).isBefore(dayjs()) ? colors.danger : undefined }}>
                        {dayjs(invoice.dueDate).format('DD MMM YYYY')}
                      </Text>
                    </td>
                  </tr>
                )}
                {invoice.purchaseOrderRef && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>N.° de orden de compra</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong>OC: {invoice.purchaseOrderRef}</Text></td>
                  </tr>
                )}
                {invoice.felSerie && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Serie</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{invoice.felSerie}</Text></td>
                  </tr>
                )}
                {invoice.felNumero && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Número</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{invoice.felNumero}</Text></td>
                  </tr>
                )}
                {invoice.felAutorizacion && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Autorización</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', wordBreak: 'break-all' }}>{invoice.felAutorizacion}</Text>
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
            dataSource={invoice.items ?? []}
            columns={itemColumns}
            rowKey="id"
            pagination={false}
            size="small"
            scroll={{ x: 600 }}
            style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
          />

          {/* Totales */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <div style={{ minWidth: 280 }}>
              {Number(invoice.discountAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text type="secondary">Descuento</Text>
                  <Text style={{ color: colors.danger }}>− {m(invoice.discountAmount)}</Text>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                <Text type="secondary">IVA {invoice.facturaExenta ? '(Exento)' : '(12%)'}</Text>
                <Text>{invoice.facturaExenta ? m(0) : m(invoice.taxAmount)}</Text>
              </div>
              <Divider style={{ margin: '8px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <Text strong style={{ fontSize: 14 }}>Total</Text>
                <Text strong style={{ fontSize: 14, color: colors.action, fontVariantNumeric: 'tabular-nums' }}>{m(invoice.total)}</Text>
              </div>
              {Number(invoice.isrRetentionAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.ink }}>ISR Retención (retenida por cliente)</Text>
                  <Text style={{ color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>− {m(invoice.isrRetentionAmount)}</Text>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <Text strong style={{ fontSize: 14 }}>Saldo adeudado</Text>
                <Text strong style={{ fontSize: 14, color: isPaid ? colors.success : colors.action, fontVariantNumeric: 'tabular-nums' }}>{m(invoice.balance)}</Text>
              </div>
              {enMoneda && (
                <>
                  <Divider style={{ margin: '8px 0' }} dashed />
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Tipo de cambio</Text>
                    <Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {Number(invoice.exchangeRate ?? 1).toFixed(6)}
                    </Text>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Total en quetzales</Text>
                    <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{equivale(invoice.total)}</Text>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Saldo en quetzales</Text>
                    <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{equivale(invoice.balance)}</Text>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer del documento */}
        {invoice.notes && (
          <div style={{ padding: '0 40px 20px' }}>
            <Text type="secondary" style={{ fontSize: 12, fontStyle: 'italic' }}>{invoice.notes}</Text>
          </div>
        )}

        {/* ── Más información ──────────────────────────────────────────────── */}
        <Divider style={{ margin: 0 }} />
        <div style={{ padding: '20px 40px', background: colors.neutralSoft }}>
          <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 14 }}>
            Más información
          </Text>
          <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '10px 0', fontSize: 13 }}>
            <Text type="secondary">Factura N°</Text>
            <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{invoice.invoiceNumber}</Text>
            {company.name && <><Text type="secondary">Empresa</Text><Text>{company.name}</Text></>}
            {invoice.currency && <><Text type="secondary">Moneda</Text><Text>{invoice.currency}</Text></>}
            {invoice.lugarExpedicion && <><Text type="secondary">Lugar de expedición</Text><Text>{invoice.lugarExpedicion}</Text></>}
          </div>

          {/* Campos FEL personalizados */}
          {isFelCertified && (
            <>
              <Divider style={{ margin: '16px 0 14px' }} />
              <Text style={{ fontSize: 11, fontWeight: 700, color: colors.action, textTransform: 'uppercase', letterSpacing: 0.8, display: 'block', marginBottom: 12 }}>
                Campos FEL / SAT
              </Text>
              <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '10px 0', fontSize: 13 }}>
                {invoice.felTipoDocumento && <><Text type="secondary">Tipo de documento</Text><Text>{invoice.felTipoDocumento}</Text></>}
                {invoice.felSerie && <><Text type="secondary">Serie</Text><Text style={{ fontVariantNumeric: 'tabular-nums' }}>{invoice.felSerie}</Text></>}
                {invoice.felNumero && <><Text type="secondary">Número</Text><Text style={{ fontVariantNumeric: 'tabular-nums' }}>{invoice.felNumero}</Text></>}
                {invoice.felAutorizacion && <><Text type="secondary">Autorización</Text><Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, wordBreak: 'break-all' }}>{invoice.felAutorizacion}</Text></>}
                {(invoice as any).felMensaje && <><Text type="secondary">Mensaje</Text><Text>{(invoice as any).felMensaje}</Text></>}
                {invoice.felUuid && <><Text type="secondary">UUID</Text><Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, wordBreak: 'break-all' }}>{invoice.felUuid}</Text></>}
                {invoice.felUrl && (
                  <>
                    <Text type="secondary">URL</Text>
                    <a href={invoice.felUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                      <GlobalOutlined style={{ marginRight: 4 }} />{invoice.felUrl}
                    </a>
                  </>
                )}
                {invoice.felCertificadaAt && (
                  <><Text type="secondary">Fecha de certificación</Text><Text>{dayjs(invoice.felCertificadaAt).format('DD/MM/YYYY HH:mm:ss')}</Text></>
                )}
              </div>
              {invoice.felFrases && invoice.felFrases.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>Frases: </Text>
                  <Space wrap style={{ marginLeft: 8 }}>
                    {invoice.felFrases.map((f, i) => (
                      <Etiqueta key={i} color={colors.muted} style={{ fontSize: 11 }}>Tipo {f.tipoFrase} Esc. {f.codigoEscenario}</Etiqueta>
                    ))}
                  </Space>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Diario / Póliza contable ──────────────────────────────────────── */}
        <Divider style={{ margin: 0 }} />
        <div style={{ padding: '20px 40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Diario
            </Text>
            <Space>
              <Etiqueta color="default" style={{ fontSize: 11, cursor: 'default' }}>
                {invoice.currency ?? 'GTQ'}
              </Etiqueta>
              {invoice.journalEntryId && (
                <Text type="secondary" style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                  {(invoice as any).journalEntryNumber ?? invoice.journalEntryId?.slice(0, 8)}
                </Text>
              )}
            </Space>
          </div>
          {journalEntries.length > 0 ? (
            <>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 10 }}>
                El importe se muestra en su moneda base <Etiqueta style={{ fontSize: 10 }}>{invoice.currency ?? 'GTQ'}</Etiqueta>
              </Text>
              <div style={{ fontWeight: 600, fontSize: 12, color: colors.inkSoft, marginBottom: 6 }}>Factura</div>
              <ResponsiveTable
                dataSource={journalEntries}
                columns={journalCols}
                rowKey="key"
                size="small"
                pagination={false}
                style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
                summary={() => (
                  <Table.Summary fixed>
                    <Table.Summary.Row style={{ background: colors.neutralSoft }}>
                      <Table.Summary.Cell index={0} colSpan={2}>
                        <Text strong style={{ fontSize: 12 }}>Total</Text>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={2} align="right">
                        <Text strong style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                          {Number(journalTotal).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
                        </Text>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={3} align="right">
                        <Text strong style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: colors.success }}>
                          {Number(journalTotal).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
                        </Text>
                      </Table.Summary.Cell>
                    </Table.Summary.Row>
                  </Table.Summary>
                )}
              />
            </>
          ) : (
            <Alert type="info" showIcon message="Sin partida contable — use Regenerar póliza para crearla." />
          )}
        </div>

        {/* ── Historial de pagos ───────────────────────────────────────────── */}
        {(invoice.payments ?? []).length > 0 && (
          <>
            <Divider style={{ margin: 0 }} />
            <div style={{ padding: '20px 40px 28px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Historial de pagos
                </Text>
                {canPay && can('ventas:pagos:create') && (
                  <Button size="small" type="primary" icon={<DollarOutlined />}
                    onClick={() => { payForm.resetFields(); payForm.setFieldValue('amount', Number(invoice.balance)); setPayIsrEnabled(false); setPayIsrAmount(0); setPayModal(true) }}>
                    + Pago
                  </Button>
                )}
              </div>
              <ResponsiveTable
                dataSource={invoice.payments}
                columns={paymentColumns}
                rowKey="id"
                pagination={false}
                size="small"
                style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
              />
            </div>
          </>
        )}

      </div>

      {/* ── Modales (sin cambios de lógica) ──────────────────────────────── */}

      <Modal
        title={<><DollarOutlined /> Registrar pago — {invoice.invoiceNumber}</>}
        open={payModal} onOk={handlePayment} onCancel={() => setPayModal(false)}
        okText="Registrar pago"
        okButtonProps={{ loading: saving, style: { background: colors.success, borderColor: colors.success } }}
        width={520}
      >
        <Form
          form={payForm} layout="vertical" style={{ marginTop: 8 }}
          onValuesChange={(cambios, todos) => {
            const esTarjeta = String(todos.mode ?? '') === 'credit_card'
            setPayModoEsTarjeta(esTarjeta)
            if (!esTarjeta) { setPayComision(0); return }
            // Lo que falta entre el saldo y lo que entró al banco ES la comisión.
            if ('amount' in cambios || 'mode' in cambios) {
              const entro = Number(todos.amount ?? 0)
              const falta = Math.round((Number(invoice.balance) - entro - payIsrAmount) * 100) / 100
              setPayComision(Math.max(0, falta))
            }
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Form.Item name="paymentDate" label="Fecha de pago" rules={[{ required: true }]} initialValue={dayjs()}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
            <Form.Item name="amount" label={payIsrEnabled ? 'Efectivo al banco (opcional)' : 'Monto'} rules={[{ required: !payIsrEnabled }]}>
              <InputNumber style={{ width: '100%' }} min={0} step={0.01} prefix={simbolo} max={Number(invoice.balance)} precision={2} placeholder={payIsrEnabled ? '0.00 — dejar en 0 si es solo retención ISR' : undefined} />
            </Form.Item>
            <Form.Item name="mode" label="Forma de pago" initialValue="bank_transfer">
              <Select options={PAYMENT_MODES} />
            </Form.Item>
            <Form.Item name="bankAccountId" label="Cuenta bancaria">
              <Select allowClear placeholder="Sin cuenta específica" options={accounts.map(a => ({ value: a.id, label: a.name }))} />
            </Form.Item>
          </div>
          <Form.Item name="reference" label="Referencia / # comprobante">
            <Input placeholder="Ej: TRF-2025-001, cheque #123" />
          </Form.Item>
          <Form.Item name="notes" label="Notas">
            <Input.TextArea rows={2} />
          </Form.Item>

          {/* ISR retenido al pago */}
          <Form.Item label="¿Incluye retención ISR?">
            <Radio.Group value={payIsrEnabled ? 'si' : 'no'} onChange={e => {
              const on = e.target.value === 'si'
              setPayIsrEnabled(on)
              setPayIsrAmount(0)
              if (on) {
                payForm.setFieldValue('amount', 0)  // efectivo extra empieza en 0 — llenar solo si hay cash además del ISR
              } else {
                payForm.setFieldValue('amount', Number(invoice.balance))
              }
            }}>
              <Radio value="no">No</Radio>
              <Radio value="si">Sí — retención fiscal en origen</Radio>
            </Radio.Group>
          </Form.Item>
          {payIsrEnabled && (
            <div style={{ background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '12px 16px', marginBottom: 12 }}>
              <Form.Item label="ISR retenido por el cliente" style={{ marginBottom: 8 }}>
                <InputNumber
                  style={{ width: '100%' }} prefix={simbolo} min={0.01} step={0.01} precision={2}
                  max={Number(invoice.balance)}
                  value={payIsrAmount || undefined}
                  placeholder="0.00"
                  onChange={v => setPayIsrAmount(v ?? 0)}
                />
              </Form.Item>
              {(() => {
                const efectivo = Number(payForm.getFieldValue('amount') ?? 0)
                const totalAbonado = efectivo + payIsrAmount
                return (
                  <div style={{ fontSize: 12, color: colors.ink, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {efectivo > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Efectivo recibido en banco:</span>
                      <span>{m(efectivo)}</span>
                    </div>}
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>ISR retenido por cliente:</span>
                      <span>{m(payIsrAmount)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, borderTop: `1px solid ${colors.borderStrong}`, paddingTop: 4, marginTop: 2 }}>
                      <span>Total que se abona al saldo:</span>
                      <span>{m(totalAbonado)}</span>
                    </div>
                  </div>
                )
              })()}
            </div>
          )}

          {/*
            * Tarjeta de crédito: el procesador deposita menos de lo facturado.
            * Sin este bloque el usuario tenía dos salidas y las dos dejaban un
            * error — registrar lo depositado y dejar la factura con saldo, o
            * registrar el total y descuadrar el banco.
            */}
          {payModoEsTarjeta && (
            <div style={{ background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 6, padding: '12px 16px', marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: colors.ink, marginBottom: 10 }}>
                Escribe arriba <strong>lo que de verdad entró al banco</strong>: la diferencia
                contra el saldo se calcula sola como comisión y la factura queda cancelada
                completa. Corrígela solo si el procesador cobró otra cosa.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 13, marginBottom: 4 }}>Comisión retenida (calculada)</div>
                  <InputNumber
                    style={{ width: '100%' }} prefix={simbolo} min={0} step={0.01} precision={2}
                    max={Number(invoice.balance)}
                    value={payComision || undefined}
                    placeholder="0.00"
                    onChange={v => setPayComision(v ?? 0)}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 13, marginBottom: 4 }}>Cuenta de gasto</div>
                  <AccountSelect
                    value={payComisionCuenta}
                    onChange={setPayComisionCuenta}
                    placeholder="La de Cuentas por defecto"
                  />
                </div>
              </div>
              {payComision > 0 && (
                <div style={{ fontSize: 12, color: colors.ink, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Entra al banco:</span><span>{m(Number(payForm.getFieldValue('amount') ?? 0))}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Comisión al gasto:</span><span>{m(payComision)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, borderTop: `1px solid ${colors.accentSoft}`, paddingTop: 4, marginTop: 2 }}>
                    <span>Se abona a la factura:</span>
                    <span>{m(Number(payForm.getFieldValue('amount') ?? 0) + payComision + payIsrAmount)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <Alert type="info" showIcon message={`Saldo pendiente: ${m(invoice.balance)}`}
            description={Number(invoice.paidAmount) === 0 ? 'Este pago saldará la factura completamente.' : 'Pago parcial — quedará saldo pendiente.'} />
        </Form>
      </Modal>

      {/*
        Clasificación SAT — igual que en compras.
        Solo se ofrecen impuestos de LA MISMA TASA que el documento: con otra
        tasa los importes cambiarían, y eso ya no es clasificar.
      */}
      <Modal
        title="Clasificación SAT del documento"
        open={showClasif}
        onCancel={() => setShowClasif(false)}
        onOk={handleReclasificar}
        okText="Reclasificar"
        okButtonProps={{ loading: clasificando, disabled: !clasifTaxId }}
        cancelText="Cancelar"
        destroyOnClose
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 14 }}
          message="Esto no edita el documento"
          description={
            <span style={{ fontSize: 12 }}>
              Cambia en qué renglón del formulario 2237 cae esta venta. No toca
              importes, ni el saldo, ni los pagos — por eso se puede aunque esté
              pagada. La póliza se regenera, porque el impuesto nuevo puede
              llevar otra cuenta.
            </span>
          }
        />
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Impuesto</div>
        <Select
          value={clasifTaxId}
          onChange={setClasifTaxId}
          style={{ width: '100%' }}
          placeholder="Elegir el impuesto de la casilla…"
          showSearch
          optionFilterProp="label"
          options={taxOptions
            .filter(t => t.isActive && !t.isWithholding
              && (t.applicability === 'sales' || t.applicability === 'both'))
            .map(t => ({
              value: t.id,
              label: `${t.code ? `${t.code} · ` : ''}${t.name} — ${Number(t.rate)}%`,
            }))}
        />
        <div style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>
          Tiene que ser de la misma tasa que el documento. Si no coincide, el
          sistema lo rechaza: reclasificar no puede cambiar los importes.
        </div>
      </Modal>

      <Modal
        title={<><ThunderboltOutlined style={{ color: colors.muted }} /> Aplicar anticipo — {invoice.invoiceNumber}</>}
        open={anticipoModal} onCancel={() => setAnticipoModal(false)} onOk={handleApplyAnticipo}
        okText="Aplicar anticipo"
        okButtonProps={{ loading: saving, style: { background: colors.muted, borderColor: colors.muted }, disabled: !selectedAntId || anticipoAmount <= 0 }}
        cancelText="Cancelar" width={520}
      >
        {loadingAnt ? <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div> : anticipos.length === 0 ? (
          <Alert type="info" showIcon message="Sin anticipos disponibles para este cliente"
            description={<span>No hay anticipos con saldo disponible para <strong>{invoice.customerName}</strong>.</span>} />
        ) : (
          <Form layout="vertical" style={{ marginTop: 8 }}>
            <Form.Item label="Anticipo a aplicar" required>
              <Select placeholder="Seleccionar anticipo..." style={{ width: '100%' }} value={selectedAntId}
                onChange={(val) => { setSelectedAntId(val); const ant = anticipos.find(a => a.id === val); if (ant) setAnticipoAmount(Math.min(Number(ant.balance), Number(invoice.balance))) }}
                options={anticipos.map(a => ({ value: a.id, label: `${a.invoiceNumber} — Q ${Number(a.balance).toLocaleString('es-GT', { minimumFractionDigits: 2 })} disponible` }))}
              />
            </Form.Item>
            {selectedAntId && (() => {
              const ant = anticipos.find(a => a.id === selectedAntId)!
              const maxAmt = Math.min(Number(ant.balance), Number(invoice.balance))
              return (<>
                <Form.Item label={`Monto a aplicar (máx Q ${maxAmt.toLocaleString('es-GT', { minimumFractionDigits: 2 })})`}>
                  <InputNumber style={{ width: '100%' }} prefix={simbolo} min={0.01} max={maxAmt} step={0.01} precision={2} value={anticipoAmount} onChange={(v) => setAnticipoAmount(v ?? maxAmt)} />
                </Form.Item>
                <Alert type="info" showIcon message={`Anticipo ${ant.invoiceNumber} · Saldo: Q ${Number(ant.balance).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`}
                  description={`Se aplicarán Q ${(anticipoAmount || 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })} al saldo pendiente.`} />
              </>)
            })()}
          </Form>
        )}
      </Modal>

      <Modal
        title={<><StopOutlined /> {isFelCertified ? 'Anular DTE ante SAT' : 'Anular factura'}</>}
        open={voidModal} onOk={handleVoid} onCancel={() => { setVoidModal(false); voidForm.resetFields() }}
        okText={isFelCertified ? 'Anular ante SAT y en sistema' : 'Anular'}
        okButtonProps={{ loading: saving, danger: true }} width={480}
      >
        {isFelCertified ? (
          <Alert type="error" showIcon message="Anulación de Factura Electrónica (FEL)"
            description={<span>Esta factura está <strong>certificada ante el SAT</strong>. Si el SAT aprueba, quedará anulada en el sistema. UUID: <code style={{ fontSize: 11 }}>{invoice?.felUuid}</code></span>}
            style={{ marginBottom: 16 }} />
        ) : (
          <Alert type="warning" message="Esta acción no se puede deshacer." showIcon style={{ marginBottom: 16 }} />
        )}
        <Form form={voidForm} layout="vertical">
          <Form.Item name="reason" label="Motivo de anulación" rules={[{ required: true, message: 'El motivo es requerido' }]}
            extra={isFelCertified ? 'Este motivo se enviará al SAT como justificación.' : undefined}>
            <Input.TextArea rows={3} placeholder="Describe el motivo de la anulación…" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={<><SafetyCertificateOutlined style={{ color: colors.action }} /> Emitir Factura Electrónica (FEL)</>}
        open={emitirFelModal} onCancel={() => setEmitirFelModal(false)}
        footer={[
          <Button key="cancel" onClick={() => setEmitirFelModal(false)}>Cancelar</Button>,
          <Button key="emit" type="primary" loading={emittingFel} icon={<SafetyCertificateOutlined />}
            onClick={handleEmitirFel}>
            Certificar ante SAT
          </Button>,
        ]}
        width={520}
      >
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          message="Esta acción enviará la factura a FelPlex para su validación ante el SAT de Guatemala."
          description="Una vez certificada no podrá modificarse. Se generarán UUID, Serie, Número, Autorización y URL." />
        <div style={{ background: colors.neutralSoft, border: '1px solid rgba(10,10,10,0.08)', borderRadius: 6, padding: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <div><Text type="secondary">Factura:</Text> <Text strong>{invoice.invoiceNumber}</Text></div>
            <div><Text type="secondary">Tipo doc.:</Text> <Etiqueta color={colors.action}>{invoice.felTipoDocumento || 'FACT'}</Etiqueta></div>
            <div><Text type="secondary">Cliente:</Text> <Text>{invoice.customerName}</Text></div>
            <div><Text type="secondary">NIT:</Text> <Text>{invoice.customerTaxId || 'CF'}</Text></div>
            <div><Text type="secondary">Total:</Text> <Text strong style={{ color: colors.action }}>Q {Number(invoice.total).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text></div>
            <div><Text type="secondary">Exenta:</Text> <Text>{invoice.facturaExenta ? 'Sí' : 'No'}</Text></div>
            {invoice.lugarExpedicion && <div style={{ gridColumn: '1 / -1' }}><Text type="secondary">Lugar:</Text> <Text>{invoice.lugarExpedicion}</Text></div>}
          </div>
        </div>
      </Modal>

      <Modal
        title={<><SendOutlined /> Enviar por correo electrónico — {invoice.invoiceNumber}</>}
        open={sendModal} onOk={handleSend} onCancel={() => setSendModal(false)}
        okText="Enviar" okButtonProps={{ loading: saving, style: { background: colors.action } }}
        width={560}
      >
        <Form form={sendForm} layout="vertical" style={{ marginTop: 8 }}>
          {/* Selector de plantilla */}
          {emailTemplates.length > 0 && (
            <Form.Item label="Plantilla de correo" style={{ marginBottom: 12 }}>
              <Select
                value={selectedEmailTplId}
                onChange={id => {
                  setSelectedEmailTplId(id)
                  applyEmailTemplate(id, emailTemplates)
                }}
                options={emailTemplates.map(t => ({ label: t.name, value: t.id }))}
                placeholder="Seleccionar plantilla"
              />
            </Form.Item>
          )}
          <Form.Item
            name="to" label="Enviar a"
            rules={[{ required: true, message: 'Requerido' }, { type: 'email', message: 'Correo inválido' }]}
          >
            <Input
              prefix={loadingEmail ? <SyncOutlined spin style={{ color: colors.muted2 }} /> : undefined}
              placeholder={loadingEmail ? 'Cargando email del cliente…' : 'destinatario@empresa.com'}
            />
          </Form.Item>
          <Form.Item name="cc" label="Cc" rules={[{ type: 'email', message: 'Correo inválido' }]}>
            <Input placeholder="copia@empresa.com (opcional)" />
          </Form.Item>
          <Form.Item name="subject" label="Asunto" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="message" label="Mensaje adicional">
            <Input.TextArea rows={3} placeholder="Mensaje personalizado (opcional)" />
          </Form.Item>
          <Alert
            type="info" showIcon style={{ marginTop: 4 }}
            message="El correo incluirá el resumen de la factura con el importe total y las cuentas bancarias configuradas en tu empresa."
          />
        </Form>
      </Modal>

      <span id="__print_btn__" style={{ display: 'none' }}>
        <PrintInvoiceButton invoice={invoice} company={company} />
      </span>

      {/* ── Drawer Comentarios / Historial ─────────────────────────────────── */}
      <Drawer
        title={<Space><CommentOutlined /><span>Historial y comentarios — {invoice.invoiceNumber}</span></Space>}
        placement="right" width={420}
        open={comentariosDrawer} onClose={() => setComentariosDrawer(false)}
      >
        {/* Adjuntos */}
        {(() => {
          const atts = ((invoice as any).customFields?.attachments ?? invoice.attachments ?? []) as NonNullable<Invoice['attachments']>
          return atts.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
              Archivos adjuntos
            </Text>
            {atts.map((a, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: `1px solid ${colors.neutralSoft}` }}>
                <FileOutlined style={{ color: colors.muted }} />
                <div style={{ flex: 1 }}>
                  {a.key
                    ? <DocumentLink documentKey={a.key} label={a.name} docType={a.contentType?.includes('pdf') ? 'fel-pdf' : undefined} />
                    : <Text style={{ fontSize: 13 }}>{a.name}</Text>}
                  <Text type="secondary" style={{ fontSize: 11, display: 'block' }}>
                    {(a.size / 1024).toFixed(0)} KB · {dayjs(a.at).format('DD/MM/YYYY HH:mm')}
                  </Text>
                </div>
                {a.key && (
                  <>
                    <Tooltip title="Vista previa">
                      <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => openPreview(a)} />
                    </Tooltip>
                    {can('ventas:facturas:update') && (
                      <Popconfirm
                        title="¿Eliminar este archivo?"
                        okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}
                        onConfirm={() => handleRemoveAttachment(a)}
                      >
                        <Tooltip title="Eliminar"><Button type="text" size="small" danger icon={<DeleteOutlined />} /></Tooltip>
                      </Popconfirm>
                    )}
                  </>
                )}
              </div>
            ))}
            <Divider style={{ margin: '16px 0 12px' }} />
          </div>
          )
        })()}

        {/* Timeline historial */}
        <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 12 }}>
          Historial de movimientos
        </Text>
        {(invoice.history?.length ?? 0) === 0 ? (
          <Text type="secondary" style={{ fontSize: 13 }}>Sin movimientos registrados.</Text>
        ) : (
          <Timeline
            items={[...invoice.history!].reverse().map((h, i) => ({
              key: i,
              dot: h.action === 'comment' ? <CommentOutlined style={{ color: colors.action }} /> : <UserOutlined style={{ color: colors.muted }} />,
              children: (
                <div>
                  <Text style={{ fontSize: 12, fontWeight: 600 }}>
                    {h.action === 'created'         ? 'Factura creada'
                      : h.action === 'comment'      ? 'Comentario'
                      : h.action === 'attached_file' ? 'Archivo adjunto'
                      : h.action === 'duplicated_from' ? 'Duplicada desde otra factura'
                      : h.action}
                  </Text>
                  {h.note && <Text style={{ fontSize: 12, display: 'block', color: colors.inkSoft, marginTop: 2 }}>{h.note}</Text>}
                  <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 2 }}>
                    {/^[0-9a-f-]{36}$/i.test(h.by)
                      ? (currentUser?.id === h.by
                          ? (currentUser.fullName ?? `${currentUser.firstName} ${currentUser.lastName}`.trim())
                          : 'Usuario del sistema')
                      : h.by} · {dayjs(h.at).format('DD/MM/YYYY HH:mm')}
                  </Text>
                </div>
              ),
            }))}
          />
        )}

        {/* Agregar comentario */}
        <Divider style={{ margin: '16px 0 12px' }} />
        <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
          Agregar comentario
        </Text>
        <Input.TextArea
          rows={3} value={newComment} onChange={e => setNewComment(e.target.value)}
          placeholder="Escribe un comentario o nota interna…"
          style={{ marginBottom: 8 }}
        />
        <Button type="primary" block loading={savingComment} onClick={handleAddComment}
         
          disabled={!newComment.trim()}
        >
          Guardar comentario
        </Button>
      </Drawer>
    </div>
  )
}
