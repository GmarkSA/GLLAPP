import { useEffect, useState } from 'react'
import { Alert, Button, Divider, Drawer, Input, InputNumber, Select, Table, Tag, Tooltip, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CheckCircleOutlined, ClockCircleOutlined, DeleteOutlined, EditOutlined, LinkOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons'
import AccountSelect from '../../components/AccountSelect'
import type { Account } from '../../api/catalogo'
import { updateTransaction, getAplicadoDelMovimiento, type BankAccount, type BankTransaction } from '../../api/bancos'
import { getInvoices, createAnticipo, type Invoice } from '../../api/facturas'
import { getAnticiposClientes, reembolsarAnticipoCliente, type AnticipoCliente } from '../../api/anticipos-clientes'
import { getBills, getJournalEntry, recordBillPayment, getAccountDefaults, createVendorAdvance, getVendors, getVendorAdvances, applyVendorAdvanceRefund, type PurchaseInvoice, type AccountDefaults, type Vendor, type VendorAdvance } from '../../api/compras'
import { getCustomers, type Customer } from '../../api/contactos'
import { createPagoRecibido, createPagosRecibidosLote, getPagoRecibido, reprocessPagoJournal, type PagoRecibido } from '../../api/pagos-recibidos'
import { createAsiento, updateAsiento } from '../../api/asientos'
import { getExchangeRateForDate, tipoDeCambioOficial } from '../../api/monedas'
import { getApiError } from '../../api/axios'
import { moneyFmt, NAVY } from './bancosShared'
import {
  estadoDelReparto, repartoEnQuetzales, importeDelMovimiento,
} from './repartir-en-cuentas'
import { documentoDelContacto } from './documento-del-contacto'
// La regla única de monedas: no se duplica aquí lo que ya vive en utils.
import { esLocal, fmtMoneda, monedaDeLosDocumentos, type DocumentoACobrar } from '../../utils/moneda'
import TrasladoEnCategorizacion from './TrasladoEnCategorizacion'

// Si el backend indica período bloqueado, muestra mensaje claro en lugar del técnico
function periodMsg(e: unknown, fallback: string): string {
  const raw = getApiError(e, fallback)
  const m = raw.match(/El período de (.+?) está bloqueado/i)
  return m ? `Período cerrado — ${m[1]}. Ve a Bloqueo de transacciones para habilitarlo.` : raw
}

const { Text, Title } = Typography

type JournalLine  = { accountCode: string; accountName: string; debe: number; haber: number }
type Resultado    = { titulo: string; invoiceRef?: string; journalEntryId?: string; journalEntryNumber?: string; journalLines: JournalLine[] }
type InvoiceItem  = { invoice: Invoice; amount: number }
type BillItem     = { bill: PurchaseInvoice; amount: number }

export default function CategorizarDrawer({
  open, transaction, account, onClose, onSaved,
}: {
  open: boolean
  transaction: BankTransaction | null
  account: BankAccount | null
  onClose: () => void
  onSaved: () => void
}) {
  const [search, setSearch]               = useState('')
  const [invoices, setInvoices]           = useState<Invoice[]>([])
  const [bills, setBills]                 = useState<PurchaseInvoice[]>([])
  const [loadingList, setLoadingList]     = useState(false)
  const [applying, setApplying]           = useState(false)
  const [manualAccountId, setManualAccountId] = useState<string | undefined>()
  const [manualAccount, setManualAccount]     = useState<Account | undefined>()
  const [savingManual, setSavingManual]       = useState(false)
  const [savingAdvance, setSavingAdvance]     = useState(false)
  const [showVendorForm, setShowVendorForm]   = useState(false)
  const [vendors, setVendors]                 = useState<Vendor[]>([])
  const [vendorSearching, setVendorSearching] = useState(false)
  const [selectedVendorId, setSelectedVendorId]     = useState<string | undefined>()
  const [selectedVendorName, setSelectedVendorName] = useState<string | undefined>()
  const [showCustomerForm, setShowCustomerForm]   = useState(false)
  const [customers, setCustomers]                 = useState<Customer[]>([])
  const [customerSearching, setCustomerSearching] = useState(false)
  const [selectedCustomerId, setSelectedCustomerId]     = useState<string | undefined>()
  const [selectedCustomerName, setSelectedCustomerName] = useState<string | undefined>()
  const [exchangeRate, setExchangeRate]       = useState<number>(1)
  const [resultado, setResultado]             = useState<Resultado | null>(null)
  const [showRefundForm, setShowRefundForm]         = useState(false)
  const [refundAdvances, setRefundAdvances]         = useState<VendorAdvance[]>([])
  const [refundSearching, setRefundSearching]       = useState(false)
  const [selectedRefund, setSelectedRefund]         = useState<VendorAdvance | undefined>()
  const [savingRefund, setSavingRefund]             = useState(false)

  // Reembolso de cliente (EGRESO)
  const [showCustomerRefundForm,   setShowCustomerRefundForm]   = useState(false)
  const [customerRefundAdvances,   setCustomerRefundAdvances]   = useState<AnticipoCliente[]>([])
  const [customerRefundSearching,  setCustomerRefundSearching]  = useState(false)
  const [selectedCustomerRefund,   setSelectedCustomerRefund]   = useState<AnticipoCliente | undefined>()
  const [savingCustomerRefund,     setSavingCustomerRefund]     = useState(false)

  const [overpayAmount, setOverpayAmount]         = useState(0)
  const [overpayVendorId, setOverpayVendorId]     = useState<string | undefined>()
  const [overpayVendorName, setOverpayVendorName] = useState<string | undefined>()
  const [overpayCustomerId, setOverpayCustomerId]     = useState<string | undefined>()
  const [overpayCustomerName, setOverpayCustomerName] = useState<string | undefined>()
  const [savingOverpay, setSavingOverpay]     = useState(false)
  const [overpayDone, setOverpayDone]         = useState(false)
  const [showOverpayAccountForm, setShowOverpayAccountForm] = useState(false)
  const [overpayAccountId, setOverpayAccountId]   = useState<string | undefined>()
  const [overpayAccountObj, setOverpayAccountObj] = useState<Account | undefined>()
  const [savingOverpayAccount, setSavingOverpayAccount] = useState(false)
  const [accountDefaults, setAccountDefaults] = useState<AccountDefaults>({})
  const [editingJE, setEditingJE]             = useState(false)
  const [jeEditDate, setJeEditDate]           = useState('')
  const [jeEditRate, setJeEditRate]           = useState<number>(1)
  const [savingJE, setSavingJE]               = useState(false)
  const [manualNote, setManualNote]           = useState('')

  // ── Cola multi-factura ──────────────────────────────────────────────────────
  const [selectedInvoices, setSelectedInvoices] = useState<InvoiceItem[]>([])
  const [selectedBills,    setSelectedBills]    = useState<BillItem[]>([])

  const isCredit  = transaction?.type === 'credit'
  const isForeign = account?.currency !== 'GTQ'
  const txAmount  = Number(transaction?.amount || 0)

  /**
   * ── El movimiento y los documentos pueden estar en monedas distintas ──────
   *
   * El banco es de quetzales y la factura de dólares, o al revés. Esta
   * pantalla no lo contemplaba: pintaba el saldo de la factura con la moneda
   * DE LA CUENTA, así que un pendiente de USD 4,704.04 salía como
   * «Q 4,704.04». Sobre ese dato falso se decidía cuánto aplicar.
   *
   * `tasaDelDocumento` es la del día del movimiento, y es EDITABLE: si el tipo
   * de cambio se negoció con el banco —7.75, por ejemplo— el del día deja una
   * diferencia que no existe.
   */
  const [tasaDelDocumento, setTasaDelDocumento] = useState<number>(1)
  const [tasaEditada,      setTasaEditada]      = useState(false)

  /** La moneda del movimiento del banco. */
  const monedaDelBanco = String(account?.currency ?? 'GTQ').toUpperCase()

  /** La moneda de los documentos listados: de ella sale la conversión. */
  const docsVisibles: DocumentoACobrar[] = isCredit
    ? invoices.map(i => ({ id: i.id, currency: (i as any).currency, exchangeRate: (i as any).exchangeRate }))
    : bills.map(b => ({ id: b.id, currency: (b as any).currency, exchangeRate: (b as any).exchangeRate }))
  const { moneda: monedaDocs, mezcla: monedasMezcladas } =
    monedaDeLosDocumentos(docsVisibles, monedaDelBanco)

  const monedaDe = (d: any) => String(d?.currency ?? monedaDelBanco).toUpperCase()

  /**
   * Un depósito puede pagar facturas en quetzales y en UNA moneda extranjera
   * a la vez: cada documento se convierte con la tasa de su propia moneda.
   * `monedaForanea` es la extranjera distinta de la del banco, la única que
   * necesita una tasa aparte.
   */
  const monedasDeLosDocs = [...new Set(docsVisibles.map(monedaDe))]
  const extranjeras      = monedasDeLosDocs.filter(m => !esLocal(m) && m !== monedaDelBanco)
  const monedaForanea: string | undefined = extranjeras[0]

  /** Hay que convertir cuando algún documento no está en la moneda del banco. */
  const hayQueConvertir = monedasDeLosDocs.some(m => m !== monedaDelBanco)

  /** Cuántos quetzales vale una unidad de esa moneda. 0 si falta la tasa. */
  const tasaA = (moneda: string): number => {
    if (esLocal(moneda)) return 1
    if (moneda === monedaDelBanco) return exchangeRate || 1
    return moneda === monedaForanea ? (tasaDelDocumento || 0) : 0
  }

  /**
   * Un monto del banco, llevado a la moneda del documento.
   *
   * Pasa por quetzales, que es como el sistema lleva los libros: lo del banco
   * × su tasa ÷ la tasa del documento.
   */
  const aMonedaDelDoc = (montoDelBanco: number, moneda: string = monedaForanea ?? monedaDocs): number => {
    if (moneda === monedaDelBanco) return montoDelBanco
    const tasaDoc = tasaA(moneda)
    if (!(tasaDoc > 0)) return 0
    return Math.round((montoDelBanco * tasaA(monedaDelBanco) / tasaDoc) * 100) / 100
  }

  /**
   * La tasa con que se guarda el pago: la de la moneda del documento.
   *
   * Si el documento es local va 1. Si es en divisa, la del día del
   * movimiento — o la que el usuario haya puesto a mano, que es el caso de un
   * tipo de cambio negociado con el banco.
   */
  const tasaDeEnvio = (doc: { currency?: string | null }): number => {
    const moneda = String(doc?.currency ?? monedaDelBanco).toUpperCase()
    if (esLocal(moneda)) return 1
    if (moneda === monedaForanea && tasaDelDocumento > 0) return tasaDelDocumento
    return isForeign ? exchangeRate : 1
  }

  /** Y de vuelta, para enseñar en pantalla a cuánto equivale. */
  const aMonedaDelBanco = (montoDelDoc: number, moneda: string = monedaDocs): number => {
    if (moneda === monedaDelBanco) return montoDelDoc
    const tasaBanco = tasaA(monedaDelBanco)
    if (!(tasaBanco > 0)) return 0
    return Math.round((montoDelDoc * tasaA(moneda) / tasaBanco) * 100) / 100
  }

  /**
   * Lo que este movimiento YA tiene contabilizado de antes.
   *
   * Un movimiento se puede trabajar en varias pasadas: hoy una factura,
   * mañana otra, y el sobrante a una cuenta. Sin esto, el remanente se
   * calculaba contra el total del movimiento como si llegara virgen, y en la
   * segunda pasada ofrecía de nuevo los Q366 enteros —y un sobrante que no
   * era el que tocaba—.
   */
  const [yaAplicado, setYaAplicado] = useState(0)

  /**
   * Lo repartido, en DOS monedas, y no se mezclan.
   *
   * `allocatedInv` va en la moneda de los documentos: es lo que se manda al
   * servidor y lo que se enseña en cada renglón de la cola.
   *
   * `allocado…EnBanco` va en la moneda del MOVIMIENTO: es contra eso que se
   * mide cuánto queda por repartir. Restarle al movimiento un importe que
   * está en otra moneda es justo lo que hacía aparecer un excedente que no
   * existe — Q5,150.54 menos USD 672.00 daba «sobran Q4,478.54».
   */
  const allocatedInv  = selectedInvoices.reduce((s, x) => s + x.amount, 0)
  const allocatedBill = selectedBills.reduce((s, x) => s + x.amount, 0)
  const allocatedInvEnBanco  = Math.round(
    selectedInvoices.reduce((s, x) => s + aMonedaDelBanco(x.amount, monedaDe(x.invoice)), 0) * 100) / 100
  const allocatedBillEnBanco = Math.round(
    selectedBills.reduce((s, x) => s + aMonedaDelBanco(x.amount, monedaDe(x.bill)), 0) * 100) / 100
  /** Lo que queda del movimiento: ni lo de antes ni lo de ahora. */
  const porRepartir   = Math.max(0, Math.round((txAmount - yaAplicado) * 100) / 100)
  /**
   * Siempre en la moneda del movimiento: es de lo que se está repartiendo.
   *
   * Al convertir ida y vuelta se pierde un centavo —Q5,150.54 son USD 672.00,
   * y USD 672.00 vuelven como Q5,150.55—. Ese centavo no es un excedente ni
   * un faltante: es redondeo, y tomarlo por excedente dejaría el movimiento
   * sin poder cerrarse. Se perdona solo cuando hubo conversión; sin ella la
   * aritmética es exacta y nada cambia.
   */
  const remainingCrudo = porRepartir - (isCredit ? allocatedInvEnBanco : allocatedBillEnBanco)
  const remaining      = hayQueConvertir && Math.abs(remainingCrudo) < 0.02
    ? 0
    : Math.round(remainingCrudo * 100) / 100

  useEffect(() => {
    getAccountDefaults().then(setAccountDefaults).catch(() => null)
  }, [])

  /**
   * La tasa de la moneda DE LOS DOCUMENTOS en la fecha del movimiento.
   *
   * Se propone la del día y el usuario la puede cambiar; una vez que la
   * cambia a mano no se vuelve a pisar, porque esa es su respuesta.
   */
  useEffect(() => {
    if (!monedaForanea || tasaEditada) return
    const txDate = String(transaction?.transactionDate || '').split('T')[0]
    if (!txDate) return
    getExchangeRateForDate(monedaForanea, txDate)
      .then(r => { const tc = tipoDeCambioOficial(r); if (tc > 0) setTasaDelDocumento(tc) })
      .catch(() => { /* se queda en 1 y la pantalla avisa */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monedaForanea, transaction?.id, tasaEditada])

  /**
   * Con quién y contra qué factura cuadró el banco.
   *
   * La detección ya lo sabe —es lo que pinta la etiqueta de la lista— pero
   * esta pantalla lo ignoraba: abría con las primeras facturas pendientes de
   * cualquier proveedor y había que escribir el nombre a mano para ver las
   * que importaban. Se usa el nombre guardado aparte y, para las
   * transacciones viejas que solo tienen la etiqueta, se parte en el guión.
   */
  const coincidencia = (() => {
    const raw = transaction?.rawData as Record<string, any> | undefined
    const nombre = String(raw?.matchName ?? '').trim()
      || String(raw?.matchLabel ?? '').split('—')[0].trim()
    const numero = String(raw?.matchInvoiceNumber ?? '').trim()
      || String(raw?.matchLabel ?? '').split('—')[1]?.trim() || ''
    return nombre ? { nombre, numero } : null
  })()

  /**
   * Al abrir, se pregunta cuánto del movimiento ya está contabilizado.
   *
   * Si no se puede saber, se sigue con cero —el comportamiento de antes— en
   * vez de bloquear la pantalla: categorizar tiene que poder hacerse igual.
   */
  useEffect(() => {
    if (!open || !transaction || !account) { setYaAplicado(0); return }
    let vigente = true
    getAplicadoDelMovimiento(account.id, transaction.id)
      .then(r => { if (vigente) setYaAplicado(Number(r?.aplicado) || 0) })
      .catch(() => { if (vigente) setYaAplicado(0) })
    return () => { vigente = false }
  }, [open, transaction?.id, account?.id])

  useEffect(() => {
    if (!open || !transaction) return
    setSearch(coincidencia?.nombre ?? '')
    setManualAccountId(undefined)
    setManualAccount(undefined)
    setExchangeRate(1)
    setResultado(null)
    setShowVendorForm(false)
    setSelectedVendorId(undefined)
    setSelectedVendorName(undefined)
    setVendors([])
    setShowCustomerForm(false)
    setSelectedCustomerId(undefined)
    setSelectedCustomerName(undefined)
    setCustomers([])
    setShowRefundForm(false)
    setRefundAdvances([])
    setSelectedRefund(undefined)
    setShowCustomerRefundForm(false)
    setCustomerRefundAdvances([])
    setSelectedCustomerRefund(undefined)
    setSelectedInvoices([])
    setSelectedBills([])
    setManualNote('')
    setOverpayAmount(0)
    setOverpayVendorId(undefined)
    setOverpayVendorName(undefined)
    setOverpayCustomerId(undefined)
    setOverpayCustomerName(undefined)
    setOverpayDone(false)
    setShowOverpayAccountForm(false)
    setOverpayAccountId(undefined)
    setOverpayAccountObj(undefined)
    fetchMatches(coincidencia?.nombre ?? '')
    setTasaEditada(false)
    setTasaDelDocumento(1)
    if (account?.currency && account.currency !== 'GTQ') {
      const txDate = String(transaction.transactionDate || '').split('T')[0]
      getExchangeRateForDate(account.currency, txDate)
        .then(r => { const tc = tipoDeCambioOficial(r); if (tc > 0) setExchangeRate(tc) })
        .catch(() => { /* mantiene default 1 */ })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, transaction?.id])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => fetchMatches(search), 280)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  /**
   * El orden en que conviene verlas: primero la que el banco señaló, y luego
   * de la más antigua a la más nueva.
   *
   * Una cuenta corriente se abona desde la factura más vieja hacia adelante.
   * Cuando tres facturas tienen el mismo monto —el caso que hizo falta
   * arreglar— la de arriba tiene que ser la que toca pagar, no una
   * cualquiera.
   */
  const ordenarParaAplicar = <T extends { invoiceNumber?: string; invoiceDate?: string }>(filas: T[]): T[] =>
    [...filas].sort((a, b) => {
      const sugerida = (f: T) => coincidencia?.numero && f.invoiceNumber === coincidencia.numero ? 0 : 1
      const porSugerida = sugerida(a) - sugerida(b)
      if (porSugerida !== 0) return porSugerida
      return String(a.invoiceDate ?? '').localeCompare(String(b.invoiceDate ?? ''))
    })

  const fetchMatches = async (q: string) => {
    if (!transaction) return
    setLoadingList(true)
    try {
      if (isCredit) {
        const r = await getInvoices({ status: 'sent,pending,partial,overdue', search: q || undefined, limit: 50 })
        setInvoices(ordenarParaAplicar(r.data))
      } else {
        const [r1, r2] = await Promise.all([
          /*
            Más facturas a la vista: el panel ahora es alto y con 15+10 se
            quedaba a medias. El tope sigue existiendo, solo sube.
          */
          getBills({ status: 'open', search: q || undefined, limit: 40 }),
          getBills({ status: 'partial', search: q || undefined, limit: 25 }),
        ])
        setBills(ordenarParaAplicar([...r1.data, ...r2.data]))
      }
    } catch {
      // silent
    } finally {
      setLoadingList(false)
    }
  }

  const hasUnresolvedRemainder = resultado !== null && overpayAmount > 0.005 && !overpayDone

  const handleClose = () => {
    if (hasUnresolvedRemainder) {
      message.warning(`Registra la diferencia de ${moneyFmt(overpayAmount, account?.currency)} antes de cerrar.`)
      return
    }
    if (resultado) onSaved()
    onClose()
  }

  /**
   * Un reparto, una moneda por documento.
   *
   * Antes, con documentos de monedas distintas en la cola, las conversiones
   * devolvían el número sin tocar: un movimiento
   * en dólares repartido contra una factura de Q60 tomaba 60 DÓLARES del
   * remanente y le acreditaba al banco Q60, cuando salieron unos Q459. El
   * banco y el reparto quedaban mal los dos, en silencio.
   *
   * Ahora cada documento se convierte con la tasa de SU moneda, así que un
   * cobro puede mezclar quetzales con una moneda extranjera. Una segunda
   * moneda extranjera, o mezclar monedas en un pago a proveedores (que va en
   * una sola moneda), se sigue impidiendo.
   */
  const monedaYaEnLaCola = (): string | undefined => {
    const enCola = isCredit
      ? selectedInvoices.map(x => monedaDe(x.invoice))
      : selectedBills.map(x => monedaDe(x.bill))
    return enCola[0]
  }

  /** true si este documento no se puede sumar a lo que ya hay en la cola. */
  const mezclaMoneda = (doc: any): boolean => {
    const yaHay = monedaYaEnLaCola()
    if (!yaHay || monedaDe(doc) === yaHay) return false
    /**
     * Un cobro puede llevar facturas en quetzales y en una moneda extranjera
     * en el mismo depósito: el servidor cobra cada una en su moneda. Lo que
     * no cabe es una segunda moneda extranjera, que no tiene tasa aquí.
     */
    if (isCredit) {
      const enCola = selectedInvoices.map(x => monedaDe(x.invoice))
      const foraneas = new Set([...enCola, monedaDe(doc)].filter(m => !esLocal(m) && m !== monedaDelBanco))
      return foraneas.size > 1
    }
    return true
  }

  // ── Agregar / quitar factura de venta de la cola ────────────────────────────
  const toggleInvoice = (invoice: Invoice) => {
    const exists = selectedInvoices.find(x => x.invoice.id === invoice.id)
    if (exists) {
      setSelectedInvoices(prev => prev.filter(x => x.invoice.id !== invoice.id))
      return
    }
    if (mezclaMoneda(invoice)) {
      message.warning(
        `El reparto ya está en ${monedaYaEnLaCola()}. Un movimiento no se puede repartir `
        + `entre documentos de monedas distintas: quite los de la cola para cambiar de moneda.`)
      return
    }
    /**
     * Lo que queda del movimiento, LLEVADO A LA MONEDA DE LA FACTURA.
     *
     * Antes se comparaba el remanente del banco contra el saldo de la factura
     * sin mirar la moneda: quetzales contra dólares. Con un saldo de
     * USD 4,704.04 y un movimiento de Q5,150.54 parecía que sobraba, cuando
     * en realidad el movimiento apenas cubría una parte.
     */
    const disponible = aMonedaDelDoc(remaining, monedaDe(invoice))
    if (monedaDe(invoice) !== monedaDelBanco && disponible <= 0) {
      message.warning(`Falta el tipo de cambio de ${monedaDe(invoice)} para repartir este movimiento.`)
      return
    }
    const maxAmt = Math.min(disponible, Number(invoice.balance))
    if (maxAmt < 0.005) { message.warning('El monto disponible ya está distribuido'); return }
    setSelectedInvoices(prev => [...prev, { invoice, amount: maxAmt }])
  }

  // ── Agregar / quitar factura de proveedor de la cola ───────────────────────
  const toggleBill = (bill: PurchaseInvoice) => {
    const exists = selectedBills.find(x => x.bill.id === bill.id)
    if (exists) {
      setSelectedBills(prev => prev.filter(x => x.bill.id !== bill.id))
      return
    }
    if (mezclaMoneda(bill)) {
      message.warning(
        `El reparto ya está en ${monedaYaEnLaCola()}. Un movimiento no se puede repartir `
        + `entre documentos de monedas distintas: quite los de la cola para cambiar de moneda.`)
      return
    }
    // Igual que en ventas: el remanente del banco, en la moneda de la factura.
    const disponible = aMonedaDelDoc(remaining, monedaDe(bill))
    if (monedaDe(bill) !== monedaDelBanco && disponible <= 0) {
      message.warning(`Falta el tipo de cambio de ${monedaDe(bill)} para repartir este movimiento.`)
      return
    }
    const maxAmt = Math.min(disponible, Number(bill.balance))
    if (maxAmt < 0.005) { message.warning('El monto disponible ya está distribuido'); return }
    setSelectedBills(prev => [...prev, { bill, amount: maxAmt }])
  }

  /**
   * Id de la póliza del último pago consultado por fetchJournalLines.
   *
   * La transacción bancaria tiene que guardarlo para poder abrir su póliza
   * desde Bancos. Antes solo se guardaban el pago y la factura, así que el
   * movimiento quedaba categorizado pero sin forma de llegar a su asiento —
   * y sin poder corregirle el tipo de cambio.
   */
  let polizaDelPago: string | undefined

  // ── Obtener líneas de póliza del backend; fallback cliente si no llegan ─────
  const fetchJournalLines = async (pagoId: string): Promise<JournalLine[]> => {
    try {
      let detail = await getPagoRecibido(pagoId)
      polizaDelPago = detail.journalEntry?.id ?? polizaDelPago
      let rawLines = detail.journalEntry?.lines || detail.journalEntry?.entries || []
      if (rawLines.length === 0) {
        await reprocessPagoJournal(pagoId).catch(() => null)
        detail = await getPagoRecibido(pagoId)
        polizaDelPago = detail.journalEntry?.id ?? polizaDelPago
        rawLines = detail.journalEntry?.lines || detail.journalEntry?.entries || []
      }
      if (rawLines.length > 0) {
        return rawLines.map((l: any) => ({
          accountCode: l.accountCode || l.account?.code || '',
          accountName: l.accountName || l.account?.name || '',
          debe:  Number(l.debit  || l.debe  || 0),
          haber: Number(l.credit || l.haber || 0),
        }))
      }
    } catch { /* silent */ }
    return []
  }

  // ── Aplicar cola de facturas de venta ───────────────────────────────────────
  const applyAllInvoices = async () => {
    if (!transaction || !account || selectedInvoices.length === 0) return
    setApplying(true)
    const txDate = String(transaction.transactionDate || '').split('T')[0]
    const allLines: JournalLine[] = []
    const refs: string[] = []

    try {
      const primera  = selectedInvoices[0].invoice
      /**
       * Un depósito a varias facturas va en UNA sola operación, aunque sean de
       * clientes o monedas distintas: el servidor reparte los quetzales del
       * movimiento entre las facturas (por lo que vale cada una en quetzales)
       * y guarda todo o nada. Antes cada factura se cobraba por separado
       * contra el depósito completo, y la suma podía salir mayor que lo que
       * entró al banco; si una fallaba, las otras quedaban cobradas.
       */
      const unaSolaOperacion = selectedInvoices.length > 1
      const pagos: { pago: PagoRecibido; invoice: typeof primera }[] = []
      if (unaSolaOperacion) {
        const lote = await createPagosRecibidosLote({
          paymentDate:       txDate,
          mode:              'bank_transfer',
          reference:         transaction.reference || undefined,
          bankAccountId:     account.id,
          bankTransactionId: transaction.id,
          aplicaciones: selectedInvoices.map(({ invoice, amount }) => ({
            invoiceId:    invoice.id,
            customerId:   invoice.customerId,
            amount,
            // Cada factura con la tasa de SU moneda.
            exchangeRate: tasaDeEnvio(invoice),
          })),
        })
        lote.forEach(pago => pagos.push({
          pago, invoice: selectedInvoices.find(x => x.invoice.id === pago.invoiceId)?.invoice ?? primera,
        }))
      } else {
        for (const { invoice, amount } of selectedInvoices) {
          const pago = await createPagoRecibido({
            customerId:       invoice.customerId,
            invoiceId:        invoice.id,
            paymentDate:      txDate,
            amount,
            mode:             'bank_transfer',
            reference:        transaction.reference || undefined,
            bankAccountId:    account.id,
            bankTransactionId: transaction.id,
            /**
             * El monto ya viene en la moneda de la FACTURA, y la tasa es la de
             * esa moneda. Mandar la moneda de la cuenta bancaria hacía que el
             * servidor restara quetzales de un saldo en dólares.
             */
            currency:         (invoice as any).currency ?? account.currency,
            exchangeRate:     tasaDeEnvio(invoice),
          })
          pagos.push({ pago, invoice })
        }
      }

      for (const { pago, invoice } of pagos) {
        await updateTransaction(account.id, transaction.id, {
          status:           'categorized',
          matchedPaymentId: pago.id,
          matchedInvoiceId: invoice.id,
        } as any)

        refs.push(invoice.invoiceNumber)
        const lines = await fetchJournalLines(pago.id)
        allLines.push(...lines)
        // El enlace a la póliza va DESPUÉS de consultarla: fetchJournalLines es
        // quien trae su id. Con él, el movimiento puede abrir su asiento desde
        // Bancos y corregirle el tipo de cambio sin reimportar el estado.
        if (polizaDelPago) {
          await updateTransaction(account.id, transaction.id, {
            matchedJournalEntryId: polizaDelPago,
          } as any).catch(() => null)
        }
      }

      // Fallback: construir póliza esperada si el backend no la generó
      if (allLines.length === 0) {
        // En quetzales: se parte de lo repartido EN LA MONEDA DEL BANCO.
        const totalGTQ = allocatedInvEnBanco * (isForeign ? exchangeRate : 1)
        allLines.push(
          { accountCode: account.glAccountCode || '', accountName: account.glAccountName || 'Banco', debe: totalGTQ, haber: 0 },
          { accountCode: '1110', accountName: 'Cuentas por Cobrar', debe: 0, haber: totalGTQ },
        )
      }

      message.success(`${selectedInvoices.length} cobro(s) aplicado(s)`)
      setResultado({ titulo: `Cobros aplicados — ${refs.join(', ')}`, journalLines: allLines })

      // Detectar sobrante: cobro mayor al saldo de la factura
      if (remaining > 0.005 && selectedInvoices.length > 0) {
        const firstInv = selectedInvoices[0].invoice
        setOverpayAmount(remaining)
        setOverpayCustomerId(firstInv.customerId)
        setOverpayCustomerName(firstInv.customerName)
      }
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo aplicar uno o más cobros'))
    } finally {
      setApplying(false)
    }
  }

  // ── Aplicar cola de facturas de proveedor ───────────────────────────────────
  const applyAllBills = async () => {
    if (!transaction || !account || selectedBills.length === 0) return
    setApplying(true)
    const txDate = String(transaction.transactionDate || '').split('T')[0]
    const allLines: JournalLine[] = []
    const refs: string[] = []

    try {
      for (const { bill, amount } of selectedBills) {
        // Obtener cuenta CxP del asiento original de la factura
        let cxpCode = ''; let cxpName = ''
        if (bill.journalEntryId) {
          try {
            const billJe  = await getJournalEntry(bill.journalEntryId)
            // Prefer 211xxx (Proveedores) over retention/other credit lines
            const cxpLine = billJe.lines.find(l => l.credit > 0 && l.accountCode?.startsWith('211'))
                         || billJe.lines.find(l => l.credit > 0 && l.accountCode?.startsWith('21'))
                         || billJe.lines.find(l => l.credit > 0)
            if (cxpLine) { cxpCode = cxpLine.accountCode; cxpName = cxpLine.accountName }
          } catch { /* silent */ }
        }

        const pagoProveedor: any = await recordBillPayment(bill.id, {
          amount,
          // Igual que en ventas: el monto va en la moneda de la factura.
          currency:          (bill as any).currency ?? account.currency,
          exchangeRate:      tasaDeEnvio(bill as any),
          paymentDate:       txDate,
          mode:              'bank_transfer',
          reference:         transaction.reference || undefined,
          bankAccountId:     account.id,
          bankTransactionId: transaction.id,
        })

        await updateTransaction(account.id, transaction.id, {
          status:             'reconciled',
          sourceDocumentId:   bill.id,
          sourceDocumentType: 'bill',
          accountId:          bill.accountId || undefined,
          ...(pagoProveedor?.journalEntryId
            ? { matchedJournalEntryId: pagoProveedor.journalEntryId }
            : {}),
        } as any)

        refs.push(bill.invoiceNumber)
        const amtGTQ = amount * (isForeign ? exchangeRate : 1)
        if (cxpCode) {
          allLines.push(
            { accountCode: cxpCode, accountName: cxpName, debe: amtGTQ, haber: 0 },
            { accountCode: account.glAccountCode || '', accountName: account.glAccountName || '', debe: 0, haber: amtGTQ },
          )
        }
      }

      if (allLines.length === 0) {
        // En quetzales: se parte de lo repartido EN LA MONEDA DEL BANCO.
        const totalGTQ = allocatedBillEnBanco * (isForeign ? exchangeRate : 1)
        allLines.push(
          { accountCode: '2110', accountName: 'Cuentas por Pagar', debe: totalGTQ, haber: 0 },
          { accountCode: account.glAccountCode || '', accountName: account.glAccountName || 'Banco', debe: 0, haber: totalGTQ },
        )
      }

      message.success(`${selectedBills.length} pago(s) aplicado(s)`)
      setResultado({ titulo: `Pagos a proveedor — ${refs.join(', ')}`, journalLines: allLines })

      // Detectar sobrante: pago mayor al saldo de la factura
      if (remaining > 0.005 && selectedBills.length > 0) {
        const firstBill = selectedBills[0].bill
        setOverpayAmount(remaining)
        setOverpayVendorId((firstBill as any).vendorId)
        setOverpayVendorName(firstBill.vendorName)
      }
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar uno o más pagos'))
    } finally {
      setApplying(false)
    }
  }

  /**
   * ── REPARTIR EL MOVIMIENTO ENTRE VARIAS CUENTAS ───────────────────────────
   *
   * El bloque de una sola cuenta de arriba NO se toca: sigue siendo el camino
   * de siempre. Esto es un bloque aparte, para el egreso que en realidad son
   * dos o tres gastos distintos.
   *
   * Sale UNA sola póliza con varias líneas contra el banco, no varias
   * pólizas. Por eso no puede repetirse lo del pago a dos facturas: el
   * movimiento sigue enlazado a un único asiento.
   */
  const [showReparto,  setShowReparto]  = useState(false)
  const [savingReparto, setSavingReparto] = useState(false)
  const [partes, setPartes] = useState<{
    key: number; accountId?: string | null; account?: Account | null; monto?: string; nota?: string
  }[]>([{ key: 1 }, { key: 2 }])

  const montoDelMovimiento = importeDelMovimiento(transaction?.amount)
  const monedaDelMovimiento = String(transaction?.currency || account?.currency || 'GTQ')
  const reparto = estadoDelReparto(
    partes.map(p => ({ accountId: p.accountId, monto: p.monto })),
    montoDelMovimiento,
  )

  const cambiarParte = (key: number, cambio: Partial<typeof partes[number]>) =>
    setPartes(ps => ps.map(p => (p.key === key ? { ...p, ...cambio } : p)))

  const quitarParte = (key: number) =>
    setPartes(ps => (ps.length <= 1 ? ps : ps.filter(p => p.key !== key)))

  const agregarParte = () =>
    setPartes(ps => [...ps, { key: Math.max(0, ...ps.map(p => p.key)) + 1 }])

  /** El pendiente, de un clic, en la línea donde está el cursor. */
  const asignarElResto = (key: number) => {
    const otras = partes.filter(p => p.key !== key)
      .reduce((s, p) => s + (Number(p.monto) || 0), 0)
    const resto = Math.round((montoDelMovimiento - otras) * 100) / 100
    if (resto > 0) cambiarParte(key, { monto: String(resto) })
  }

  const cerrarReparto = () => {
    setShowReparto(false)
    setPartes([{ key: 1 }, { key: 2 }])
  }

  const applyReparto = async () => {
    if (!transaction || !account || !reparto.completo) return
    if (transaction.matchedJournalEntryId) {
      message.warning('Esta transacción ya tiene una póliza contable enlazada. Quita la categorización actual antes de crear una nueva.')
      return
    }

    const bankId   = account.glAccountId   || ''
    const bankCode = account.glAccountCode || ''
    const bankName = account.glAccountName || ''
    if (!bankId) {
      message.error(
        `La cuenta bancaria "${account.name}" no tiene cuenta contable vinculada, ` +
        `así que no se puede generar la póliza. Configúrala en Bancos → Cuentas → Editar ` +
        `y vuelve a categorizar.`, 8,
      )
      return
    }

    setSavingReparto(true)
    try {
      const tc       = isForeign ? exchangeRate : 1
      const txDate   = String(transaction.transactionDate || '').split('T')[0]
      const descGral = manualNote.trim() || transaction.description || 'Categorización bancaria'
      const totalGTQ = Math.round(montoDelMovimiento * tc * 100) / 100

      const repartidas = repartoEnQuetzales(
        partes.map(p => ({ accountId: p.accountId, monto: p.monto })),
        montoDelMovimiento, tc,
      )
      const datosDe = (accountId: string) => partes.find(p => p.accountId === accountId)

      /**
       * El banco en UNA línea por su importe completo, y las cuentas del
       * reparto del otro lado. Un ingreso carga el banco; un egreso lo abona.
       */
      const lineaDelBanco = {
        accountId: bankId, accountCode: bankCode, accountName: bankName,
        debit:  isCredit ? totalGTQ : 0,
        credit: isCredit ? 0 : totalGTQ,
        description: descGral, sortOrder: 0,
      }
      const lineasDelReparto = repartidas.map((r, i) => {
        const datos = datosDe(r.accountId)
        return {
          accountId:   r.accountId,
          accountCode: datos?.account?.code ?? '',
          accountName: datos?.account?.name ?? '',
          debit:  isCredit ? 0 : r.montoGTQ,
          credit: isCredit ? r.montoGTQ : 0,
          description: (datos?.nota ?? '').trim() || descGral,
          sortOrder: i + 1,
        }
      })

      const lines = isCredit
        ? [lineaDelBanco, ...lineasDelReparto]
        : [...lineasDelReparto, lineaDelBanco]

      await updateTransaction(account.id, transaction.id, {
        status: 'categorized', accountId: repartidas[0]?.accountId,
      })

      let asiento: { id: string; entryNumber: string }
      try {
        asiento = await createAsiento({
          lines,
          entryDate:          txDate,
          description:        descGral,
          reference:          transaction.reference || undefined,
          exchangeRate:       tc,
          sourceDocumentId:   transaction.id,
          sourceDocumentType: 'bank_transaction',
          autoPost:           true,
        })
      } catch (jeErr: unknown) {
        /**
         * Si la póliza no se pudo crear, la categorización NO se queda.
         * Misma regla que el camino de una sola cuenta: un movimiento
         * categorizado sin póliza se ve completo en Bancos y es invisible
         * en el mayor.
         */
        await updateTransaction(account.id, transaction.id, {
          status: 'pending', accountId: null,
        } as any).catch(() => null)
        const msg = (jeErr as any)?.response?.data?.message ?? (jeErr as any)?.message ?? 'Error al crear la póliza'
        message.error(`No se categorizó: la póliza contable no se pudo crear. ${msg}`, 8)
        return
      }

      await updateTransaction(account.id, transaction.id, {
        matchedJournalEntryId: asiento.id,
      } as any)

      message.success(`Movimiento repartido en ${repartidas.length} cuentas`)
      setResultado({
        titulo:             `Movimiento repartido en ${repartidas.length} cuentas`,
        journalEntryId:     asiento.id,
        journalEntryNumber: asiento.entryNumber,
        journalLines: lines.map(l => ({
          accountCode: l.accountCode,
          accountName: l.accountName,
          debe:  l.debit,
          haber: l.credit,
        })),
      })
      cerrarReparto()
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo repartir el movimiento'))
    } finally {
      setSavingReparto(false)
    }
  }

  /**
   * El alto de la lista de facturas.
   *
   * Estaba fijo en 200px y dejaba la mitad de abajo del panel en blanco
   * mientras la lista se desplazaba en una ventanita. Se calcula de la
   * pantalla, con un mínimo para que en un monitor bajo siga siendo usable.
   */
  const altoDeLaLista = Math.max(
    240,
    Math.round((typeof window !== 'undefined' ? window.innerHeight : 800) * 0.42),
  )

  const applyManual = async () => {
    if (!transaction || !account || !manualAccountId) return
    if (transaction.matchedJournalEntryId) {
      message.warning('Esta transacción ya tiene una póliza contable enlazada. Quita la categorización actual antes de crear una nueva.')
      return
    }
    setSavingManual(true)
    try {
      await updateTransaction(account.id, transaction.id, {
        status:    'categorized',
        accountId: manualAccountId,
      })

      const txDate    = String(transaction.transactionDate || '').split('T')[0]
      const amountGTQ = Number(transaction.amount) * (isForeign ? exchangeRate : 1)
      const glCode    = manualAccount?.code || ''
      const glName    = manualAccount?.name || ''
      const bankCode  = account.glAccountCode || ''
      const bankName  = account.glAccountName || ''
      const bankId    = account.glAccountId   || ''

      let journalLines: JournalLine[] = []
      let jeId = ''; let jeNumber = ''

      /**
       * Sin cuenta contable en el banco no hay póliza posible, y entonces
       * tampoco debe quedar categorizado: un movimiento categorizado sin
       * póliza se ve completo en Bancos y es invisible en el mayor. Así
       * quedaron dos movimientos de enero que solo aparecieron cuando la
       * revaluación encontró Q 9,173.64 de descuadre, tres meses después.
       */
      if (!bankId) {
        await updateTransaction(account.id, transaction.id, {
          status: 'pending', accountId: null,
        } as any).catch(() => null)
        message.error(
          `La cuenta bancaria "${account.name}" no tiene cuenta contable vinculada, ` +
          `así que no se puede generar la póliza. Configúrala en Bancos → Cuentas → Editar ` +
          `y vuelve a categorizar.`,
          8,
        )
        return
      }
      try {
        const desc = manualNote.trim() || transaction.description || 'Categorización bancaria'
        const lines = isCredit
          ? [
              { accountId: bankId, accountCode: bankCode, accountName: bankName, debit: amountGTQ, credit: 0, description: desc, sortOrder: 1 },
              { accountId: manualAccountId, accountCode: glCode, accountName: glName, debit: 0, credit: amountGTQ, description: desc, sortOrder: 2 },
            ]
          : [
              { accountId: manualAccountId, accountCode: glCode, accountName: glName, debit: amountGTQ, credit: 0, description: desc, sortOrder: 1 },
              { accountId: bankId, accountCode: bankCode, accountName: bankName, debit: 0, credit: amountGTQ, description: desc, sortOrder: 2 },
            ]

        const asiento = await createAsiento({
          lines,
          entryDate:          txDate,
          description:        desc,
          reference:          transaction.reference || undefined,
          exchangeRate:       isForeign ? exchangeRate : 1,
          sourceDocumentId:   transaction.id,
          sourceDocumentType: 'bank_transaction',
          autoPost:           true,
        })

        jeId = asiento.id; jeNumber = asiento.entryNumber

        await updateTransaction(account.id, transaction.id, {
          matchedJournalEntryId: asiento.id,
        } as any)

        journalLines = lines.map(l => ({
          accountCode: l.accountCode,
          accountName: l.accountName,
          debe:  l.debit,
          haber: l.credit,
        }))
      } catch (jeErr: unknown) {
        /**
         * Si la póliza no se pudo crear, la categorización NO se queda.
         *
         * Antes el movimiento quedaba categorizado igual y esto era un aviso
         * de cinco segundos: si estabas categorizando varios seguidos, nunca
         * lo veías, y nada volvía a recordártelo. El movimiento se veía
         * completo en Bancos y el mayor nunca se enteró.
         *
         * Se devuelve a pendiente: sigue estando a la vista, por hacer.
         */
        await updateTransaction(account.id, transaction.id, {
          status: 'pending', accountId: null,
        } as any).catch(() => null)

        const msg = (jeErr as any)?.response?.data?.message ?? (jeErr as any)?.message ?? 'Error al crear la póliza'
        message.error(`No se categorizó: la póliza contable no se pudo crear. ${msg}`, 8)
        return
      }

      message.success('Movimiento categorizado')
      setResultado({
        titulo:             `Movimiento categorizado — ${glName || 'cuenta seleccionada'}`,
        journalEntryId:     jeId || undefined,
        journalEntryNumber: jeNumber || undefined,
        journalLines,
      })
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo categorizar'))
    } finally {
      setSavingManual(false)
    }
  }

  const searchCustomers = async (q: string) => {
    setCustomerSearching(true)
    try {
      const res = await getCustomers({ search: q || undefined, limit: 100 })
      const list: Customer[] = Array.isArray(res) ? res : (res as any).data ?? []
      setCustomers(list)
    } catch { setCustomers([]) }
    finally { setCustomerSearching(false) }
  }

  const searchVendors = async (q: string) => {
    setVendorSearching(true)
    try {
      const res = await getVendors({ search: q || undefined, limit: 100 })
      const list: Vendor[] = Array.isArray(res) ? res : (res as any).data ?? []
      setVendors(list)
    } catch { setVendors([]) }
    finally { setVendorSearching(false) }
  }

  const applyAsVendorAdvance = async () => {
    if (!transaction || !account) return
    if (!selectedVendorId) { message.warning('Selecciona el proveedor'); return }
    setSavingAdvance(true)
    try {
      const txDate    = String(transaction.transactionDate || '').split('T')[0]
      const amountGTQ = Number(transaction.amount) * (isForeign ? exchangeRate : 1)

      const advance = await createVendorAdvance({
        vendorId:           selectedVendorId,
        vendorName:         selectedVendorName,
        amount:             Number(transaction.amount),
        date:               txDate,
        currency:           account.currency,
        exchangeRate:       isForeign ? exchangeRate : 1,
        reference:          transaction.reference || undefined,
        bankAccountId:      account.id,
        advanceAccountCode: accountDefaults.vendorAdvanceAccountCode,
      })

      await updateTransaction(account.id, transaction.id, {
        status:             'categorized',
        sourceDocumentId:   advance.id,
        sourceDocumentType: 'vendor_advance',
      } as any)

      const journalLines: JournalLine[] = advance.journalLines?.map(l => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        debe:        l.debit,
        haber:       l.credit,
      })) ?? (advance.advanceAccountCode ? [
        { accountCode: advance.advanceAccountCode, accountName: advance.advanceAccountName || '', debe: amountGTQ, haber: 0 },
        { accountCode: account.glAccountCode || '', accountName: account.glAccountName || '',    debe: 0,         haber: amountGTQ },
      ] : [])

      message.success(`Anticipo registrado — ${advance.advanceNumber}`)
      setResultado({ titulo: `Anticipo a proveedor — ${advance.advanceNumber}`, journalLines })
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar el anticipo'))
    } finally {
      setSavingAdvance(false)
    }
  }

  const applyAsCustomerAdvance = async () => {
    if (!transaction || !account) return
    if (!selectedCustomerId) { message.warning('Selecciona el cliente'); return }
    setSavingAdvance(true)
    try {
      const txDate    = String(transaction.transactionDate || '').split('T')[0]
      const amountGTQ = Number(transaction.amount) * (isForeign ? exchangeRate : 1)

      const advance = await createAnticipo({
        customerId:    selectedCustomerId,
        amount:        Number(transaction.amount),
        date:          txDate,
        currency:      account.currency,
        /**
         * El tipo de cambio VIAJA al servidor.
         *
         * Esta pantalla ya calculaba la conversión y la mostraba («= Q …
         * GTQ»), pero ese número solo alimentaba la vista previa de abajo:
         * nunca se mandaba, y el servidor asentaba la póliza con la cifra en
         * dólares. La pantalla decía una cosa y el libro guardaba otra —un
         * depósito de Q 68,887 quedó asentado como Q 8,984—.
         */
        exchangeRate:  isForeign ? exchangeRate : 1,
        reference:     transaction.reference || undefined,
        bankAccountId: account.id,
      })

      await updateTransaction(account.id, transaction.id, {
        status:             'categorized',
        sourceDocumentId:   advance.id,
        sourceDocumentType: 'advance',
      } as any)

      const advCode = accountDefaults.customerAdvanceAccountCode || '2110'
      const journalLines: JournalLine[] = [
        { accountCode: account.glAccountCode || '', accountName: account.glAccountName || '', debe: amountGTQ, haber: 0 },
        { accountCode: advCode,                     accountName: 'Anticipo de cliente',        debe: 0,         haber: amountGTQ },
      ]

      message.success(`Anticipo registrado — ${advance.invoiceNumber}`)
      setResultado({ titulo: `Anticipo de cliente — ${advance.invoiceNumber}${selectedCustomerName ? ` (${selectedCustomerName})` : ''}`, journalLines })
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar el anticipo'))
    } finally {
      setSavingAdvance(false)
    }
  }

  const applyOverpayAsAdvance = async () => {
    if (!overpayVendorId || !transaction || !account) return
    setSavingOverpay(true)
    try {
      const txDate = String(transaction.transactionDate || '').split('T')[0]
      const advance = await createVendorAdvance({
        vendorId:           overpayVendorId,
        vendorName:         overpayVendorName,
        amount:             overpayAmount,
        date:               txDate,
        currency:           account.currency,
        exchangeRate:       isForeign ? exchangeRate : 1,
        reference:          transaction.reference || undefined,
        bankAccountId:      account.id,
        advanceAccountCode: accountDefaults.vendorAdvanceAccountCode,
      })
      message.success(`Anticipo registrado — ${advance.advanceNumber}`)
      setOverpayDone(true)
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar el anticipo'))
    } finally {
      setSavingOverpay(false)
    }
  }

  const applyOverpayAsAccount = async () => {
    if (!overpayAccountId || !overpayAccountObj || !transaction || !account) return
    const bankId = account.glAccountId
    if (!bankId) { message.warning('La cuenta bancaria no tiene cuenta contable vinculada'); return }
    setSavingOverpayAccount(true)
    try {
      const txDate    = String(transaction.transactionDate || '').split('T')[0]
      const desc      = `Diferencia de ${isCredit ? 'cobro' : 'pago'} — ${transaction.description || ''}`
      const bankCode  = account.glAccountCode || ''
      const bankName  = account.glAccountName || 'Banco'
      const glCode    = overpayAccountObj.code || ''
      const glName    = overpayAccountObj.name || ''
      const lines = isCredit
        ? [
            { accountId: bankId,           accountCode: bankCode, accountName: bankName, debit: overpayAmount, credit: 0,             description: desc, sortOrder: 1 },
            { accountId: overpayAccountId, accountCode: glCode,   accountName: glName,   debit: 0,             credit: overpayAmount, description: desc, sortOrder: 2 },
          ]
        : [
            { accountId: overpayAccountId, accountCode: glCode,   accountName: glName,   debit: overpayAmount, credit: 0,             description: desc, sortOrder: 1 },
            { accountId: bankId,           accountCode: bankCode, accountName: bankName, debit: 0,             credit: overpayAmount, description: desc, sortOrder: 2 },
          ]
      await createAsiento({
        lines,
        entryDate:          txDate,
        description:        desc,
        reference:          transaction.reference || undefined,
        sourceDocumentId:   transaction.id,
        sourceDocumentType: 'bank_transaction',
        autoPost:           true,
      })
      message.success(`Diferencia registrada en ${glName}`)
      setOverpayDone(true)
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar la diferencia'))
    } finally {
      setSavingOverpayAccount(false)
    }
  }

  const searchCustomerRefundAdvances = async () => {
    setCustomerRefundSearching(true)
    try {
      const res = await getAnticiposClientes({ status: 'pending,partial', limit: 50 })
      setCustomerRefundAdvances(res.data)
    } catch { setCustomerRefundAdvances([]) }
    finally { setCustomerRefundSearching(false) }
  }

  const applyAsCustomerRefund = async () => {
    if (!selectedCustomerRefund || !transaction || !account) return
    if (transaction.matchedJournalEntryId) {
      message.warning('Esta transacción ya tiene una póliza contable enlazada. Quita la categorización actual antes de aplicar el reembolso.')
      return
    }
    setSavingCustomerRefund(true)
    try {
      const result = await reembolsarAnticipoCliente(selectedCustomerRefund.id, {
        date:          txDate,
        bankAccountId: account.id,
      })

      await updateTransaction(account.id, transaction.id, {
        status:                'categorized',
        sourceDocumentId:      selectedCustomerRefund.id,
        sourceDocumentType:    'advance_void',
        matchedJournalEntryId: result?.journalEntry?.id,
      } as any)

      const journalLines: JournalLine[] = (result?.journalEntry?.lines ?? []).map((l: any) => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        debe:        Number(l.debit),
        haber:       Number(l.credit),
      }))

      message.success(`Reembolso aplicado — anticipo ${selectedCustomerRefund.invoiceNumber} cerrado`)
      setResultado({
        titulo: `Reembolso de cliente — ${selectedCustomerRefund.invoiceNumber}${selectedCustomerRefund.customerName ? ` (${selectedCustomerRefund.customerName})` : ''}`,
        journalLines,
      })
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo aplicar el reembolso'))
    } finally {
      setSavingCustomerRefund(false)
    }
  }

  const searchRefundAdvances = async () => {
    setRefundSearching(true)
    try {
      const res = await getVendorAdvances({ status: 'open', limit: 50 })
      setRefundAdvances(res.data)
    } catch { setRefundAdvances([]) }
    finally { setRefundSearching(false) }
  }

  const applyAsVendorRefund = async () => {
    if (!selectedRefund || !transaction || !account) return
    if (transaction.matchedJournalEntryId) {
      message.warning('Esta transacción ya tiene una póliza contable enlazada. Quita la categorización actual antes de aplicar el reembolso.')
      return
    }
    setSavingRefund(true)
    try {
      const result = await applyVendorAdvanceRefund(selectedRefund.id, {
        bankAccountId: account.id,
        date:          txDate,
        reference:     transaction.reference ?? transaction.description ?? undefined,
      })

      await updateTransaction(account.id, transaction.id, {
        status:             'categorized',
        sourceDocumentId:   result.payment.id,
        sourceDocumentType: 'vendor_advance_refund',
        matchedJournalEntryId: result.journalEntry.id,
      } as any)

      const journalLines: JournalLine[] = result.journalEntry.lines.map(l => ({
        accountCode: l.accountCode,
        accountName: l.accountName,
        debe:  Number(l.debit),
        haber: Number(l.credit),
      }))

      message.success(`Reembolso aplicado — anticipo ${selectedRefund.advanceNumber} cerrado. Pago ${result.payment.paymentNumber} registrado en Pagos a Proveedores.`)
      setResultado({
        titulo: `Reembolso de proveedor — ${selectedRefund.advanceNumber} (${selectedRefund.vendorName})`,
        journalLines,
      })
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo aplicar el reembolso'))
    } finally {
      setSavingRefund(false)
    }
  }

  const applyOverpayAsCustomerAdvance = async () => {
    if (!overpayCustomerId || !transaction || !account) return
    setSavingOverpay(true)
    try {
      const txDate = String(transaction.transactionDate || '').split('T')[0]
      const advance = await createAnticipo({
        customerId:    overpayCustomerId,
        amount:        overpayAmount,
        date:          txDate,
        currency:      account.currency,
        // El sobrante también se asienta en quetzales: mismo caso que arriba.
        exchangeRate:  isForeign ? exchangeRate : 1,
        reference:     transaction.reference || undefined,
        bankAccountId: account.id,
      })
      message.success(`Anticipo registrado — ${advance.invoiceNumber}`)
      setOverpayDone(true)
    } catch (e: unknown) {
      message.error(periodMsg(e, 'No se pudo registrar el anticipo'))
    } finally {
      setSavingOverpay(false)
    }
  }

  const saveJE = async () => {
    if (!resultado?.journalEntryId) return
    setSavingJE(true)
    try {
      await updateAsiento(resultado.journalEntryId, {
        entryDate:    jeEditDate || undefined,
        exchangeRate: isForeign ? jeEditRate : undefined,
      })
      message.success('Póliza actualizada')
      setEditingJE(false)
    } catch {
      message.error('No se pudo actualizar la póliza')
    } finally {
      setSavingJE(false)
    }
  }

  const isExactMatch = (docAmt: number) =>
    Math.abs(Number(docAmt) - txAmount) < 0.015

  // ── Columnas factura venta ───────────────────────────────────────────────────
  const invoiceCols: ColumnsType<Invoice> = [
    {
      title: 'Cliente',
      dataIndex: 'customerName',
      ellipsis: true,
      render: (v, row) => (
        <div>
          <div style={{ fontSize: 12 }}>{v}</div>
          <Text type="secondary" style={{ fontSize: 11 }}>{row.invoiceNumber}</Text>
        </div>
      ),
    },
    {
      title: 'Documento',
      key: 'documento',
      width: 104,
      render: (_: unknown, row: any) => {
        /*
          La serie y el número del DTE: lo que trae el papel que el usuario
          tiene en la mano. Con solo el correlativo interno costaba ubicar a
          qué factura aplicar el pago.
        */
        const doc = documentoDelContacto(row)
        if (!doc.hay) return <Text type="secondary" style={{ fontSize: 11 }}>—</Text>
        return (
          <div style={{ lineHeight: 1.25 }}>
            {doc.serie && (
              <div><Text type="secondary" style={{ fontSize: 10 }}>{doc.serie}</Text></div>
            )}
            <Text style={{ fontSize: 11, fontWeight: 600 }}>{doc.numero}</Text>
          </div>
        )
      },
    },
    {
      title: 'Pendiente',
      dataIndex: 'balance',
      width: 110,
      align: 'right',
      render: (v, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          {/*
            El saldo va EN LA MONEDA DEL DOCUMENTO, no en la de la cuenta
            bancaria. Pintarlo con la del banco convertía un pendiente de
            USD 4,704.04 en «Q 4,704.04», y sobre ese dato se decidía cuánto
            aplicar. Debajo, su equivalente en la moneda del movimiento, que
            es lo que de verdad permite compararlos.
          */}
          <Text strong style={{ color: '#e5484d', fontSize: 12 }}>
            {fmtMoneda(Number(v), (row as any).currency ?? monedaDelBanco)}
          </Text>
          {monedaDe(row) !== monedaDelBanco && (
            <Text type="secondary" style={{ fontSize: 10 }}>
              ≈ {fmtMoneda(aMonedaDelBanco(Number(v), monedaDe(row)), monedaDelBanco)}
            </Text>
          )}
          {isExactMatch(aMonedaDelBanco(Number(row.balance), monedaDe(row))) && <Tag color="#2ea172" style={{ fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>Coincide</Tag>}
          {coincidencia?.numero && row.invoiceNumber === coincidencia.numero && (
            <Tag color={NAVY} style={{ fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>La más antigua</Tag>
          )}
        </div>
      ),
    },
    {
      key: 'action',
      width: 80,
      align: 'center',
      render: (_, row) => {
        const inQueue = selectedInvoices.some(x => x.invoice.id === row.id)
        return (
          <Tooltip title={inQueue ? 'Quitar de la selección' : 'Agregar al cobro'}>
            <Button
              size="small"
              type={inQueue ? 'default' : 'primary'}
              icon={inQueue ? <MinusOutlined /> : <PlusOutlined />}
              danger={inQueue}
              disabled={!inQueue && remaining < 0.005}
              style={!inQueue ? { background: NAVY } : {}}
              onClick={() => toggleInvoice(row)}
            />
          </Tooltip>
        )
      },
    },
  ]

  // ── Columnas factura proveedor ───────────────────────────────────────────────
  const billCols: ColumnsType<PurchaseInvoice> = [
    {
      title: 'Proveedor',
      dataIndex: 'vendorName',
      ellipsis: true,
      render: (v, row) => (
        <div>
          <div style={{ fontSize: 12 }}>{v}</div>
          <Text type="secondary" style={{ fontSize: 11 }}>{row.invoiceNumber}</Text>
        </div>
      ),
    },
    {
      title: 'Documento',
      key: 'documento',
      width: 104,
      render: (_: unknown, row: any) => {
        /*
          La serie y el número del DTE: lo que trae el papel que el usuario
          tiene en la mano. Con solo el correlativo interno costaba ubicar a
          qué factura aplicar el pago.
        */
        const doc = documentoDelContacto(row)
        if (!doc.hay) return <Text type="secondary" style={{ fontSize: 11 }}>—</Text>
        return (
          <div style={{ lineHeight: 1.25 }}>
            {doc.serie && (
              <div><Text type="secondary" style={{ fontSize: 10 }}>{doc.serie}</Text></div>
            )}
            <Text style={{ fontSize: 11, fontWeight: 600 }}>{doc.numero}</Text>
          </div>
        )
      },
    },
    {
      title: 'Pendiente',
      dataIndex: 'balance',
      width: 110,
      align: 'right',
      render: (v, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          {/*
            El saldo va EN LA MONEDA DEL DOCUMENTO, no en la de la cuenta
            bancaria. Pintarlo con la del banco convertía un pendiente de
            USD 4,704.04 en «Q 4,704.04», y sobre ese dato se decidía cuánto
            aplicar. Debajo, su equivalente en la moneda del movimiento, que
            es lo que de verdad permite compararlos.
          */}
          <Text strong style={{ color: '#e5484d', fontSize: 12 }}>
            {fmtMoneda(Number(v), (row as any).currency ?? monedaDelBanco)}
          </Text>
          {monedaDe(row) !== monedaDelBanco && (
            <Text type="secondary" style={{ fontSize: 10 }}>
              ≈ {fmtMoneda(aMonedaDelBanco(Number(v), monedaDe(row)), monedaDelBanco)}
            </Text>
          )}
          {isExactMatch(aMonedaDelBanco(Number(row.balance), monedaDe(row))) && <Tag color="#2ea172" style={{ fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>Coincide</Tag>}
          {coincidencia?.numero && row.invoiceNumber === coincidencia.numero && (
            <Tag color={NAVY} style={{ fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>La más antigua</Tag>
          )}
        </div>
      ),
    },
    {
      key: 'action',
      width: 80,
      align: 'center',
      render: (_, row) => {
        const inQueue = selectedBills.some(x => x.bill.id === row.id)
        return (
          <Tooltip title={inQueue ? 'Quitar de la selección' : 'Agregar al pago'}>
            <Button
              size="small"
              type={inQueue ? 'default' : 'primary'}
              icon={inQueue ? <MinusOutlined /> : <LinkOutlined />}
              danger={inQueue}
              disabled={!inQueue && remaining < 0.005}
              onClick={() => toggleBill(row)}
            />
          </Tooltip>
        )
      },
    },
  ]

  const journalCols = [
    { title: 'Cuenta', key: 'cuenta', ellipsis: true, render: (_: any, l: any) => <Text style={{ fontSize: 12 }}>{l.accountCode} — {l.accountName}</Text> },
    { title: 'Debe',  dataIndex: 'debe',  width: 110, align: 'right' as const, render: (v: number) => v ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{moneyFmt(v)}</Text> : <Text type="secondary">—</Text> },
    { title: 'Haber', dataIndex: 'haber', width: 110, align: 'right' as const, render: (v: number) => v ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{moneyFmt(v)}</Text> : <Text type="secondary">—</Text> },
  ]

  if (!transaction) return null

  const txDate = String(transaction.transactionDate || '').split('T')[0]
  const [y, mo, d] = txDate.split('-')
  const fmtTxDate = y && mo && d ? `${d}/${mo}/${y}` : txDate

  const selectedList = isCredit ? selectedInvoices : selectedBills
  const allocated    = isCredit ? allocatedInv : allocatedBill

  return (
    <Drawer
      title={resultado ? 'Resultado de categorización' : 'Categorizar movimiento'}
      open={open}
      onClose={handleClose}
      width={640}
      extra={
        <Tag color={isCredit ? 'success' : 'error'} style={{ fontSize: 13, padding: '2px 10px' }}>
          {isCredit ? 'INGRESO' : 'EGRESO'}
        </Tag>
      }
      styles={{ body: { padding: 16 } }}
    >
      {/* ── Resumen del movimiento ───────────────────────────────────────── */}
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '12px 16px', marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <Text type="secondary" style={{ fontSize: 11 }}>FECHA</Text>
            <div><Text strong>{fmtTxDate}</Text></div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Text type="secondary" style={{ fontSize: 11 }}>MONTO{isForeign ? ` (${account?.currency})` : ''}</Text>
            <div>
              <Text strong style={{ fontSize: 18, color: isCredit ? '#2ea172' : '#e5484d' }}>
                {isCredit ? '+' : '–'} {moneyFmt(txAmount, account?.currency)}
              </Text>
              {/*
                * Lo que ya está contabilizado de este movimiento, dicho antes
                * de empezar. Sin esto, la pantalla ofrecía repartir el total
                * otra vez y el sobrante que proponía no era el que tocaba.
                */}
              {yaAplicado > 0.005 && (
                <div data-ya-aplicado style={{ lineHeight: 1.4, marginTop: 2 }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Ya contabilizado: {moneyFmt(yaAplicado, account?.currency)}
                  </Text>
                  <div>
                    <Text strong style={{ fontSize: 12, color: porRepartir > 0.005 ? '#d46b08' : '#2ea172' }}>
                      {porRepartir > 0.005
                        ? `Queda por repartir ${moneyFmt(porRepartir, account?.currency)}`
                        : 'Movimiento completo'}
                    </Text>
                  </div>
                </div>
              )}
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <Text type="secondary" style={{ fontSize: 11 }}>DESCRIPCIÓN</Text>
            <div><Text strong>{transaction.description}</Text></div>
            {transaction.reference && <Text type="secondary" style={{ fontSize: 12 }}>Ref. {transaction.reference}</Text>}
          </div>
        </div>

        {isForeign && !resultado && (
          <div style={{ marginTop: 10, borderTop: '1px dashed #cbd5e1', paddingTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 12, whiteSpace: 'nowrap' }}>Tipo de cambio 1 {account?.currency} =</Text>
            <InputNumber size="small" min={0.000001} precision={6} value={exchangeRate}
              onChange={v => setExchangeRate(Number(v) || 1)} style={{ width: 140 }} />
            <Text style={{ fontSize: 12 }}>GTQ</Text>
            <Text type="secondary" style={{ fontSize: 11 }}>≈ {moneyFmt(txAmount * exchangeRate)} GTQ</Text>
          </div>
        )}

        {/*
          ── Tipo de cambio de los DOCUMENTOS ───────────────────────────────
          Cuando el banco es de quetzales y las facturas de dólares (o al
          revés) hace falta una tasa para repartir, y no había dónde ponerla:
          el sistema usaba la del día y un tipo de cambio negociado con el
          banco dejaba una diferencia que no existe. Se propone la del día y
          se puede cambiar.
        */}
        {monedaForanea && !resultado && (
          <div style={{ marginTop: 10, borderTop: '1px dashed #cbd5e1', paddingTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 12, whiteSpace: 'nowrap' }}>Tipo de cambio 1 {monedaForanea} =</Text>
            <InputNumber size="small" min={0.000001} precision={6} value={tasaDelDocumento}
              onChange={v => { setTasaDelDocumento(Number(v) || 0); setTasaEditada(true) }}
              style={{ width: 140 }} aria-label={`Tipo de cambio ${monedaForanea}`} />
            <Text style={{ fontSize: 12 }}>{monedaDelBanco}</Text>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Este movimiento equivale a {fmtMoneda(aMonedaDelDoc(txAmount, monedaForanea), monedaForanea)}
            </Text>
            {tasaEditada && (
              <Tag color="#1faec2" style={{ fontSize: 10, margin: 0 }}>Tasa puesta a mano</Tag>
            )}
          </div>
        )}

        {monedasMezcladas && !resultado && (!isCredit || extranjeras.length > 1) && (
          <div style={{ marginTop: 10, borderTop: '1px dashed #cbd5e1', paddingTop: 10 }}>
            <Text type="warning" style={{ fontSize: 11 }}>
              {isCredit
                ? 'La lista trae facturas en más de una moneda extranjera. Un depósito admite quetzales y una sola moneda extranjera: al elegir la primera, las de otra moneda extranjera quedan fuera.'
                : 'La lista trae documentos en monedas distintas. El reparto admite una sola: al elegir el primero, los de otra moneda quedan fuera.'}
            </Text>
          </div>
        )}
      </div>

      {/*
        * ¿Es un traslado entre cuentas propias?
        *
        * Va ARRIBA DE TODO y no en una pantalla aparte: el traslado se
        * descubre aquí, categorizando. Quien no lo vea en este punto termina
        * categorizando la línea contra la cuenta del otro banco, y eso es lo
        * que contabiliza la misma operación dos veces. Si el movimiento no
        * tiene contraparte, este bloque no se dibuja.
        */}
      {!resultado && (
        <TrasladoEnCategorizacion
          transaction={transaction}
          onRegistrado={() => { onSaved(); onClose() }}
        />
      )}

      {/* ── RESULTADO ───────────────────────────────────────────────────── */}
      {resultado ? (
        <div>
          <Alert type="success" showIcon message={resultado.titulo} style={{ marginBottom: 12 }} />

          {/* ── Sobrante proveedor ──────────────────────────────────────── */}
          {overpayAmount > 0.005 && overpayVendorId && !overpayDone && (
            <Alert
              type="warning" showIcon
              style={{ marginBottom: 12 }}
              message={`El pago excede el saldo de la factura en ${moneyFmt(overpayAmount, account?.currency)}`}
              description={
                <div>
                  <div style={{ marginBottom: 8, fontSize: 12 }}>
                    ¿Cómo registrar la diferencia para el proveedor <strong>{overpayVendorName}</strong>?
                  </div>
                  {!showOverpayAccountForm ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button size="small" type="primary" loading={savingOverpay}
                        icon={<ClockCircleOutlined />}
                        style={{ background: '#d46b08', borderColor: '#d46b08' }}
                        onClick={applyOverpayAsAdvance}
                      >
                        Anticipo proveedor
                      </Button>
                      <Button size="small" onClick={() => { setShowOverpayAccountForm(true); setOverpayAccountId(undefined); setOverpayAccountObj(undefined) }}>
                        En cuenta contable
                      </Button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      <AccountSelect filter={{}} placeholder="Selecciona cuenta contable..." size="small"
                        value={overpayAccountId} onChange={setOverpayAccountId} onChangeAccount={setOverpayAccountObj} />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Button size="small" type="primary" loading={savingOverpayAccount}
                          disabled={!overpayAccountId} style={{ background: NAVY }}
                          onClick={applyOverpayAsAccount}
                        >
                          Registrar {moneyFmt(overpayAmount, account?.currency)} en cuenta
                        </Button>
                        <Button size="small" onClick={() => setShowOverpayAccountForm(false)}>Cancelar</Button>
                      </div>
                    </div>
                  )}
                </div>
              }
            />
          )}
          {overpayAmount > 0.005 && overpayVendorId && overpayDone && (
            <Alert type="success" showIcon style={{ marginBottom: 12 }}
              message={`Diferencia de ${moneyFmt(overpayAmount, account?.currency)} registrada para ${overpayVendorName}`}
            />
          )}

          {/* ── Sobrante cliente ────────────────────────────────────────── */}
          {overpayAmount > 0.005 && overpayCustomerId && !overpayDone && (
            <Alert
              type="warning" showIcon
              style={{ marginBottom: 12 }}
              message={`El cobro excede el saldo de la factura en ${moneyFmt(overpayAmount, account?.currency)}`}
              description={
                <div>
                  <div style={{ marginBottom: 8, fontSize: 12 }}>
                    ¿Cómo registrar la diferencia para el cliente <strong>{overpayCustomerName}</strong>?
                  </div>
                  {!showOverpayAccountForm ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button size="small" type="primary" loading={savingOverpay}
                        icon={<ClockCircleOutlined />}
                        style={{ background: '#d46b08', borderColor: '#d46b08' }}
                        onClick={applyOverpayAsCustomerAdvance}
                      >
                        Anticipo cliente
                      </Button>
                      <Button size="small" onClick={() => { setShowOverpayAccountForm(true); setOverpayAccountId(undefined); setOverpayAccountObj(undefined) }}>
                        En cuenta contable
                      </Button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      <AccountSelect filter={{}} placeholder="Selecciona cuenta contable..." size="small"
                        value={overpayAccountId} onChange={setOverpayAccountId} onChangeAccount={setOverpayAccountObj} />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Button size="small" type="primary" loading={savingOverpayAccount}
                          disabled={!overpayAccountId} style={{ background: NAVY }}
                          onClick={applyOverpayAsAccount}
                        >
                          Registrar {moneyFmt(overpayAmount, account?.currency)} en cuenta
                        </Button>
                        <Button size="small" onClick={() => setShowOverpayAccountForm(false)}>Cancelar</Button>
                      </div>
                    </div>
                  )}
                </div>
              }
            />
          )}
          {overpayAmount > 0.005 && overpayCustomerId && overpayDone && (
            <Alert type="success" showIcon style={{ marginBottom: 12 }}
              message={`Diferencia de ${moneyFmt(overpayAmount, account?.currency)} registrada para ${overpayCustomerName}`}
            />
          )}

          {resultado.journalLines.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <Title level={5} style={{ margin: 0 }}>
                  {resultado.journalEntryNumber ? `Póliza ${resultado.journalEntryNumber}` : 'Póliza contable'}
                </Title>
                {resultado.journalEntryId && (
                  <Button size="small" icon={<EditOutlined />}
                    onClick={() => { setJeEditDate(txDate); setJeEditRate(exchangeRate); setEditingJE(v => !v) }}>
                    Editar
                  </Button>
                )}
              </div>

              {editingJE && resultado.journalEntryId && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: isForeign ? '1fr 1fr' : '1fr', gap: 8, marginBottom: 8 }}>
                    <div>
                      <Text style={{ fontSize: 12 }}>Fecha del asiento</Text>
                      <Input size="small" type="date" value={jeEditDate} onChange={e => setJeEditDate(e.target.value)} />
                    </div>
                    {isForeign && (
                      <div>
                        <Text style={{ fontSize: 12 }}>Tipo de cambio (GTQ)</Text>
                        <InputNumber size="small" min={0.000001} precision={6} value={jeEditRate}
                          onChange={v => setJeEditRate(Number(v) || 1)} style={{ width: '100%' }} />
                      </div>
                    )}
                  </div>
                  <Button size="small" type="primary" loading={savingJE} style={{ background: NAVY }} onClick={saveJE}>
                    Guardar cambios
                  </Button>
                </div>
              )}

              <Table size="small" dataSource={resultado.journalLines} rowKey={(_, i) => String(i)}
                columns={journalCols} pagination={false} style={{ marginBottom: 16 }} />
            </>
          ) : resultado.journalEntryId ? (
            <Alert type="info" message="La póliza contable se procesará en segundo plano." style={{ marginBottom: 16 }} />
          ) : null}

          <Tooltip title={hasUnresolvedRemainder ? `Registra la diferencia de ${moneyFmt(overpayAmount, account?.currency)} antes de cerrar` : undefined}>
            <Button type="primary" block style={{ background: NAVY }} onClick={handleClose} disabled={hasUnresolvedRemainder}>
              Cerrar
            </Button>
          </Tooltip>
        </div>

      ) : (
        <>
          {/* ── Lista de documentos ───────────────────────────────────── */}
          <Title level={5} style={{ margin: '0 0 8px' }}>
            {isCredit ? 'Facturas pendientes de cobro' : 'Facturas proveedor pendientes'}
          </Title>
          {coincidencia && (
            <Alert
              type="info" showIcon banner
              style={{ marginBottom: 8, padding: '4px 8px', fontSize: 11 }}
              message={
                <span style={{ fontSize: 11 }}>
                  El banco cuadró con <b>{coincidencia.nombre}</b>
                  {coincidencia.numero ? <> · <b>{coincidencia.numero}</b></> : null}
                  {' '}— la lista abre en ese {isCredit ? 'cliente' : 'proveedor'}; borra el filtro para ver el resto.
                </span>
              }
            />
          )}
          <Input.Search
            size="small" allowClear
            placeholder={isCredit ? 'Buscar cliente o N° factura...' : 'Buscar proveedor o N° factura...'}
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ marginBottom: 8 }}
          />

          {isCredit ? (
            <Table<Invoice> size="small" dataSource={invoices} rowKey="id" columns={invoiceCols}
              loading={loadingList} pagination={false} scroll={{ y: altoDeLaLista }}
              locale={{ emptyText: 'Sin facturas pendientes' }} />
          ) : (
            <Table<PurchaseInvoice> size="small" dataSource={bills} rowKey="id" columns={billCols}
              loading={loadingList} pagination={false} scroll={{ y: altoDeLaLista }}
              locale={{ emptyText: 'Sin facturas proveedor pendientes' }} />
          )}

          {/* ── Cola de distribución ─────────────────────────────────── */}
          {selectedList.length > 0 && (
            <div style={{ border: `1px solid ${NAVY}30`, borderRadius: 8, padding: 12, marginTop: 12, background: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text strong style={{ fontSize: 13 }}>Distribución del {isCredit ? 'cobro' : 'pago'}</Text>
                <Tag color={Math.abs(remaining) < 0.01 ? '#2ea172' : remaining < 0 ? '#e5484d' : '#ff7f00'}>
                  {remaining < -0.005
                    ? `Excede Q ${Math.abs(remaining).toFixed(2)}`
                    : `Restante: ${moneyFmt(remaining, account?.currency)}`}
                </Tag>
              </div>

              {isCredit
                ? selectedInvoices.map(({ invoice, amount }, i) => (
                    <div key={invoice.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <div>
                        <Text style={{ fontSize: 12, fontWeight: 600 }}>{invoice.invoiceNumber}</Text>
                        <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>{invoice.customerName}</Text>
                      </div>
                      <InputNumber
                        size="small" min={0.01} max={Number(invoice.balance)} precision={2} value={amount}
                        onChange={v => setSelectedInvoices(prev => prev.map((x, xi) => xi === i ? { ...x, amount: Number(v) || 0 } : x))}
                        style={{ width: 110 }}
                        prefix={account?.currency === 'GTQ' ? 'Q' : account?.currency}
                      />
                      <Button size="small" type="text" danger icon={<DeleteOutlined />}
                        onClick={() => setSelectedInvoices(prev => prev.filter((_, xi) => xi !== i))} />
                    </div>
                  ))
                : selectedBills.map(({ bill, amount }, i) => (
                    <div key={bill.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <div>
                        <Text style={{ fontSize: 12, fontWeight: 600 }}>{bill.invoiceNumber}</Text>
                        <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>{bill.vendorName}</Text>
                      </div>
                      <InputNumber
                        size="small" min={0.01} max={Number(bill.balance)} precision={2} value={amount}
                        onChange={v => setSelectedBills(prev => prev.map((x, xi) => xi === i ? { ...x, amount: Number(v) || 0 } : x))}
                        style={{ width: 110 }}
                        prefix={account?.currency === 'GTQ' ? 'Q' : account?.currency}
                      />
                      <Button size="small" type="text" danger icon={<DeleteOutlined />}
                        onClick={() => setSelectedBills(prev => prev.filter((_, xi) => xi !== i))} />
                    </div>
                  ))
              }

              <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: 8, marginTop: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 12, color: '#6b7280' }}>
                  {selectedList.length} documento{selectedList.length > 1 ? 's' : ''} · Total: <strong>{moneyFmt(allocated, account?.currency)}</strong>
                </Text>
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  loading={applying}
                  disabled={allocated < 0.005 || remaining < -0.005}
                  style={{ background: NAVY }}
                  onClick={isCredit ? applyAllInvoices : applyAllBills}
                >
                  {isCredit ? 'Aplicar cobros' : 'Registrar pagos'}
                </Button>
              </div>
            </div>
          )}

          <Divider style={{ margin: '14px 0' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>o categorizar como</Text>
          </Divider>

          {/* ── Anticipo / Reembolso ────────────────────────────────────── */}
          {isCredit ? (
            <>
              {/* Anticipo de cliente */}
              {showCustomerForm ? (
                <div style={{ border: '1px solid #6b7280', borderRadius: 6, padding: 10, marginBottom: 8 }}>
                  <Text strong style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 6 }}>
                    Cliente para el anticipo (cta {accountDefaults.customerAdvanceAccountCode || '2110'})
                  </Text>
                  <Select showSearch allowClear placeholder="Buscar cliente..." size="small"
                    style={{ width: '100%', marginBottom: 8 }} filterOption={false}
                    onSearch={searchCustomers} onFocus={() => searchCustomers('')}
                    loading={customerSearching} value={selectedCustomerId}
                    onChange={(val, opt: any) => { setSelectedCustomerId(val); setSelectedCustomerName(opt?.label ?? '') }}
                    options={customers.map(c => ({ value: c.id, label: c.name }))}
                    notFoundContent={customerSearching ? 'Buscando…' : 'Sin resultados'} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="small" type="primary" icon={<ClockCircleOutlined />} loading={savingAdvance}
                      disabled={!selectedCustomerId} style={{ flex: 1, background: '#6b7280', borderColor: '#6b7280' }}
                      onClick={applyAsCustomerAdvance}>Registrar anticipo</Button>
                    <Button size="small" onClick={() => { setShowCustomerForm(false); setSelectedCustomerId(undefined); setSelectedCustomerName(undefined) }}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <Button block icon={<ClockCircleOutlined />} style={{ marginBottom: 8, borderColor: '#6b7280', color: '#6b7280' }}
                  onClick={() => { setShowCustomerForm(true); setShowRefundForm(false); searchCustomers('') }}>
                  Anticipo de cliente
                  <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>({accountDefaults.customerAdvanceAccountCode || '2110'})</Text>
                </Button>
              )}

              {/* Reembolso de proveedor */}
              {showRefundForm ? (
                <div style={{ border: '1px solid #1faec2', borderRadius: 6, padding: 10, marginBottom: 8 }}>
                  <Text strong style={{ fontSize: 12, color: '#1faec2', display: 'block', marginBottom: 6 }}>
                    Selecciona el anticipo a cancelar
                  </Text>
                  <Select allowClear placeholder="Anticipo abierto del proveedor..." size="small"
                    style={{ width: '100%', marginBottom: 8 }}
                    loading={refundSearching} value={selectedRefund?.id}
                    onChange={(val) => setSelectedRefund(refundAdvances.find(a => a.id === val))}
                    options={refundAdvances.map(a => ({
                      value: a.id,
                      label: `${a.advanceNumber} — ${a.vendorName} — ${moneyFmt(Number(a.balance), a.currency)}`,
                    }))}
                    notFoundContent={refundSearching ? 'Cargando…' : 'Sin anticipos abiertos'} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="small" type="primary" icon={<CheckCircleOutlined />} loading={savingRefund}
                      disabled={!selectedRefund} style={{ flex: 1, background: '#1faec2', borderColor: '#1faec2' }}
                      onClick={applyAsVendorRefund}>Aplicar reembolso</Button>
                    <Button size="small" onClick={() => { setShowRefundForm(false); setSelectedRefund(undefined) }}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <Button block icon={<LinkOutlined />} style={{ marginBottom: 8, borderColor: '#1faec2', color: '#1faec2' }}
                  onClick={() => { setShowRefundForm(true); setShowCustomerForm(false); searchRefundAdvances() }}>
                  Reembolso de proveedor
                  <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>(cancela anticipo abierto)</Text>
                </Button>
              )}
            </>
          ) : (
            <>
              {/* Anticipo a proveedor */}
              {showVendorForm ? (
                <div style={{ border: '1px solid #6b7280', borderRadius: 6, padding: 10, marginBottom: 8 }}>
                  <Text strong style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 6 }}>
                    Proveedor para el anticipo (cta {accountDefaults.vendorAdvanceAccountCode || '1500'})
                  </Text>
                  <Select showSearch allowClear placeholder="Buscar proveedor..." size="small"
                    style={{ width: '100%', marginBottom: 8 }} filterOption={false}
                    onSearch={searchVendors} onFocus={() => searchVendors('')}
                    loading={vendorSearching} value={selectedVendorId}
                    onChange={(val, opt: any) => { setSelectedVendorId(val); setSelectedVendorName(opt?.label ?? '') }}
                    options={vendors.map(v => ({ value: v.id, label: v.name }))}
                    notFoundContent={vendorSearching ? 'Buscando…' : 'Sin resultados'} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="small" type="primary" icon={<ClockCircleOutlined />} loading={savingAdvance}
                      disabled={!selectedVendorId} style={{ flex: 1, background: '#6b7280', borderColor: '#6b7280' }}
                      onClick={applyAsVendorAdvance}>Registrar anticipo</Button>
                    <Button size="small" onClick={() => { setShowVendorForm(false); setSelectedVendorId(undefined); setSelectedVendorName(undefined) }}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <Button block icon={<ClockCircleOutlined />} style={{ marginBottom: 8, borderColor: '#6b7280', color: '#6b7280' }}
                  onClick={() => { setShowVendorForm(true); setShowCustomerRefundForm(false); searchVendors('') }}>
                  Anticipo a proveedor
                  <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>({accountDefaults.vendorAdvanceAccountCode || '1500'})</Text>
                </Button>
              )}

              {/* Reembolso de cliente */}
              {showCustomerRefundForm ? (
                <div style={{ border: '1px solid #1faec2', borderRadius: 6, padding: 10, marginBottom: 8 }}>
                  <Text strong style={{ fontSize: 12, color: '#1faec2', display: 'block', marginBottom: 6 }}>
                    Selecciona el anticipo de cliente a cancelar
                  </Text>
                  <Select allowClear placeholder="Anticipo ANT abierto del cliente..." size="small"
                    style={{ width: '100%', marginBottom: 8 }}
                    loading={customerRefundSearching} value={selectedCustomerRefund?.id}
                    onChange={(val) => setSelectedCustomerRefund(customerRefundAdvances.find(a => a.id === val))}
                    options={customerRefundAdvances.map(a => ({
                      value: a.id,
                      label: `${a.invoiceNumber} — ${a.customerName} — ${moneyFmt(Number(a.balance), a.currency)}`,
                    }))}
                    notFoundContent={customerRefundSearching ? 'Cargando…' : 'Sin anticipos abiertos'} />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="small" type="primary" icon={<CheckCircleOutlined />} loading={savingCustomerRefund}
                      disabled={!selectedCustomerRefund} style={{ flex: 1, background: '#1faec2', borderColor: '#1faec2' }}
                      onClick={applyAsCustomerRefund}>Aplicar reembolso</Button>
                    <Button size="small" onClick={() => { setShowCustomerRefundForm(false); setSelectedCustomerRefund(undefined) }}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <Button block icon={<LinkOutlined />} style={{ marginBottom: 8, borderColor: '#1faec2', color: '#1faec2' }}
                  onClick={() => { setShowCustomerRefundForm(true); setShowVendorForm(false); searchCustomerRefundAdvances() }}>
                  Reembolso de cliente
                  <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>(cancela anticipo ANT abierto)</Text>
                </Button>
              )}
            </>
          )}

          <Divider style={{ margin: '14px 0' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>o seleccionar cuenta contable</Text>
          </Divider>

          <div style={{ display: 'grid', gap: 8 }}>
            <AccountSelect filter={{}} placeholder="Selecciona cuenta contable..."
              value={manualAccountId} onChange={setManualAccountId}
              onChangeAccount={setManualAccount} size="small" />
            <Input.TextArea
              rows={2}
              size="small"
              placeholder="Descripción / concepto (opcional — ej. Comisión bancaria julio)"
              value={manualNote}
              onChange={e => setManualNote(e.target.value)}
            />
            <Button type="primary" block disabled={!manualAccountId} loading={savingManual}
              style={{ background: NAVY, color: 'white' }} onClick={applyManual}>
              Categorizar con cuenta seleccionada
            </Button>
          </div>

          {/*
            ── REPARTIR ENTRE VARIAS CUENTAS ──────────────────────────────────
            Bloque aparte: el de arriba sigue igual para quien solo necesita
            una cuenta. Sale UNA póliza con varias líneas contra el banco.
          */}
          {!showReparto ? (
            <Button block size="small" icon={<PlusOutlined />}
              style={{ marginTop: 8, borderColor: NAVY, color: NAVY }}
              onClick={() => setShowReparto(true)}>
              Repartir en varias cuentas
            </Button>
          ) : (
            <div style={{ marginTop: 10, border: `1px solid ${NAVY}22`, borderRadius: 6, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text strong style={{ fontSize: 12, color: NAVY }}>Repartir entre varias cuentas</Text>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  {moneyFmt(montoDelMovimiento, monedaDelMovimiento)} a repartir
                </Text>
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                {partes.map(p => (
                  <div key={p.key} style={{ display: 'grid', gridTemplateColumns: '1fr 110px 28px', gap: 6, alignItems: 'start' }}>
                    <AccountSelect filter={{}} placeholder="Cuenta contable..."
                      value={p.accountId ?? undefined} size="small"
                      onChange={(v: string | undefined) => cambiarParte(p.key, { accountId: v ?? null })}
                      onChangeAccount={(a: Account | undefined) => cambiarParte(p.key, { account: a ?? null })} />
                    <InputNumber size="small" style={{ width: '100%' }} min={0} step={0.01} precision={2}
                      placeholder="0.00" value={p.monto === undefined ? null : Number(p.monto)}
                      onChange={(v) => cambiarParte(p.key, { monto: v === null ? '' : String(v) })}
                      onFocus={() => { if (!p.monto) asignarElResto(p.key) }} />
                    <Button size="small" type="text" danger icon={<DeleteOutlined />}
                      disabled={partes.length <= 1} onClick={() => quitarParte(p.key)} />
                  </div>
                ))}
              </div>

              <Button size="small" type="link" icon={<PlusOutlined />} style={{ padding: 0, marginTop: 4 }}
                onClick={agregarParte}>
                Agregar cuenta
              </Button>

              {/* El pendiente a la vista en cada tecla, no al final. */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', marginTop: 8,
                paddingTop: 8, borderTop: '1px dashed #e8e8e8', fontSize: 12,
              }}>
                <Text type="secondary">Asignado</Text>
                <Text strong>{moneyFmt(reparto.asignado, monedaDelMovimiento)}</Text>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <Text type="secondary">{reparto.sePaso ? 'Se pasa por' : 'Falta asignar'}</Text>
                <Text strong style={{ color: reparto.sePaso ? '#e5484d' : reparto.pendiente === 0 ? '#2ea172' : '#ff7f00' }}>
                  {moneyFmt(Math.abs(reparto.pendiente), monedaDelMovimiento)}
                </Text>
              </div>

              {reparto.motivo && (
                <Alert type={reparto.sePaso ? 'error' : 'info'} showIcon style={{ marginTop: 8, fontSize: 11 }}
                  message={<span style={{ fontSize: 11 }}>{reparto.motivo}</span>} />
              )}

              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <Button type="primary" style={{ flex: 1, background: NAVY, color: 'white' }}
                  disabled={!reparto.completo} loading={savingReparto} onClick={applyReparto}>
                  Categorizar repartido
                </Button>
                <Button size="middle" onClick={cerrarReparto}>Cancelar</Button>
              </div>
            </div>
          )}
        </>
      )}
    </Drawer>
  )
}
