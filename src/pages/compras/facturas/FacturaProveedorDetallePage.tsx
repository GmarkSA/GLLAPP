import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { getApiError } from '../../../api/axios'
import {
  Button, Typography, Table, Divider, Spin, message,
  Modal, Form, Input, InputNumber, Select, DatePicker, Alert, Popconfirm, Space, Checkbox, Popover, Tooltip,
} from 'antd'
import {
  ArrowLeftOutlined, EditOutlined, CheckOutlined, DollarOutlined,
  SyncOutlined, StopOutlined, DeleteOutlined, GlobalOutlined, ThunderboltOutlined, SaveOutlined, CloseOutlined, TagOutlined,
  UploadOutlined, MailOutlined, SendOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getBill, approveBill, voidBill, deleteBill, regenerateBillJournalEntry, reclasificarSatBill,
  getJournalEntry, recordBillPayment, getVendorAdvances, applyVendorAdvanceToBill,
  updateBill, attachBillFile, sendBill, getVendorBillPayments, deleteVendorPayment,
  BILL_STATUS_CONFIG, BILL_TYPE_CONFIG,
  type PurchaseInvoice, type JournalEntry, type JournalEntryLine, type VendorAdvance, type BillItem,
} from '../../../api/compras'
import { getEmailTemplates, getDefaultEmailTemplate, replaceVars, type EmailTemplate } from '../../../api/emailTemplates'
import { getBankAccounts } from '../../../api/bancos'
import { getEmisor } from '../../../api/emisor'
import type { OrganizationProfile } from '../../../api/configuracion'
import { getTaxes, type Tax } from '../../../api/impuestos'
import { getVendor } from '../../../api/contactos'
import { useCentrosOptions } from '../../../components/SelectorDimensionesAnaliticas'
import { useCan } from '../../../auth/can'
import { esLocal, fmtQ, fmtMoneda, enQuetzales } from '../../../utils/moneda'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title, Text } = Typography

const PAYMENT_MODE_LABELS: Record<string, string> = {
  bank_transfer: 'Transferencia bancaria', cash: 'Efectivo',
  check: 'Cheque', credit_card: 'Tarjeta crédito', debit_card: 'Tarjeta débito', other: 'Otro',
}

export default function FacturaProveedorDetallePage() {
  const { id }   = useParams<{ id: string }>()
  const navigate = useNavigate()
  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const location = useLocation()
  const fromVendorId = (location.state as any)?.fromVendorId as string | undefined

  const [bill,         setBill]         = useState<PurchaseInvoice | null>(null)
  const [company,      setCompany]      = useState<OrganizationProfile>({ name: '' })
  const [journal,      setJournal]      = useState<JournalEntry | null>(null)
  const [reclasEntry,  setReclasEntry]  = useState<JournalEntry | null>(null)
  const [bankAccounts, setBankAccounts] = useState<any[]>([])
  const [advances,     setAdvances]     = useState<VendorAdvance[]>([])
  const [loading,      setLoading]      = useState(true)
  const [approving,    setApproving]    = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [voiding,      setVoiding]      = useState(false)
  const [showVoid,     setShowVoid]     = useState(false)
  const [showPay,      setShowPay]      = useState(false)
  const [paying,       setPaying]       = useState(false)
  const [showAdv,      setShowAdv]      = useState(false)
  const [loadingAdv,   setLoadingAdv]   = useState(false)
  const [applyingAdv,  setApplyingAdv]  = useState(false)
  const [selectedAdvId, setSelectedAdvId] = useState<string | undefined>()
  const [advAmount,    setAdvAmount]    = useState(0)
  const [advApplyDate, setAdvApplyDate] = useState<string>(dayjs().format('YYYY-MM-DD'))
  const [voidForm]  = Form.useForm()
  const [payForm]   = Form.useForm()
  const [showEdit,   setShowEdit]   = useState(false)
  const [editSaving, setEditSaving] = useState(false)
  const [editForm]  = Form.useForm()
  const [inlineEdit,  setInlineEdit]  = useState(false)
  const [inlineSaving, setInlineSaving] = useState(false)
  const [reclasificando, setReclasificando] = useState(false)
  const [editedItems,  setEditedItems]  = useState<BillItem[]>([])
  const [taxOptions,       setTaxOptions]       = useState<Tax[]>([])
  const [editIsrEnabled,   setEditIsrEnabled]   = useState(false)
  const [editIsrAmount,    setEditIsrAmount]    = useState(0)
  const [editingIsrAmt,    setEditingIsrAmt]    = useState(false)
  const [vendorIsrTax,     setVendorIsrTax]     = useState<Tax | null>(null)
  const [loadingVendorIsr, setLoadingVendorIsr] = useState(false)
  const [centrosCosto, centrosBeneficio] = useCentrosOptions()
  const [uploadingFile,     setUploadingFile]     = useState(false)
  const [showEmailModal,    setShowEmailModal]     = useState(false)
  const [sendingEmail,      setSendingEmail]       = useState(false)
  const [emailTemplates,    setEmailTemplates]     = useState<EmailTemplate[]>([])
  const [selectedEmailTplId, setSelectedEmailTplId] = useState<string | undefined>()
  const [emailForm] = Form.useForm()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [billPayments,    setBillPayments]    = useState<any[]>([])
  const [deletingPayment, setDeletingPayment] = useState<string | null>(null)

  const loadBill = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const [b, org] = await Promise.all([
        getBill(id),
        getEmisor().catch(() => ({ name: '' } as OrganizationProfile)),
      ])
      setBill(b)
      setCompany(org)
      if (b.journalEntryId) getJournalEntry(b.journalEntryId).then(setJournal).catch(() => {})
      if (b.reclassificationJournalEntryId) getJournalEntry(b.reclassificationJournalEntryId).then(setReclasEntry).catch(() => {})
      getVendorBillPayments(id!).then(setBillPayments).catch(() => {})
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar la factura')) }
    finally { setLoading(false) }
  }, [id])

  useEffect(() => { loadBill() }, [loadBill])

  const handleApprove = async () => {
    if (!bill) return
    setApproving(true)
    try {
      await approveBill(bill.id)
      message.success('Factura aprobada — póliza contable generada')
      loadBill()
    } catch (e: any) { message.error(getApiError(e, 'No se pudo aprobar')) }
    finally { setApproving(false) }
  }

  const handlePay = async () => {
    try { await payForm.validateFields() } catch { return }
    setPaying(true)
    try {
      const vals = payForm.getFieldsValue()
      await recordBillPayment(bill!.id, {
        amount:        vals.amount,
        paymentDate:   vals.paymentDate?.format('YYYY-MM-DD') ?? dayjs().format('YYYY-MM-DD'),
        mode:          vals.mode || 'bank_transfer',
        reference:     vals.reference,
        bankAccountId: vals.bankAccountId,
      })
      message.success('Pago registrado')
      setShowPay(false); payForm.resetFields(); loadBill()
    } catch (e: any) { message.error(getApiError(e, 'No se pudo registrar pago')) }
    finally { setPaying(false) }
  }

  const handleVoid = async () => {
    try { await voidForm.validateFields() } catch { return }
    setVoiding(true)
    try {
      const { reason } = voidForm.getFieldsValue()
      await voidBill(bill!.id, reason)
      message.success('Factura anulada')
      setShowVoid(false); voidForm.resetFields(); loadBill()
    } catch (e: any) { message.error(getApiError(e, 'No se pudo anular')) }
    finally { setVoiding(false) }
  }

  const handleDelete = async () => {
    try { await deleteBill(bill!.id); message.success('Factura eliminada'); navigate('/compras/facturas') }
    catch (e: any) { message.error(getApiError(e, 'No se pudo eliminar')) }
  }

  const handleRegenerate = async () => {
    setRegenerating(true)
    try {
      const updated = await regenerateBillJournalEntry(bill!.id)
      if (updated.journalEntryId) getJournalEntry(updated.journalEntryId).then(setJournal).catch(() => {})
      if (updated.reclassificationJournalEntryId) getJournalEntry(updated.reclassificationJournalEntryId).then(setReclasEntry).catch(() => {})
      else setReclasEntry(null)
      message.success('Póliza regenerada')
    } catch (e: any) { message.error(getApiError(e, 'No se pudo regenerar')) }
    finally { setRegenerating(false) }
  }

  /**
   * Cambiar la casilla del formulario de IVA, aunque la factura esté pagada.
   *
   * No edita la factura: cambia el impuesto de sus líneas, que es lo que
   * decide en qué renglón del 2237 cae la compra. El servidor exige la misma
   * tasa, así que ningún importe se mueve.
   *
   * Hacía falta porque las compras de exportación necesitaban sus códigos
   * —RG-C09, C10, C11— y las facturas del año ya estaban pagadas: la
   * alternativa era anular el pago y volver a pagarlo, desarmando
   * contabilidad correcta para corregir una etiqueta.
   */
  const [showClasif, setShowClasif] = useState(false)
  const [clasifTaxId, setClasifTaxId] = useState<string | undefined>()
  const [clasificando, setClasificando] = useState(false)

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
    if (!clasifTaxId || !bill) return
    setClasificando(true)
    try {
      const updated = await reclasificarSatBill(bill.id, clasifTaxId)
      setBill(updated)
      if (updated.journalEntryId) getJournalEntry(updated.journalEntryId).then(setJournal).catch(() => {})
      message.success('Clasificación SAT actualizada y póliza regenerada')
      setShowClasif(false)
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo reclasificar'))
    } finally { setClasificando(false) }
  }

  const openAdvModal = async () => {
    if (!bill) return
    setSelectedAdvId(undefined); setAdvAmount(0); setLoadingAdv(true); setShowAdv(true)
    try {
      const [open, partial] = await Promise.all([
        getVendorAdvances({ vendorId: bill.vendorId, status: 'open', limit: 50 }),
        getVendorAdvances({ vendorId: bill.vendorId, status: 'partial', limit: 50 }),
      ])
      setAdvances([...(open.data ?? []), ...(partial.data ?? [])])
    } catch (e) { message.error(mensajeDeError(e, 'No se pudieron cargar los anticipos')) }
    finally { setLoadingAdv(false) }
  }

  const handleApplyAdv = async () => {
    if (!selectedAdvId || !bill) return
    setApplyingAdv(true)
    try {
      await applyVendorAdvanceToBill(selectedAdvId, bill.id, advAmount || undefined, advApplyDate)
      message.success('Anticipo aplicado')
      setShowAdv(false); loadBill()
    } catch (e: any) { message.error(getApiError(e, 'No se pudo aplicar anticipo')) }
    finally { setApplyingAdv(false) }
  }

  const openEditModal = () => {
    editForm.setFieldsValue({
      accountingDate: bill?.accountingDate ? dayjs(bill.accountingDate) : null,
      dueDate:        bill?.dueDate        ? dayjs(bill.dueDate)        : null,
      notes:          bill?.notes ?? '',
    })
    setShowEdit(true)
  }

  const handleEditSave = async () => {
    setEditSaving(true)
    try {
      const vals = editForm.getFieldsValue()
      await updateBill(bill!.id, {
        accountingDate: vals.accountingDate?.format('YYYY-MM-DD') ?? undefined,
        dueDate:        vals.dueDate?.format('YYYY-MM-DD')        ?? undefined,
        notes:          vals.notes ?? undefined,
      } as any)
      message.success('Factura actualizada')
      setShowEdit(false)
      loadBill()
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo guardar'))
    } finally { setEditSaving(false) }
  }

  const enterInlineEdit = () => {
    const existingIsrAmt = Number(bill?.isrRetentionAmount ?? 0)
    setEditIsrEnabled(existingIsrAmt > 0)
    setEditIsrAmount(existingIsrAmt)
    setEditingIsrAmt(false)

    const loadTaxes = taxOptions.length === 0
      ? getTaxes().then((res: any) => { const list = Array.isArray(res) ? res : (res?.data ?? []); setTaxOptions(list); return list as Tax[] })
      : Promise.resolve(taxOptions)

    if (bill?.vendorId) {
      setLoadingVendorIsr(true)
      Promise.all([loadTaxes, getVendor(bill.vendorId)])
        .then(([taxes, vendor]: [Tax[], any]) => {
          if (vendor?.tdsEnabled && vendor.tdsTaxCode) {
            const tax = taxes.find((t: Tax) => t.code === vendor.tdsTaxCode && t.isActive)
            setVendorIsrTax(tax ?? null)
          } else {
            setVendorIsrTax(null)
          }
        })
        .catch(() => {})
        .finally(() => setLoadingVendorIsr(false))
    } else {
      loadTaxes.catch(() => {})
    }

    setEditedItems((bill?.items ?? []).map(it => ({ ...it })))
    setInlineEdit(true)
  }

  const cancelInlineEdit = () => {
    setInlineEdit(false)
    setEditedItems([])
    setEditIsrEnabled(false)
    setEditIsrAmount(0)
    setEditingIsrAmt(false)
    setVendorIsrTax(null)
  }

  const saveInlineEdit = async () => {
    setInlineSaving(true)
    try {
      await updateBill(bill!.id, {
        items: editedItems,
        isrRetentionAmount: editIsrEnabled ? editIsrAmount : 0,
        isrRetentionAccountId: editIsrEnabled && vendorIsrTax
          ? (vendorIsrTax.retentionAccountId ?? vendorIsrTax.purchaseAccountId ?? undefined)
          : undefined,
      } as any)
      await regenerateBillJournalEntry(bill!.id)
      message.success('Factura actualizada y póliza recalculada')
      setInlineEdit(false)
      setEditedItems([])
      setEditIsrEnabled(false)
      setEditIsrAmount(0)
      setVendorIsrTax(null)
      await loadBill()
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo guardar'))
    } finally { setInlineSaving(false) }
  }

  const updateItemTax = (idx: number, taxId: string) => {
    const tax = taxOptions.find(t => t.id === taxId)
    setEditedItems(prev => prev.map((it, i) => i !== idx ? it : {
      ...it,
      taxId,
      taxPercent: tax?.rate ?? it.taxPercent,
    }))
  }

  const openPayModal = () => {
    getBankAccounts({ status: 'active' }).then(r => setBankAccounts(Array.isArray(r) ? r : (r as any)?.data ?? [])).catch(() => {})
    payForm.resetFields()
    payForm.setFieldsValue({ paymentDate: dayjs(), mode: 'bank_transfer', amount: Number(bill?.balance ?? 0) })
    setShowPay(true)
  }

  const handleDeletePayment = async (paymentId: string) => {
    setDeletingPayment(paymentId)
    try {
      await deleteVendorPayment(paymentId)
      message.success('Pago eliminado')
      loadBill()
    } catch (e: any) { message.error(getApiError(e, 'No se pudo eliminar el pago')) }
    finally { setDeletingPayment(null) }
  }

  if (loading) return <div style={{ textAlign: 'center', padding: 80 }}><Spin size="large" /></div>
  if (!bill)   return <div style={{ padding: 40 }}><Text>Factura no encontrada</Text></div>

  /**
   * Esta factura está en una moneda y todo lo suyo está en ella. Antes los
   * montos salían como «GTQ 280.00» incluso siendo locales, y el equivalente
   * en quetzales de una factura en dólares no aparecía en ninguna parte: para
   * saber qué se le debe de verdad al proveedor había que multiplicar a mano.
   */
  const enMoneda = !esLocal(bill.currency)
  const m        = (n: unknown) => fmtMoneda(n, bill.currency)
  const equivale = (n: unknown) => fmtQ(enQuetzales(n, bill))

  const statusCfg  = BILL_STATUS_CONFIG[bill.status] ?? { label: bill.status, color: 'default' }
  const typeCfg    = BILL_TYPE_CONFIG[bill.invoiceType] ?? { label: bill.invoiceType }
  const canEditOpen   = !['voided', 'paid'].includes(bill.status)
  const canEdit       = canEditOpen   // inline edit disponible para cualquier factura no pagada/anulada
  const canApprove    = ['draft', 'pending_approval'].includes(bill.status)
  const canPay     = ['open', 'partial', 'overdue'].includes(bill.status) && Number(bill.balance) > 0
  const canVoid    = ['open', 'partial', 'overdue'].includes(bill.status)
  const hasFel     = !!bill.felSerie || !!bill.felNumber || !!bill.felUuid
  const isReimb    = bill.isExpenseReimbursement

  const ribbonColors: Record<string, string> = {
    voided: colors.danger, draft: colors.muted, paid: colors.success,
    open: colors.accent, partial: colors.action, overdue: colors.danger, pending_approval: colors.muted,
  }
  const ribbonColor = ribbonColors[bill.status] ?? colors.muted

  const activeItems  = inlineEdit ? editedItems : (bill.items ?? [])
  const hasDiscounts = activeItems.some(it => {
    if (Number(it.discountPercent ?? 0) > 0 || Number(it.discountAmount ?? 0) > 0) return true
    // Fallback: inferir descuento cuando lineTotal < qty × unitPrice (discountPercent guardado como 0)
    const gross = Number(it.quantity ?? 1) * Number(it.unitPrice ?? 0)
    return gross > 0.001 && Number(it.lineTotal ?? gross) < gross - 0.001
  })

  const itemColumns = [
    { title: '#', width: 36, render: (_: any, __: any, i: number) => <Text type="secondary" style={{ fontSize: 12 }}>{i + 1}</Text> },
    {
      title: 'Descripción', dataIndex: 'description',
      render: (v: string, row: any) => (
        <div>
          <div style={{ fontWeight: 500, fontSize: 13 }}>{v}</div>
          {row.unit && <Text type="secondary" style={{ fontSize: 11 }}>{row.unit}</Text>}
        </div>
      ),
    },
    { title: 'Cant.', dataIndex: 'quantity', width: 70, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12 }}>{v}</Text> },
    { title: 'P. Unitario', dataIndex: 'unitPrice', width: 130, align: 'right' as const, render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{m(v)}</Text> },
    ...(hasDiscounts ? [{
      title: 'Descuento', width: 110, align: 'right' as const,
      render: (_v: any, row: any) => {
        const gross   = Number(row.quantity ?? 1) * Number(row.unitPrice ?? 0)
        const discAmt = Number(row.discountAmount ?? 0)
          || gross * Number(row.discountPercent ?? 0) / 100
          || Math.max(0, gross - Number(row.lineTotal ?? gross))
        return discAmt > 0.001
          ? <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: colors.danger }}>−{m(discAmt)}</Text>
          : <Text type="secondary" style={{ fontSize: 12 }}>—</Text>
      },
    }] : []),
    {
      title: 'IVA', dataIndex: 'taxId', width: inlineEdit ? 200 : 80, align: 'center' as const,
      render: (taxId: string, _row: any, idx: number) => {
        if (inlineEdit) {
          return (
            <Select
              size="small"
              value={editedItems[idx]?.taxId ?? taxId}
              style={{ width: '100%' }}
              placeholder="Selecciona código"
              onChange={val => updateItemTax(idx, val)}
              options={taxOptions
                .filter(t => ['purchases', 'both'].includes(t.applicability))
                .map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))}
            />
          )
        }
        const pct = _row.taxPercent ?? 0
        const tax = taxOptions.find(t => t.id === taxId)
        return <Etiqueta color={tax ? 'blue' : 'default'}>{tax ? `${tax.code} (${pct}%)` : `${pct}%`}</Etiqueta>
      },
    },
    {
      title: 'Total línea', width: 140, align: 'right' as const,
      render: (_v: any, row: any) => {
        const qty      = Number(row.quantity ?? 1)
        const price    = Number(row.unitPrice ?? 0)
        const discount = Number(row.discountPercent ?? 0)
        const total    = qty * price * (1 - discount / 100)
        return <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action, fontSize: 13 }}>{m(total)}</Text>
      },
    },
  ]

  const journalCols = [
    { title: 'CUENTA', dataIndex: 'cuenta', render: (v: string) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{v}</Text> },
    { title: 'UBICACIÓN', width: 140, render: () => <Text type="secondary" style={{ fontSize: 12 }}>{company.name ?? '—'}</Text> },
    {
      title: 'C. COSTO', dataIndex: 'ccNombre', width: 110,
      render: (v: string) => v ? <Text style={{ fontSize: 11 }}>{v}</Text> : <Text type="secondary" style={{ fontSize: 11 }}>—</Text>,
    },
    {
      title: 'C. BENEFICIO', dataIndex: 'cbNombre', width: 110,
      render: (v: string) => v ? <Text style={{ fontSize: 11 }}>{v}</Text> : <Text type="secondary" style={{ fontSize: 11 }}>—</Text>,
    },
    {
      title: 'DÉBITO', dataIndex: 'debit', width: 130, align: 'right' as const,
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{v > 0 ? Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 }) : '0.00'}</Text>,
    },
    {
      title: 'CRÉDITO', dataIndex: 'credit', width: 130, align: 'right' as const,
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: v > 0 ? colors.success : undefined }}>{v > 0 ? Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 }) : '0.00'}</Text>,
    },
  ]

  const makeJournalRows = (je: JournalEntry) =>
    (je.lines ?? []).map(l => ({
      key:      l.id,
      cuenta:   `${l.accountCode} — ${l.accountName}`,
      debit:    Number(l.debit),
      credit:   Number(l.credit),
      ccNombre: l.centroCostoId    ? (centrosCosto.find(c => c.id === l.centroCostoId)?.nombre    ?? l.centroCostoId)    : null,
      cbNombre: l.centroBeneficioId ? (centrosBeneficio.find(c => c.id === l.centroBeneficioId)?.nombre ?? l.centroBeneficioId) : null,
    }))

  const applyEmailTemplate = (tplId: string | undefined, tpls: EmailTemplate[]) => {
    const tpl = tpls.find(t => t.id === tplId)
    if (!tpl) return
    const vars: Record<string, string> = {
      nombreCliente: bill.vendorName ?? '',
      numeroFactura: bill.invoiceNumber ?? '',
      total:         `${bill.currency ?? 'GTQ'} ${Number(bill.total ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`,
      saldo:         `${bill.currency ?? 'GTQ'} ${Number(bill.balance ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`,
      fecha:         bill.invoiceDate ? new Date(bill.invoiceDate + 'T12:00:00').toLocaleDateString('es-GT') : '',
      nombreEmpresa: company.name ?? '',
      moneda:        bill.currency ?? 'GTQ',
    }
    emailForm.setFieldsValue({ subject: replaceVars(tpl.subject, vars), message: replaceVars(tpl.message, vars) })
  }

  const openEmailModal = () => {
    const tpls = getEmailTemplates().filter(t => t.documentType === 'factura_proveedor')
    const defTpl = tpls.find(t => t.isDefault) ?? tpls[0]
    setEmailTemplates(tpls)
    setSelectedEmailTplId(defTpl?.id)
    emailForm.resetFields()
    if (defTpl) applyEmailTemplate(defTpl.id, tpls)
    setShowEmailModal(true)
  }

  const handleSendEmail = async () => {
    const v = await emailForm.validateFields()
    setSendingEmail(true)
    try {
      await sendBill(bill.id, { to: v.to, subject: v.subject, message: v.message })
      message.success(`Correo enviado a ${v.to}`)
      setShowEmailModal(false)
    } catch (e: any) { message.error(mensajeDeError(e, 'No se pudo enviar')) }
    finally { setSendingEmail(false) }
  }

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingFile(true)
    try {
      await attachBillFile(bill.id, file, bill)
      message.success(`Archivo "${file.name}" adjuntado`)
      loadBill()
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar el archivo')) }
    finally { setUploadingFile(false); if (fileInputRef.current) fileInputRef.current.value = '' }
  }

  const displayIsrAmt  = inlineEdit ? (editIsrEnabled ? editIsrAmount : 0) : Number(bill.isrRetentionAmount ?? 0)
  const totalRetention = displayIsrAmt + Number(bill.ivaRetentionAmount ?? 0)
  const netPayable     = Number(bill.total) + Number(bill.idpAmount ?? 0) - totalRetention

  return (
    <div data-ficha style={{ maxWidth: 980, margin: '0 auto' }}>

      {/* ── Barra de acciones ─────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center',
        marginBottom: 16, padding: '10px 0', borderBottom: '1px solid rgba(10,10,10,0.08)',
      }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/compras/facturas')}>
          Facturas proveedor
        </Button>
        <Divider type="vertical" />
        <Etiqueta color={statusCfg.color} style={{ margin: 0, fontSize: 12 }}>{statusCfg.label}</Etiqueta>
        <Divider type="vertical" />
        {canEditOpen && !inlineEdit && can('compras:facturas:update') && (
          <Button type="primary" icon={<EditOutlined />}
            style={{ background: colors.action, borderColor: colors.action }}
            onClick={() => navigate(`/compras/facturas/${bill.id}/editar`, { state: { fromVendorId } })}>
            Editar
          </Button>
        )}
        {inlineEdit && (
          <>
            <Button type="primary" icon={<SaveOutlined />} loading={inlineSaving} onClick={saveInlineEdit}
             >
              Guardar cambios
            </Button>
            <Button icon={<CloseOutlined />} onClick={cancelInlineEdit} disabled={inlineSaving}>
              Cancelar
            </Button>
          </>
        )}
        {canApprove && can('compras:facturas:update') && (
          <Button type="primary" icon={<CheckOutlined />} loading={approving} onClick={handleApprove}
           >
            Aprobar
          </Button>
        )}
        {canPay && can('compras:pagos:create') && (
          <Button type="primary" icon={<DollarOutlined />} onClick={openPayModal}
           >
            Registrar pago
          </Button>
        )}
        {canPay && can('compras:facturas:update') && (
          <Button icon={<ThunderboltOutlined />} onClick={openAdvModal}
            style={{ color: colors.muted, borderColor: colors.muted }}>
            Aplicar anticipo
          </Button>
        )}
        {!['draft', 'pending_approval', 'voided'].includes(bill.status) && can('compras:facturas:update') && (
          <Button icon={<SyncOutlined />} loading={regenerating} onClick={handleRegenerate}
            style={{ color: colors.muted, borderColor: colors.muted }}>
            Regenerar póliza
          </Button>
        )}
        {/* Se puede aunque esté pagada: no cambia importes, solo la casilla. */}
        {bill.status !== 'voided' && can('compras:facturas:update') && (
          <Button icon={<TagOutlined />} onClick={abrirClasificacion}
            style={{ color: colors.action, borderColor: colors.action }}>
            Clasificación SAT
          </Button>
        )}
        {canVoid && can('compras:facturas:update') && (
          <Button danger icon={<StopOutlined />} onClick={() => setShowVoid(true)}>Anular</Button>
        )}
        {canEdit && can('compras:facturas:delete') && (
          <Popconfirm title="¿Eliminar esta factura?" onConfirm={handleDelete}
            okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}>
            <Button danger icon={<DeleteOutlined />}>Eliminar</Button>
          </Popconfirm>
        )}
        <Divider type="vertical" />
        <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleUploadFile} />
        {can('compras:facturas:update') && (
          <Button icon={<UploadOutlined />} loading={uploadingFile} onClick={() => fileInputRef.current?.click()}>
            Cargar archivo
          </Button>
        )}
        <Button icon={<MailOutlined />} onClick={openEmailModal}>
          Enviar por correo
        </Button>
      </div>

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
            <Title level={3} style={{ margin: '0 0 4px', color: colors.ink }}>Factura Proveedor</Title>
            <Etiqueta style={{ marginBottom: 12 }}>{typeCfg.label}</Etiqueta>
            <div>
              <Text type="secondary" style={{ fontSize: 11, display: 'block', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>
                {canPay ? 'Saldo pendiente' : 'Total factura'}
              </Text>
              <Text style={{ fontSize: 22, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: canPay ? colors.accent : colors.action }}>
                {m(canPay ? Number(bill.balance) : Number(bill.total))}
              </Text>
              {enMoneda && (
                <Text type="secondary" style={{ fontSize: 12, display: 'block', fontVariantNumeric: 'tabular-nums' }}>
                  {equivale(canPay ? bill.balance : bill.total)} · T/C {Number(bill.exchangeRate ?? 1).toFixed(6)}
                </Text>
              )}
            </div>
          </div>
        </div>

        <Divider style={{ margin: '0 40px' }} />

        {/* Proveedor + Metadatos */}
        <div style={{ padding: '20px 40px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div>
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
              Factura de
            </Text>
            <Link to={`/compras/proveedores/${bill.vendorId}`} style={{ fontSize: 15, fontWeight: 600, color: colors.action, display: 'block' }}>{bill.vendorName}</Link>
            {bill.vendorTaxId && <Text type="secondary" style={{ fontSize: 12 }}>NIT: {bill.vendorTaxId}</Text>}
            {isReimb && bill.employeeName && (
              <div style={{ marginTop: 8, padding: '6px 10px', background: colors.neutralSoft, borderRadius: 6 }}>
                <Text style={{ fontSize: 12, color: colors.muted }}>Reembolso → {bill.employeeName}</Text>
              </div>
            )}
            {bill.notes && (
              <div style={{ marginTop: 10 }}>
                <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>Notas</Text>
                <Text style={{ fontSize: 12 }}>{bill.notes}</Text>
              </div>
            )}
          </div>
          <div>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6, width: '50%' }}>Número interno</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                    <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{bill.invoiceNumber}</Text>
                  </td>
                </tr>
                {bill.vendorInvoiceNumber && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Número proveedor</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{bill.vendorInvoiceNumber}</Text>
                    </td>
                  </tr>
                )}
                <tr>
                  <td style={{ color: colors.muted, paddingBottom: 6 }}>Fecha factura</td>
                  <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                    <Text strong>{dayjs(bill.invoiceDate).format('DD MMM YYYY')}</Text>
                  </td>
                </tr>
                {bill.dueDate && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Vencimiento</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text strong style={{ color: canPay && dayjs(bill.dueDate).isBefore(dayjs()) ? colors.danger : undefined }}>
                        {dayjs(bill.dueDate).format('DD MMM YYYY')}
                      </Text>
                    </td>
                  </tr>
                )}
                {bill.felSerie && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Serie FEL</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{bill.felSerie}</Text></td>
                  </tr>
                )}
                {bill.felNumber && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Número SAT</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}><Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{bill.felNumber}</Text></td>
                  </tr>
                )}
                {bill.felAuthNumber && (
                  <tr>
                    <td style={{ color: colors.muted, paddingBottom: 6 }}>Autorización SAT</td>
                    <td style={{ textAlign: 'right', paddingBottom: 6 }}>
                      <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{bill.felAuthNumber}</Text>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ítems */}
        <div style={{ padding: '0 40px 24px' }}>
          <ResponsiveTable columns={itemColumns} dataSource={activeItems} rowKey={(_, i) => String(i)}
            pagination={false} size="small" scroll={{ x: 620 }}
            style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }} />

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <div style={{ minWidth: 300 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                <Text type="secondary">Subtotal</Text>
                <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{m(Number(bill.subtotal))}</Text>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                <Text type="secondary">IVA</Text>
                <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{m(Number(bill.taxAmount))}</Text>
              </div>
              {Number(bill.timbrePrensaAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.ink }}>Timbre de Prensa (0.5%)</Text>
                  <Text style={{ color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>+{m(Number(bill.timbrePrensaAmount))}</Text>
                </div>
              )}
              {Number(bill.turismoAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.ink }}>Turismo INGUAT (10%)</Text>
                  <Text style={{ color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>+{m(Number(bill.turismoAmount))}</Text>
                </div>
              )}
              {Number(bill.bebidasAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.ink }}>Bebidas Alcohólicas (Dto. 21-2004)</Text>
                  <Text style={{ color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>+{m(Number(bill.bebidasAmount))}</Text>
                </div>
              )}
              {Number(bill.idpAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.accent }}>IDP Combustible</Text>
                  <Text style={{ color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>+{m(Number(bill.idpAmount))}</Text>
                </div>
              )}
              {/* ISR editable: solo aparece si el dato maestro del proveedor tiene tdsEnabled=true */}
              {inlineEdit && (vendorIsrTax !== null || loadingVendorIsr) ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13,
                  background: colors.neutralSoft, borderRadius: 6, padding: '8px 10px', margin: '4px 0', border: `1px dashed ${colors.borderStrong}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {loadingVendorIsr ? (
                      <Text style={{ fontSize: 11, color: colors.muted2 }}>Verificando configuración ISR...</Text>
                    ) : (
                      <>
                        <Checkbox
                          checked={editIsrEnabled}
                          onChange={e => { setEditIsrEnabled(e.target.checked); if (!e.target.checked) setEditingIsrAmt(false) }}
                        >
                          <Text style={{ fontSize: 12, color: colors.muted }}>Retención ISR</Text>
                        </Checkbox>
                        {vendorIsrTax && (
                          <Etiqueta color={colors.muted} style={{ fontSize: 10, margin: 0 }}>{vendorIsrTax.code}</Etiqueta>
                        )}
                      </>
                    )}
                  </div>
                  {editIsrEnabled && !loadingVendorIsr && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Text style={{ color: colors.muted }}>−</Text>
                      {editingIsrAmt ? (
                        <>
                          <InputNumber
                            size="small" min={0} step={0.01} prefix="Q" precision={2}
                            value={editIsrAmount}
                            onChange={v => setEditIsrAmount(v ?? 0)}
                            style={{ width: 120 }}
                            formatter={v => { const p = `${v ?? ''}`.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.') }}
                            parser={v => parseFloat((v ?? '').replace(/,/g, '')) || 0}
                          />
                          <Button size="small" type="text" icon={<CheckOutlined />} onClick={() => setEditingIsrAmt(false)} style={{ color: colors.success }} />
                        </>
                      ) : (
                        <>
                          <Text style={{ fontSize: 13, fontWeight: 600, color: colors.muted, fontVariantNumeric: 'tabular-nums', minWidth: 80, textAlign: 'right' }}>
                            {m(editIsrAmount)}
                          </Text>
                          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditingIsrAmt(true)} style={{ color: colors.muted2 }} />
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                displayIsrAmt > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                    <Text style={{ color: colors.muted }}>Retención ISR</Text>
                    <Text style={{ color: colors.muted, fontVariantNumeric: 'tabular-nums' }}>−{m(displayIsrAmt)}</Text>
                  </div>
                )
              )}
              {Number(bill.ivaRetentionAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text style={{ color: colors.danger }}>Retención IVA</Text>
                  <Text style={{ color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>−{m(Number(bill.ivaRetentionAmount))}</Text>
                </div>
              )}
              <Divider style={{ margin: '8px 0' }} />
              {totalRetention > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text strong>Neto a pagar proveedor</Text>
                  <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{m(netPayable)}</Text>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <Text strong style={{ fontSize: 14 }}>Total factura</Text>
                <Text strong style={{ fontSize: 14, color: colors.action, fontVariantNumeric: 'tabular-nums' }}>{m(Number(bill.total))}</Text>
              </div>
              {Number(bill.paidAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 13 }}>
                  <Text type="secondary">Pagado</Text>
                  <Text style={{ color: colors.success, fontVariantNumeric: 'tabular-nums' }}>−{m(Number(bill.paidAmount))}</Text>
                </div>
              )}
              {Number(bill.balance) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                  <Text strong style={{ fontSize: 14, color: colors.accent }}>Saldo pendiente</Text>
                  <Text strong style={{ fontSize: 14, color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>{m(Number(bill.balance))}</Text>
                </div>
              )}
              {enMoneda && (
                <>
                  <Divider style={{ margin: '8px 0' }} dashed />
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Tipo de cambio</Text>
                    <Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {Number(bill.exchangeRate ?? 1).toFixed(6)}
                    </Text>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                    <Text type="secondary">Total en quetzales</Text>
                    <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{equivale(bill.total)}</Text>
                  </div>
                  {Number(bill.balance) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 12 }}>
                      <Text type="secondary">Saldo en quetzales</Text>
                      <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{equivale(bill.balance)}</Text>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── Más información ─────────────────────────────────────────────── */}
        <Divider style={{ margin: 0 }} />
        <div style={{ padding: '20px 40px', background: colors.neutralSoft }}>
          <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 14 }}>
            Más información
          </Text>
          <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: '10px 0', fontSize: 13 }}>
            <Text type="secondary">N° interno</Text>
            <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.action }}>{bill.invoiceNumber}</Text>
            <Text type="secondary">Tipo</Text>
            <Select
              size="small"
              variant="borderless"
              value={bill.invoiceType}
              loading={reclasificando}
              style={{ width: 180, marginLeft: -8 }}
              options={Object.entries(BILL_TYPE_CONFIG).map(([v, c]) => ({ value: v, label: c.label }))}
              onChange={async (val) => {
                if (!bill || val === bill.invoiceType) return
                setReclasificando(true)
                try {
                  await updateBill(bill.id, { invoiceType: val as any })
                  setBill({ ...bill, invoiceType: val as any })
                  message.success('Tipo actualizado')
                } catch (e) {
                  message.error(mensajeDeError(e, 'No se pudo actualizar'))
                } finally {
                  setReclasificando(false)
                }
              }}
            />
            <Text type="secondary">Moneda</Text><Text>{bill.currency}{bill.currency !== 'GTQ' && ` (TC: ${Number(bill.exchangeRate).toFixed(6)})`}</Text>
            {bill.accountingDate && <><Text type="secondary">Fecha contabilización</Text><Text>{dayjs(bill.accountingDate).format('DD/MM/YYYY')}</Text></>}
            {bill.paymentTerms && <><Text type="secondary">Términos de pago</Text><Text>{bill.paymentTerms === 'immediate' ? 'Contado' : bill.paymentTerms}</Text></>}
            {bill.purchaseOrderId && <><Text type="secondary">Orden de compra</Text><Link to={`/compras/ordenes/${bill.purchaseOrderId}`} style={{ color: colors.action }}>Ver OC</Link></>}
            {company.name && <><Text type="secondary">Empresa</Text><Text>{company.name}</Text></>}
          </div>

          {hasFel && (
            <>
              <Divider style={{ margin: '16px 0 14px' }} />
              <Text style={{ fontSize: 11, fontWeight: 700, color: colors.action, textTransform: 'uppercase', letterSpacing: 0.8, display: 'block', marginBottom: 12 }}>
                Campos FEL / SAT
              </Text>
              <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: '10px 0', fontSize: 13 }}>
                {bill.felSerie && <><Text type="secondary">Serie</Text><Text style={{ fontVariantNumeric: 'tabular-nums' }}>{bill.felSerie}</Text></>}
                {bill.felNumber && <><Text type="secondary">Número</Text><Text style={{ fontVariantNumeric: 'tabular-nums' }}>{bill.felNumber}</Text></>}
                {bill.felAuthNumber && <><Text type="secondary">Autorización</Text><Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, wordBreak: 'break-all' }}>{bill.felAuthNumber}</Text></>}
                {bill.felUuid && <><Text type="secondary">UUID</Text><Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, wordBreak: 'break-all' }}>{bill.felUuid}</Text></>}
                {bill.felCertDate && <><Text type="secondary">Fecha certificación</Text><Text>{dayjs(bill.felCertDate).format('DD/MM/YYYY HH:mm:ss')}</Text></>}
                {(bill as any).felUrl && (
                  <>
                    <Text type="secondary">URL</Text>
                    <a href={(bill as any).felUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                      <GlobalOutlined style={{ marginRight: 4 }} />{(bill as any).felUrl}
                    </a>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Diario ─────────────────────────────────────────────────────── */}
        {(journal || reclasEntry) && (
          <>
            <Divider style={{ margin: 0 }} />
            <div style={{ padding: '20px 40px 28px' }}>
              <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 14 }}>
                Diario
              </Text>

              {journal && (
                <>
                  {/* Alerta de descuadre: debit ≠ credit por más de 1 centavo */}
                  {Math.abs(Number(journal.totalDebit) - Number(journal.totalCredit)) > 0.005 && (
                    <Alert
                      type="error"
                      showIcon
                      style={{ marginBottom: 10 }}
                      message={`Póliza descuadrada: débito Q ${Number(journal.totalDebit).toFixed(2)} ≠ crédito Q ${Number(journal.totalCredit).toFixed(2)}`}
                      description="Haz clic en 'Regenerar póliza' para recalcular y corregir la diferencia automáticamente."
                    />
                  )}
                  <Space size={8} style={{ marginBottom: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: 600, color: colors.inkSoft }}>
                      Póliza de compra — {journal.entryNumber}
                    </Text>
                    <Etiqueta color={journal.status === 'posted' ? colors.success : 'default'} style={{ margin: 0 }}>
                      {journal.status === 'posted' ? 'Publicada' : journal.status}
                    </Etiqueta>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {dayjs(journal.accountingDate ?? journal.entryDate).format('DD/MM/YYYY')}
                      {journal.accountingDate && journal.accountingDate.slice(0,10) !== journal.entryDate.slice(0,10) && (
                        <span style={{ color: colors.muted2 }}> (doc: {dayjs(journal.entryDate).format('DD/MM/YYYY')})</span>
                      )}
                    </Text>
                  </Space>
                  <ResponsiveTable dataSource={makeJournalRows(journal)} columns={journalCols} rowKey="key"
                    size="small" pagination={false}
                    style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden', marginBottom: reclasEntry ? 16 : 0 }}
                    summary={() => (
                      <Table.Summary fixed>
                        <Table.Summary.Row style={{ background: colors.neutralSoft }}>
                          <Table.Summary.Cell index={0} colSpan={4}><Text strong style={{ fontSize: 12 }}>Total</Text></Table.Summary.Cell>
                          <Table.Summary.Cell index={4} align="right">
                            <Text strong style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{Number(journal.totalDebit).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                          </Table.Summary.Cell>
                          <Table.Summary.Cell index={5} align="right">
                            <Text strong style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: colors.success }}>{Number(journal.totalCredit).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                          </Table.Summary.Cell>
                        </Table.Summary.Row>
                      </Table.Summary>
                    )}
                  />
                </>
              )}

              {reclasEntry && (
                <>
                  <Space size={8} style={{ marginBottom: 8, marginTop: journal ? 0 : 0 }}>
                    <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted }}>
                      Reclasificación — {reclasEntry.entryNumber}
                    </Text>
                    <Etiqueta color={colors.muted} style={{ margin: 0 }}>CxP Proveedor → CxP Empleado</Etiqueta>
                    <Text type="secondary" style={{ fontSize: 11 }}>{dayjs(reclasEntry.entryDate).format('DD/MM/YYYY')}</Text>
                  </Space>
                  <ResponsiveTable dataSource={makeJournalRows(reclasEntry)} columns={journalCols} rowKey="key"
                    size="small" pagination={false}
                    style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }} />
                </>
              )}
            </div>
          </>
        )}
        {/* ── Historial de pagos ──────────────────────────────────────────── */}
        {billPayments.length > 0 && (
          <>
            <Divider style={{ margin: 0 }} />
            <div style={{ padding: '20px 40px 28px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Historial de pagos
                </Text>
                {canPay && can('compras:pagos:create') && (
                  <Button size="small" type="primary" icon={<DollarOutlined />}
                   
                    onClick={openPayModal}>
                    + Pago
                  </Button>
                )}
              </div>
              <ResponsiveTable
                dataSource={billPayments}
                rowKey="id"
                size="small"
                pagination={false}
                style={{ border: '1px solid rgba(10,10,10,0.08)', borderRadius: 8, overflow: 'hidden' }}
                columns={[
                  { title: '# Pago', dataIndex: 'paymentNumber', width: 150,
                    render: (v: string) => <Text style={{ fontVariantNumeric: 'tabular-nums', color: colors.action, fontWeight: 600 }}>{v}</Text> },
                  { title: 'Fecha', dataIndex: 'paymentDate', width: 110,
                    render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
                  { title: 'Forma', dataIndex: 'mode', width: 160,
                    render: (v: string) => PAYMENT_MODE_LABELS[v] ?? v },
                  { title: 'Referencia', dataIndex: 'reference',
                    render: (v: string, r: any) => v || r.checkNumber || <Text type="secondary">—</Text> },
                  { title: 'Monto', dataIndex: 'amount', width: 140, align: 'right' as const,
                    render: (v: number, r: any) => {
                      const applied = r.appliedInvoices?.find((a: any) => a.purchaseInvoiceId === bill.id)
                      const amt = applied ? Number(applied.amount) : Number(v)
                      return <Text strong style={{ color: colors.success, fontVariantNumeric: 'tabular-nums' }}>{fmtMoneda(amt, r.currency)}</Text>
                    },
                  },
                  { title: 'Póliza', dataIndex: 'journalEntryId', width: 70, align: 'center' as const,
                    render: (jeId: string | undefined) => jeId
                      ? <Tooltip title="Póliza contable generada"><CheckCircleOutlined style={{ color: colors.success }} /></Tooltip>
                      : <Text type="secondary" style={{ fontSize: 11 }}>—</Text>,
                  },
                  { title: '', width: 50, align: 'center' as const,
                    render: (_: any, row: any) => can('compras:pagos:delete') ? (
                      <Popconfirm
                        title={`¿Eliminar el pago ${row.paymentNumber}?`}
                        description="Se revertirá el saldo de la factura y se eliminará la póliza asociada."
                        okText="Sí, eliminar" cancelText="Cancelar" okButtonProps={{ danger: true }}
                        onConfirm={() => handleDeletePayment(row.id)}>
                        <Tooltip title="Eliminar pago">
                          <Button size="small" danger icon={<DeleteOutlined />}
                            loading={deletingPayment === row.id} style={{ padding: '0 6px' }} />
                        </Tooltip>
                      </Popconfirm>
                    ) : null,
                  },
                ]}
              />
            </div>
          </>
        )}
      </div>

      {/* ── Modales ─────────────────────────────────────────────────────────── */}
      <Modal title="Registrar pago" open={showPay}
        onCancel={() => { setShowPay(false); payForm.resetFields() }}
        onOk={handlePay} confirmLoading={paying} okText="Registrar pago"
        okButtonProps={{ style: { background: colors.action } }}>
        <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
          Saldo pendiente: <Text strong style={{ color: colors.accent }}>{m(Number(bill.balance))}</Text>
        </Text>
        <Form form={payForm} layout="vertical">
          <Form.Item name="amount" label="Monto pagado"
            rules={[{ required: true, message: 'Ingresa el monto' }, { type: 'number', max: Number(bill.balance), message: `Máximo ${m(Number(bill.balance))}` }]}>
            <InputNumber style={{ width: '100%' }} min={0.01} precision={2} prefix={bill.currency === 'GTQ' ? 'Q' : bill.currency} />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Form.Item name="paymentDate" label="Fecha" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
            <Form.Item name="mode" label="Forma de pago">
              <Select options={Object.entries(PAYMENT_MODE_LABELS).map(([v, l]) => ({ value: v, label: l }))} />
            </Form.Item>
          </div>
          {/* La póliza del pago acredita la cuenta contable de esta cuenta bancaria
              o de caja: sin ella no hay cuenta que acreditar. */}
          <Form.Item name="bankAccountId" label="Cuenta bancaria"
            rules={[{ required: true, message: 'Selecciona la cuenta bancaria o de caja con la que se paga' }]}>
            <Select placeholder="Seleccionar..."
              options={bankAccounts.map((b: any) => ({ value: b.id, label: `${b.name} — ${b.currency}` }))} />
          </Form.Item>
          <Form.Item name="reference" label="Referencia / N° cheque">
            <Input placeholder="Ej: TRF-20250101" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title="Anular factura" open={showVoid}
        onCancel={() => { setShowVoid(false); voidForm.resetFields() }}
        onOk={handleVoid} confirmLoading={voiding} okText="Confirmar anulación"
        okButtonProps={{ danger: true }}>
        <Alert type="warning" showIcon style={{ marginBottom: 16 }}
          message="Se revertirán las pólizas contables y la factura quedará anulada." />
        <Form form={voidForm} layout="vertical">
          <Form.Item name="reason" label="Motivo" rules={[{ required: true, message: 'El motivo es requerido' }]}>
            <Input.TextArea rows={3} placeholder="Ej: Error en importes, factura duplicada..." />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Editar factura"
        open={showEdit}
        onCancel={() => setShowEdit(false)}
        onOk={handleEditSave}
        confirmLoading={editSaving}
        okText="Guardar"
        okButtonProps={{ style: { background: colors.action } }}
        width={440}
      >
        <Alert
          type="info" showIcon style={{ marginBottom: 16 }}
          message="Solo se pueden editar campos informativos. Los montos y la póliza contable no cambian."
        />
        <Form form={editForm} layout="vertical" size="small">
          <Form.Item name="accountingDate" label="Fecha de contabilización">
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY"
              placeholder="Fecha del período contable" />
          </Form.Item>
          <Form.Item name="dueDate" label="Fecha de vencimiento">
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="notes" label="Notas">
            <Input.TextArea rows={3} placeholder="Observaciones..." />
          </Form.Item>
        </Form>
      </Modal>

      {/*
        Cambiar la casilla del formulario de IVA sin tocar la factura.

        Solo se ofrecen impuestos de LA MISMA TASA que la factura: con otra
        tasa los importes cambiarían, y eso ya no es clasificar.
      */}
      <Modal
        title="Clasificación SAT de la factura"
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
          message="Esto no edita la factura"
          description={
            <span style={{ fontSize: 12 }}>
              Cambia en qué renglón del formulario 2237 cae esta compra. No toca
              importes, ni el saldo, ni los pagos — por eso se puede aunque la
              factura esté pagada. La póliza se regenera, porque el impuesto
              nuevo puede llevar otra cuenta de crédito fiscal.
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
              && (t.applicability === 'purchases' || t.applicability === 'both'))
            .map(t => ({
              value: t.id,
              label: `${t.code ? `${t.code} · ` : ''}${t.name} — ${Number(t.rate)}%`,
            }))}
        />
        <div style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>
          Tiene que ser de la misma tasa que la factura. Si no coincide, el
          servidor lo rechaza y lo dice.
        </div>
      </Modal>

      <Modal title="Aplicar anticipo" open={showAdv}
        onCancel={() => setShowAdv(false)}
        onOk={handleApplyAdv}
        okText="Aplicar"
        okButtonProps={{ loading: applyingAdv, style: { background: colors.muted }, disabled: !selectedAdvId || advAmount <= 0 }}>
        {loadingAdv ? <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
          : advances.length === 0
            ? <Alert type="info" showIcon message="Sin anticipos disponibles para este proveedor." />
            : (
              <Form layout="vertical" style={{ marginTop: 8 }}>
                <Form.Item label="Fecha contable de aplicación" required>
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY"
                    value={dayjs(advApplyDate)}
                    onChange={d => setAdvApplyDate(d ? d.format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'))}
                  />
                </Form.Item>
                <Form.Item label="Anticipo">
                  <Select placeholder="Seleccionar anticipo..." value={selectedAdvId}
                    onChange={v => { setSelectedAdvId(v); const a = advances.find(x => x.id === v); if (a) setAdvAmount(Math.min(Number(a.balance), Number(bill?.balance ?? 0))) }}
                    options={advances.map(a => ({ value: a.id, label: `${a.advanceNumber} — Q ${Number(a.balance).toLocaleString('es-GT', { minimumFractionDigits: 2 })} disponible` }))} />
                </Form.Item>
                {selectedAdvId && (
                  <Form.Item label="Monto a aplicar">
                    <InputNumber style={{ width: '100%' }} min={0.01} max={Math.min(Number(advances.find(a => a.id === selectedAdvId)?.balance ?? 0), Number(bill?.balance ?? 0))}
                      precision={2} prefix="Q" value={advAmount} onChange={v => setAdvAmount(Number(v ?? 0))} />
                  </Form.Item>
                )}
              </Form>
            )}
      </Modal>

      {/* ── Modal Enviar por correo ──────────────────────────────────────────── */}
      <Modal
        title={<><SendOutlined /> Enviar por correo — {bill.invoiceNumber}</>}
        open={showEmailModal} onOk={handleSendEmail} onCancel={() => setShowEmailModal(false)}
        okText="Enviar" okButtonProps={{ loading: sendingEmail, style: { background: colors.action } }}
        width={520}
      >
        <Form form={emailForm} layout="vertical" style={{ marginTop: 8 }}>
          {emailTemplates.length > 0 && (
            <Form.Item label="Plantilla de correo" style={{ marginBottom: 12 }}>
              <Select
                value={selectedEmailTplId}
                onChange={id => { setSelectedEmailTplId(id); applyEmailTemplate(id, emailTemplates) }}
                options={emailTemplates.map(t => ({ label: t.name, value: t.id }))}
                placeholder="Seleccionar plantilla"
              />
            </Form.Item>
          )}
          <Form.Item name="to" label="Enviar a"
            rules={[{ required: true, message: 'Requerido' }, { type: 'email', message: 'Correo inválido' }]}>
            <Input placeholder="proveedor@empresa.com" />
          </Form.Item>
          <Form.Item name="subject" label="Asunto" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="message" label="Mensaje adicional">
            <Input.TextArea rows={3} placeholder="Mensaje personalizado (opcional)" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
