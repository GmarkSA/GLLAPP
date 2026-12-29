import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom'
import {
  Form, Select, DatePicker, InputNumber, Input, Button,
  Card, Breadcrumb, Typography, Spin, Divider, message,
  Alert, Space, Table, Checkbox, Modal, Tooltip
} from 'antd'
import {
  SaveOutlined, CheckOutlined, HomeOutlined, ThunderboltOutlined,
  SwapOutlined, EditOutlined, SyncOutlined, TeamOutlined, DollarOutlined, ReloadOutlined
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { getApiError } from '../../../api/axios'
import { calcularIsrProgresivo } from '../../../utils/isrProgresivo'

import {
  createBill, updateBill, getBill, approveBill, getVendors,
  getJournalEntry, regenerateBillJournalEntry,
  getVendorAdvances, applyVendorAdvanceToBill,
  type BillType, type PaymentTerms, type JournalEntry, type JournalEntryLine, type VendorAdvance,
  BILL_TYPE_CONFIG, IDP_RATES,
} from '../../../api/compras'
import { getOrganizationProfile } from '../../../api/configuracion'
import { getTaxes, type Tax } from '../../../api/impuestos'
import { getAccounts, type Account } from '../../../api/catalogo'
import { getExchangeRateForDate } from '../../../api/monedas'
import LineItemsEditor, {
  type LineItem,
  newLineItem,
  calcTotals,
} from '../../../components/DocumentForm/LineItemsEditor'
import PaymentTermsSelect, { getPaymentTermDays } from '../../../components/PaymentTermsSelect'
import SelectorDimensionesAnaliticas, { type DimensionesValue } from '../../../components/SelectorDimensionesAnaliticas'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Text } = Typography

const fmt = (n: number) => n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Impuesto sobre la Distribución de Bebidas Alcohólicas — Decreto 21-2004
const BEBIDAS_TIPOS = [
  { key: 'cerveza',    label: 'Cervezas y bebidas de cereales fermentados', rate: 6 },
  { key: 'vino',       label: 'Vinos',                                      rate: 7.5 },
  { key: 'espumoso',   label: 'Vino espumoso',                              rate: 7.5 },
  { key: 'vermouth',   label: 'Vino vermouth',                              rate: 7.5 },
  { key: 'sidra',      label: 'Sidras',                                     rate: 7.5 },
  { key: 'mezclada',   label: 'Bebidas alcohólicas mezcladas',              rate: 7.5 },
  { key: 'fermentada', label: 'Demás bebidas fermentadas',                  rate: 7.5 },
  { key: 'destilada',  label: 'Bebidas alcohólicas destiladas',             rate: 8.5 },
]
const DEFAULT_BEBIDAS_RATES: Record<string, number> = Object.fromEntries(BEBIDAS_TIPOS.map(b => [b.key, b.rate]))

const BILL_TYPES: { value: BillType; label: string }[] = [
  { value: 'goods',          label: BILL_TYPE_CONFIG.goods.label          },
  { value: 'services',       label: BILL_TYPE_CONFIG.services.label       },
  { value: 'special',        label: BILL_TYPE_CONFIG.special.label        },
  { value: 'fuel',           label: BILL_TYPE_CONFIG.fuel.label           },
  { value: 'fixed_asset',    label: BILL_TYPE_CONFIG.fixed_asset.label    },
  { value: 'exempt',         label: BILL_TYPE_CONFIG.exempt.label         },
  { value: 'donation',       label: BILL_TYPE_CONFIG.donation.label       },
  { value: 'small_taxpayer', label: BILL_TYPE_CONFIG.small_taxpayer.label },
]


const FUEL_UNITS = new Set(Object.keys(IDP_RATES))

export default function FacturaProveedorFormPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const fromPO       = !id ? (location.state as any)?.fromPO as {
        purchaseOrderId: string; vendorId: string; vendorName: string; items: LineItem[]
        currency?: string; exchangeRate?: number
      } | undefined : undefined
  const fromVendorId = (location.state as any)?.fromVendorId as string | undefined
  const [form] = Form.useForm()

  const [items, setItems]               = useState<LineItem[]>([newLineItem()])
  const [taxes, setTaxes]               = useState<Tax[]>([])
  const [vendors, setVendors]           = useState<{ value: string; label: string; commercialName?: string; type?: string; defaultPurchaseTaxId?: string; tdsEnabled?: boolean; tdsTaxCode?: string; paymentTerms?: string; paymentTermsDays?: number; expenseAccountId?: string; payableAccountId?: string; currency?: string; taxId?: string }[]>([])
  const [vendorNit, setVendorNit]       = useState('')
  const [vendorCurrency, setVendorCurrency] = useState<string>('GTQ')
  const [exchangeRate,   setExchangeRate]   = useState<number>(1)
  const [rateDate,       setRateDate]       = useState<string>(dayjs().format('YYYY-MM-DD'))
  const [editingRate,    setEditingRate]    = useState(false)
  const [loadingExchangeRate, setLoadingExchangeRate] = useState(false)
  const [exchangeRateMeta, setExchangeRateMeta] = useState<{ effectiveDate: string; source: string } | null>(null)
  const [accounts, setAccounts]         = useState<Account[]>([])
  const [loadingVendors, setLoadingVendors] = useState(false)
  const [loading, setLoading]           = useState(!!id)
  const [saving, setSaving]             = useState(false)
  const [approving, setApproving]       = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [billStatus, setBillStatus]         = useState<string>('draft')
  const [billBalance, setBillBalance]       = useState<number>(0)
  const [billInvoiceNumber, setBillInvoiceNumber] = useState<string>('')
  const [antModal, setAntModal]             = useState(false)
  const [advances, setAdvances]             = useState<VendorAdvance[]>([])
  const [loadingAdv, setLoadingAdv]         = useState(false)
  const [selectedAdvId, setSelectedAdvId]   = useState<string | undefined>()
  const [antAmount, setAntAmount]           = useState<number>(0)
  const [applyingAdv, setApplyingAdv]       = useState(false)
  const [purchaseOrderId, setPurchaseOrderId]         = useState<string | undefined>(fromPO?.purchaseOrderId)
  const [vendorDefaultTaxId, setVendorDefaultTaxId]   = useState<string | undefined>()
  const [vendorIsrTax, setVendorIsrTax]               = useState<Tax | undefined>()
  const [isrAppliedRate, setIsrAppliedRate]           = useState(0)  // tasa efectiva (puede ser tier)
  const [loadedIsrAccountId, setLoadedIsrAccountId]   = useState<string | undefined>()
  const [journalEntry, setJournalEntry]               = useState<JournalEntry | null>(null)
  const [reclasEntry, setReclasEntry]                 = useState<JournalEntry | null>(null)

  // Retention amounts (controlled outside form for live calculation)
  const [isrAmount, setIsrAmount]       = useState(0)
  const [ivaRetAmount, setIvaRetAmount] = useState(0)
  const [editingIsr, setEditingIsr]     = useState(false)
  const [editingIvaRet, setEditingIvaRet] = useState(false)
  // true cuando la factura cargada tenía ISR = 0 (proveedor sin retención al momento de crear)
  const [isrWasZeroOnLoad, setIsrWasZeroOnLoad] = useState(false)
  /**
   * La retención tal como está GUARDADA en la factura.
   *
   * «Regenerar póliza contable» reconstruye el asiento leyendo la base de
   * datos, no lo que está en pantalla. Si el usuario recalculó la retención y
   * no guardó, la póliza salía con el número viejo y el botón no decía nada:
   * parecía que regenerar no hacía efecto. Con esto se sabe si hay algo sin
   * guardar antes de regenerar.
   */
  const [isrGuardado, setIsrGuardado] = useState(0)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)


  /**

   * El temporizador de la búsqueda se apaga al salir de la pantalla.

   *

   * Quedaba corriendo: si alguien escribía en el buscador y cerraba la

   * pantalla antes de los 300 ms, el temporizador disparaba la consulta y su

   * respuesta guardaba estado en un componente que ya no existe. En el

   * navegador es un desperdicio silencioso; en las pruebas tumbó el CI dos

   * veces —el trabajo que React agendaba llegaba cuando el entorno ya estaba

   * desmontado: «ReferenceError: window is not defined»—.

   */

  useEffect(() => () => clearTimeout(debounceRef.current), [])

  // Impuestos especiales
  const [hasTimbrePrens, setHasTimbrePrens] = useState(false)
  const [hasTurismo,     setHasTurismo]     = useState(false)
  // Tasa Municipal (EEGSA / Energuate) y Bomberos (Dto. 112-97) — monto fijo del DTE
  const [hasTasaMunicipal,   setHasTasaMunicipal]   = useState(false)
  const [tasaMunicipalMonto, setTasaMunicipalMonto] = useState<number | null>(null)
  const [hasBomberos,        setHasBomberos]        = useState(false)
  const [bomberosMontoSt,    setBomberosMontoSt]    = useState<number | null>(null)

  // Bebidas alcohólicas (Dto. 21-2004) — facturas de bienes
  const [hasBebidas,   setHasBebidas]   = useState(false)
  const [bebidasTipo,  setBebidasTipo]  = useState<string | null>(null)
  const [bebidasBase,  setBebidasBase]  = useState<number | null>(null)
  const [bebidasMonto, setBebidasMonto] = useState<number | null>(null)
  const [bebidasLineas, setBebidasLineas] = useState<number[]>([])
  const [bebidasLineasOpen, setBebidasLineasOpen] = useState(false)
  const [orgImpEsp, setOrgImpEsp] = useState<{ idpAccountCode?: string; timbrePrensaAccountCode?: string; turismoAccountCode?: string; timbrePrensaRate?: number; turismoRate?: number; bebidasAccountCode?: string; bebidasRates?: Record<string, number>; tasaMunicipalAccountCode?: string; bomberosAccountCode?: string; exencionCombustible?: { activa?: boolean; desde?: string; hasta?: string; decreto?: string } } | null>(null)

  // Watched form values
  const invoiceType      = Form.useWatch('invoiceType',              form) as BillType   ?? 'goods'
  const paymentTerms     = Form.useWatch('paymentTerms',             form) as PaymentTerms ?? 'immediate'
  const invoiceDate      = Form.useWatch('invoiceDate',              form)
  const customDays       = Form.useWatch('paymentTermsDays',         form) as number
  const watchCurr        = Form.useWatch('currency',                 form) ?? 'GTQ'
  /**
   * El signo de la moneda de la factura. Las líneas de retención, IDP, tasa
   * municipal y bomberos salen de los totales del documento, así que están en
   * su moneda: decían «Q» aunque la factura fuera en dólares. El equivalente
   * en quetzales ya tiene su propio bloque más abajo.
   */
  const simboloDoc       = watchCurr === 'USD' ? '$' : watchCurr === 'GTQ' ? 'Q' : watchCurr
  const watchVendorId    = Form.useWatch('vendorId',                 form) as string | undefined
  const isReimbursement  = Form.useWatch('isExpenseReimbursement',   form) as boolean ?? false

  // Auto-fill accounts from org settings when fuel type selected or service checkboxes checked
  useEffect(() => {
    if (invoiceType === 'fuel' && orgImpEsp?.idpAccountCode && !form.getFieldValue('idpAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.idpAccountCode)
      if (acc) form.setFieldValue('idpAccountId', acc.id)
    }
  }, [invoiceType, orgImpEsp, accounts, form])

  useEffect(() => {
    if (hasTimbrePrens && orgImpEsp?.timbrePrensaAccountCode && !form.getFieldValue('timbrePrensaAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.timbrePrensaAccountCode)
      if (acc) form.setFieldValue('timbrePrensaAccountId', acc.id)
    }
  }, [hasTimbrePrens, orgImpEsp, accounts, form])

  useEffect(() => {
    if (hasTurismo && orgImpEsp?.turismoAccountCode && !form.getFieldValue('turismoAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.turismoAccountCode)
      if (acc) form.setFieldValue('turismoAccountId', acc.id)
    }
  }, [hasTurismo, orgImpEsp, accounts, form])

  useEffect(() => {
    if (hasBebidas && orgImpEsp?.bebidasAccountCode && !form.getFieldValue('bebidasAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.bebidasAccountCode)
      if (acc) form.setFieldValue('bebidasAccountId', acc.id)
    }
  }, [hasBebidas, orgImpEsp, accounts, form])

  useEffect(() => {
    if (hasTasaMunicipal && orgImpEsp?.tasaMunicipalAccountCode && !form.getFieldValue('tasaMunicipalAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.tasaMunicipalAccountCode)
      if (acc) form.setFieldValue('tasaMunicipalAccountId', acc.id)
    }
  }, [hasTasaMunicipal, orgImpEsp, accounts, form])

  useEffect(() => {
    if (hasBomberos && orgImpEsp?.bomberosAccountCode && !form.getFieldValue('bomberosAccountId')) {
      const acc = accounts.find(a => a.code === orgImpEsp.bomberosAccountCode)
      if (acc) form.setFieldValue('bomberosAccountId', acc.id)
    }
  }, [hasBomberos, orgImpEsp, accounts, form])

  // ── Load data ──────────────────────────────────────────────────────────────

  useEffect(() => {
    getTaxes()
      .then((res: any) => setTaxes(Array.isArray(res) ? res : (res?.data ?? [])))
      .catch(() => {})
  }, [])

  useEffect(() => {
    getAccounts({ limit: 200 })
      .then((res: any) => {
        const list: Account[] = Array.isArray(res) ? res : (res?.data ?? [])
        setAccounts(list.filter(a => a.isActive && !a.isHeader))
      })
      .catch(() => {})
  }, [])

  useEffect(() => { fetchVendors('') }, [])

  useEffect(() => {
    getOrganizationProfile()
      .then((p: any) => {
        const ie = p?.settings?.impuestosEspeciales
        if (ie) setOrgImpEsp({
          idpAccountCode:          ie.idp?.accountCode,
          timbrePrensaAccountCode: ie.timbre_prensa?.accountCode,
          turismoAccountCode:      ie.turismo?.accountCode,
          bebidasAccountCode:      ie.bebidas?.accountCode,
          bebidasRates:            ie.bebidas?.rates,
          timbrePrensaRate:        ie.timbre_prensa?.rate ?? 0.5,
          turismoRate:             ie.turismo?.rate ?? 10,
          tasaMunicipalAccountCode: ie.tasa_municipal?.accountCode,
          bomberosAccountCode:      ie.bomberos?.accountCode,
          exencionCombustible:      ie.idp?.exencion,
        })
      })
      .catch(() => null)
  }, [])

  // Pre-fill from Purchase Order when converting OC → Factura Proveedor
  useEffect(() => {
    if (!fromPO) return
    setPurchaseOrderId(fromPO.purchaseOrderId)
    if (fromPO.vendorId && fromPO.vendorName) {
      setVendors(prev => {
        if (prev.find(v => v.value === fromPO.vendorId)) return prev
        return [{ value: fromPO.vendorId, label: fromPO.vendorName }, ...prev]
      })
      form.setFieldValue('vendorId', fromPO.vendorId)
    }
    /**
     * La factura nace en la moneda de la ORDEN.
     *
     * Antes la orden no mandaba moneda ni tasa, así que una orden en dólares
     * se convertía en una factura en quetzales con los mismos números: el
     * precio en dólares con el signo del quetzal.
     */
    if (fromPO.currency) {
      form.setFieldValue('currency', fromPO.currency)
      setVendorCurrency(fromPO.currency)
      if (fromPO.currency !== 'GTQ' && Number(fromPO.exchangeRate) > 1) {
        setExchangeRate(Number(fromPO.exchangeRate))
      }
    }
    if (fromPO.items?.length) {
      setItems(fromPO.items.map(it => newLineItem({
        productId:       it.productId,
        description:     it.description,
        unit:            it.unit,
        quantity:        Number(it.quantity),
        unitPrice:       Number(it.unitPrice),
        discountPercent: Number(it.discountPercent ?? 0),
        discountAmount:  Number(it.discountAmount ?? 0) || undefined,
        taxPercent:      Number(it.taxPercent ?? 12),
        taxId:           it.taxId,
        accountId:       it.accountId,
        projectId:       it.projectId,
      })))
    }
    form.setFieldValue('invoiceDate', dayjs())
  // run once on mount when fromPO is present
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!id) return
    setLoading(true)
    getBill(id)
      .then((bill) => {
        setBillStatus(bill.status)
        setBillBalance(Number(bill.balance ?? 0))
        setBillInvoiceNumber(bill.invoiceNumber ?? '')
        form.setFieldsValue({
          vendorId:            bill.vendorId,
          invoiceType:         bill.invoiceType    ?? 'goods',
          invoiceDate:         bill.invoiceDate ? dayjs(bill.invoiceDate) : undefined,
          dueDate:             bill.dueDate    ? dayjs(bill.dueDate)    : undefined,
          paymentTerms:        bill.paymentTerms   ?? 'immediate',
          paymentTermsDays:    bill.paymentTermsDays,
          accountingDate:      bill.accountingDate ? dayjs(bill.accountingDate) : undefined,
          currency:            bill.currency       ?? 'GTQ',
          vendorInvoiceNumber: bill.vendorInvoiceNumber ?? '',
          accountId:           bill.accountId,
          // FEL
          felSerie:            bill.felSerie,
          felNumber:           bill.felNumber,
          felUuid:             bill.felUuid,
          felAuthNumber:       bill.felAuthNumber,
          felMessage:          bill.felMessage,
          felCertDate:         bill.felCertDate ? dayjs(bill.felCertDate) : undefined,
          // Reembolso
          isExpenseReimbursement:   bill.isExpenseReimbursement ?? false,
          employeeId:               bill.employeeId,
          employeePayableAccountId: bill.employeePayableAccountId,
          // IDP
          fuelType:            undefined,
          idpAccountId:        bill.idpAccountId,
          // Notes
          notes:               bill.notes,
          dimensiones: {
            centroCostoId:    bill.centroCostoId    ?? null,
            centroBeneficioId: bill.centroBeneficioId ?? null,
          } satisfies DimensionesValue,
        })
        if (bill.vendorId && bill.vendorName) {
          setVendors(prev => {
            if (prev.find(v => v.value === bill.vendorId)) return prev
            return [{ value: bill.vendorId, label: bill.vendorName }, ...prev]
          })
        }
        if (bill.vendorTaxId) setVendorNit(bill.vendorTaxId)
        const savedIsr = Number(bill.isrRetentionAmount ?? 0)
        setIsrAmount(savedIsr)
        setIsrGuardado(savedIsr)
        setIsrWasZeroOnLoad(savedIsr === 0)
        setIvaRetAmount(Number(bill.ivaRetentionAmount ?? 0))
        // Restaurar tipo de cambio si la factura es en moneda extranjera
        if (bill.currency && bill.currency !== 'GTQ') {
          setVendorCurrency(bill.currency)
          if (bill.exchangeRate && Number(bill.exchangeRate) > 1) {
            setExchangeRate(Number(bill.exchangeRate))
          }
        }
        setLoadedIsrAccountId(bill.isrRetentionAccountId ?? undefined)
        // Restaurar impuestos especiales de servicios al editar
        if (Number(bill.timbrePrensaAmount ?? 0) > 0) {
          setHasTimbrePrens(true)
          form.setFieldValue('timbrePrensaAccountId', bill.timbrePrensaAccountId)
        }
        if (Number(bill.turismoAmount ?? 0) > 0) {
          setHasTurismo(true)
          form.setFieldValue('turismoAccountId', bill.turismoAccountId)
        }
        if (Number(bill.tasaMunicipalAmount ?? 0) > 0) {
          setHasTasaMunicipal(true)
          setTasaMunicipalMonto(Number(bill.tasaMunicipalAmount))
          form.setFieldValue('tasaMunicipalAccountId', bill.tasaMunicipalAccountId)
        }
        if (Number(bill.bomberosAmount ?? 0) > 0) {
          setHasBomberos(true)
          setBomberosMontoSt(Number(bill.bomberosAmount))
          form.setFieldValue('bomberosAccountId', bill.bomberosAccountId)
        }
        if (bill.journalEntryId) {
          getJournalEntry(bill.journalEntryId)
            .then(je => setJournalEntry(je))
            .catch(() => {})
        }
        if (bill.reclassificationJournalEntryId) {
          getJournalEntry(bill.reclassificationJournalEntryId)
            .then(je => setReclasEntry(je))
            .catch(() => {})
        }
        const loadedItems: LineItem[] = (bill.items ?? []).map(it =>
          newLineItem({
            _key: it.id ?? undefined,
            productId: it.productId,
            description: it.description,
            unit: it.unit,
            quantity: Number(it.quantity),
            unitPrice: Number(it.unitPrice),
            discountPercent: Number(it.discountPercent ?? 0),
            discountAmount: Number(it.discountAmount ?? 0) || undefined,
            taxPercent: Number(it.taxPercent ?? 12),
            taxId: it.taxId,
            accountId: it.accountId,
            projectId: it.projectId,
            idpType: it.idpType,   // preservar el tipo de combustible para no perder el IDP al editar
          }),
        )
        setItems(loadedItems.length ? loadedItems : [newLineItem()])
      })
      .catch(() => message.error('No se pudo cargar la factura de proveedor'))
      .finally(() => setLoading(false))
  }, [id, form])

  // Auto-update due date cuando cambian los términos de pago o la fecha de factura.
  // getPaymentTermDays() resuelve cualquier net_N (7, 10, 25, 45...) automáticamente.
  useEffect(() => {
    if (!invoiceDate) return
    const termValue = paymentTerms as string
    if (!termValue || termValue === 'immediate') {
      form.setFieldValue('dueDate', undefined)
      return
    }
    // Resolución de días: estándar (net_7, net_30...) o custom con días
    const stdDays = getPaymentTermDays(termValue)
    const days    = stdDays !== null ? stdDays : (termValue === 'custom' ? (customDays ?? 30) : 0)
    if (days > 0) form.setFieldValue('dueDate', dayjs(invoiceDate).add(days, 'day'))
  }, [paymentTerms, invoiceDate, customDays, form])

  // Sincroniza impuesto, términos de pago y moneda del proveedor cuando cambia el vendorId
  useEffect(() => {
    if (!watchVendorId) return
    const found = vendors.find(v => v.value === watchVendorId)
    if (!found) return
    setVendorDefaultTaxId(found.defaultPurchaseTaxId)
    setVendorNit(found.taxId ?? '')

    // Auto-set moneda y tipo de cambio según el proveedor
    if (!id && found.currency) {
      form.setFieldValue('currency', found.currency)
      const isForex = found.currency !== 'GTQ'
      setVendorCurrency(found.currency)
      if (isForex) setRateDate(dayjs().format('YYYY-MM-DD'))
    }

    // Auto-fill payment terms solo en facturas nuevas.
    // PaymentTermsSelect acepta cualquier net_N (7, 10, 25, 45...) — no hay mapeo needed.
    if (!id && found.paymentTerms) {
      form.setFieldValue('paymentTerms', found.paymentTerms)
      if (found.paymentTermsDays != null) {
        form.setFieldValue('paymentTermsDays', found.paymentTermsDays)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendors, watchVendorId])

  // Resuelve el Tax de ISR configurado en el proveedor y determina la tasa inicial
  useEffect(() => {
    if (!watchVendorId || !taxes.length) { setVendorIsrTax(undefined); setIsrAppliedRate(0); return }
    const vendor = vendors.find(v => v.value === watchVendorId)
    if (vendor?.tdsEnabled && vendor.tdsTaxCode) {
      const tax = taxes.find(t => t.code === vendor.tdsTaxCode && t.isActive)
      setVendorIsrTax(tax)
      if (tax) {
        const defaultRate = tax.subtype === 'progressive' && tax.tiers?.length
          ? Math.min(...tax.tiers.map(t => t.rate))  // tasa mínima del tramo como punto de partida
          : Number(tax.rate)
        setIsrAppliedRate(defaultRate)
      }
    } else {
      setVendorIsrTax(undefined)
      setIsrAppliedRate(0)
    }
  }, [vendors, watchVendorId, taxes])

  /**
   * La retención que corresponde con los datos de ahora.
   *
   * Vive aparte del efecto porque también la usa el botón de recalcular: en
   * edición el efecto NO corre a propósito —para no pisar una retención que el
   * contador ajustó a mano—, y entonces no había forma de volver a calcularla
   * sin teclear el número.
   */
  const retencionQueCorresponde = () => {
    if (!vendorIsrTax) return 0
    const subtotal = calcTotals(items).subtotal
    return vendorIsrTax.subtype === 'progressive' && vendorIsrTax.tiers?.length
      ? calcularIsrProgresivo(subtotal, vendorIsrTax.tiers, exchangeRate)
      : Math.round(subtotal * isrAppliedRate / 100 * 100) / 100
  }

  /**
   * ¿Lo guardado coincide con lo que corresponde?
   *
   * Solo se avisa en facturas ya registradas y con impuesto progresivo: es el
   * caso de las que entraron antes de que los tramos se compararan en
   * quetzales. Se deja un centavo de margen por el redondeo de la conversión.
   */
  const desajusteIsr = Boolean(
    id && vendorIsrTax?.subtype === 'progressive' && vendorIsrTax.tiers?.length
    && Math.abs(isrAmount - retencionQueCorresponde()) > 0.01,
  )

  // Auto-calcula ISR en facturas nuevas, y en edición cuando el ISR guardado era Q 0.00
  // (caso: proveedor sin retención al crear la factura, configurado después)
  useEffect(() => {
    if (!vendorIsrTax) return
    if (id && !isrWasZeroOnLoad) return
    setIsrAmount(retencionQueCorresponde())
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, vendorIsrTax, isrAppliedRate, isrWasZeroOnLoad, exchangeRate])

  // Auto-carga el tipo de cambio desde Banguat cuando cambia la moneda o la fecha de factura
  useEffect(() => {
    if (watchCurr === 'GTQ') {
      setVendorCurrency('GTQ')
      setExchangeRate(1)
      setExchangeRateMeta(null)
      return
    }
    setVendorCurrency(watchCurr)
    const date = invoiceDate ? dayjs(invoiceDate).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD')
    setRateDate(date)
    setLoadingExchangeRate(true)
    getExchangeRateForDate(watchCurr, date)
      .then((result) => {
        const rate = result.officialRate ?? (result.rate > 0 ? 1 / result.rate : 1)
        setExchangeRate(Number(rate.toFixed(6)))
        setExchangeRateMeta({ effectiveDate: result.effectiveDate, source: result.source })
      })
      .catch(() => {
        message.warning('No se pudo cargar el tipo de cambio para la fecha seleccionada')
      })
      .finally(() => setLoadingExchangeRate(false))
  }, [watchCurr, invoiceDate])

  // ── Vendor search ──────────────────────────────────────────────────────────

  const fetchVendors = useCallback((search: string) => {
    setLoadingVendors(true)
    getVendors({ search, limit: 30 })
      .then((res: any) => {
        const list: any[] = Array.isArray(res) ? res : (res?.data ?? [])
        setVendors(prev => {
          const map = new Map(prev.map(v => [v.value, v]))
          list.forEach((v: any) => map.set(v.id, {
            value: v.id,
            // Mostrar Razón Social (SAT) como nombre principal; nombre comercial como subtítulo
            label: v.legalName ?? v.name,
            commercialName:       v.name ?? undefined,
            type:                 v.type ?? undefined,
            expenseAccountId:     v.expenseAccountId  ?? undefined,
            payableAccountId:     v.payableAccountId  ?? undefined,
            defaultPurchaseTaxId: v.defaultPurchaseTaxId ?? undefined,
            tdsEnabled:           v.tdsEnabled ?? false,
            tdsTaxCode:           v.tdsTaxCode ?? undefined,
            paymentTerms:         v.paymentTerms ?? undefined,
            paymentTermsDays:     v.paymentTermsDays ?? undefined,
            currency:             v.currency ?? undefined,
            taxId:                v.taxId ?? undefined,
          }))
          return [...map.values()]
        })
      })
      .catch(() => {})
      .finally(() => setLoadingVendors(false))
  }, [])

  const handleVendorSearch = (val: string) => {
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchVendors(val), 300)
  }

  // ── Totals ─────────────────────────────────────────────────────────────────

  const totals = calcTotals(items)

  // Tipo de combustible de una línea: la unidad si es un combustible; si no, el idpType
  // guardado (p. ej. facturas importadas con unidad "Galón" + idpType aparte).
  const fuelTypeDe = (it: LineItem): string | undefined =>
    (it.idpType && IDP_RATES[it.idpType] != null) ? it.idpType
      : (FUEL_UNITS.has(it.unit ?? '') ? it.unit : undefined)

  // Exención temporal de combustibles (Dto. 22-2026 y los que vengan): manda la
  // FECHA DE LA FACTURA, no la de hoy — una factura anterior sigue con su IDP.
  const exencionCombustible = (() => {
    const ex = orgImpEsp?.exencionCombustible
    if (!ex?.activa || invoiceType !== 'fuel') return null
    const fecha = (invoiceDate ? dayjs(invoiceDate) : dayjs()).format('YYYY-MM-DD')
    if (ex.desde && fecha < ex.desde) return null
    if (ex.hasta && fecha > ex.hasta) return null
    return ex
  })()

  // IDP calculation: por línea, según el tipo de combustible
  const idpAmount = exencionCombustible ? 0 : invoiceType === 'fuel'
    ? Math.round(items.reduce((sum, it) => {
        const ft = fuelTypeDe(it)
        const rate = ft ? (IDP_RATES[ft] ?? 0) : 0
        return sum + Number(it.quantity || 0) * rate
      }, 0) * 100) / 100
    : 0

  // For special invoices, IVA retention = taxAmount (buyer retains it)
  const ivaRetForSpecial = invoiceType === 'special' ? totals.taxAmount : ivaRetAmount
  const totalRetention   = isrAmount + (invoiceType === 'special' ? ivaRetForSpecial : ivaRetAmount)

  // Impuestos especiales de servicios
  const timbrePrensaRate = orgImpEsp?.timbrePrensaRate ?? 0.5
  const turismoRate      = orgImpEsp?.turismoRate ?? 10
  const timbrePrensaAmount = (invoiceType === 'services' && hasTimbrePrens)
    ? Math.round(totals.subtotal * (timbrePrensaRate / 100) * 100) / 100 : 0
  const turismoAmount = (invoiceType === 'services' && hasTurismo)
    ? Math.round(totals.subtotal * (turismoRate / 100) * 100) / 100 : 0

  // Bebidas alcohólicas (Dto. 21-2004) — base sin IVA × tasa; se suma al total (no forma base del IVA)
  const bebidasRates = { ...DEFAULT_BEBIDAS_RATES, ...(orgImpEsp?.bebidasRates ?? {}) }
  const bebidasRate  = bebidasTipo ? (bebidasRates[bebidasTipo] ?? 0) : 0
  // Base sin IVA de las LÍNEAS marcadas con el impuesto (no va sobre toda la factura)
  const bebidasBaseLineas = Math.round(bebidasLineas.reduce((sum, idx) => {
    const it = items[idx]
    if (!it) return sum
    const gross = Number(it.quantity || 0) * Number(it.unitPrice || 0) * (1 - Number(it.discountPercent || 0) / 100)
    const base  = (it.taxInclusive ?? true) && Number(it.taxPercent || 0) > 0
      ? gross / (1 + Number(it.taxPercent) / 100) : gross
    return sum + base
  }, 0) * 100) / 100
  const bebidasBaseAuto = bebidasLineas.length > 0 ? bebidasBaseLineas : totals.subtotal
  const bebidasCalc  = (invoiceType === 'goods' && hasBebidas && bebidasTipo)
    ? Math.round((bebidasBase ?? bebidasBaseAuto) * (bebidasRate / 100) * 100) / 100 : 0
  const bebidasAmount = (invoiceType === 'goods' && hasBebidas) ? (bebidasMonto ?? bebidasCalc) : 0

  // Tasa Municipal / Bomberos — monto fijo ingresado o pre-cargado del DTE
  const tasaMunicipalAmount = hasTasaMunicipal ? Math.round((tasaMunicipalMonto ?? 0) * 100) / 100 : 0
  const bomberosAmount      = hasBomberos      ? Math.round((bomberosMontoSt    ?? 0) * 100) / 100 : 0

  // IDP se suma al gross porque el precio SAT ("P. Unitario con IVA") no lo incluye
  const netPayable = Math.round((totals.total + idpAmount + timbrePrensaAmount + turismoAmount + bebidasAmount + tasaMunicipalAmount + bomberosAmount - totalRetention) * 100) / 100

  // ── Account options ────────────────────────────────────────────────────────

  const allAccounts = accounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))

  // ── Save ───────────────────────────────────────────────────────────────────

  const buildDto = (status: string) => {
    const vals = form.getFieldsValue()
    const dim = vals.dimensiones as DimensionesValue | undefined
    const lineItems = items.map(it => ({
      productId: it.productId,
      description: it.description,
      unit: it.unit,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      discountPercent: it.discountPercent,
      discountAmount:  it.discountAmount || undefined,
      taxPercent: it.taxPercent,
      taxInclusive: it.taxInclusive ?? true,
      taxId: it.taxId,
      accountId: it.accountId,
      projectId: it.projectId,
      // Tipo de combustible para IDP: la unidad si es combustible, si no el idpType guardado
      idpType: fuelTypeDe(it),
    }))
    const isReim = vals.isExpenseReimbursement ?? false
    return {
      vendorId:            vals.vendorId,
      invoiceDate:         vals.invoiceDate ? vals.invoiceDate.format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'),
      accountingDate:      vals.accountingDate ? vals.accountingDate.format('YYYY-MM-DD') : undefined,
      dueDate:             vals.dueDate ? vals.dueDate.format('YYYY-MM-DD') : undefined,
      currency:            vals.currency ?? 'GTQ',
      exchangeRate:        vendorCurrency !== 'GTQ' ? exchangeRate : 1,
      invoiceType:         vals.invoiceType ?? 'goods',
      paymentTerms:        vals.paymentTerms ?? 'immediate',
      paymentTermsDays:    vals.paymentTerms === 'custom' ? vals.paymentTermsDays : undefined,
      vendorInvoiceNumber: vals.vendorInvoiceNumber || undefined,
      accountId:           vals.accountId,
      // FEL
      felSerie:            vals.felSerie   || undefined,
      felNumber:           vals.felNumber  || undefined,
      felUuid:             vals.felUuid    || undefined,
      felAuthNumber:       vals.felAuthNumber || undefined,
      felMessage:          vals.felMessage   || undefined,
      felCertDate:         vals.felCertDate ? vals.felCertDate.toISOString() : undefined,
      // Retenciones
      isrRetentionAmount:    isrAmount,
      ivaRetentionAmount:    invoiceType === 'special' ? totals.taxAmount : ivaRetAmount,
      isrRetentionAccountId: vendorIsrTax?.retentionAccountId ?? vendorIsrTax?.purchaseAccountId ?? loadedIsrAccountId,
      // Reembolso
      isExpenseReimbursement:   isReim,
      employeeId:               isReim ? vals.employeeId : undefined,
      employeeName:             isReim ? vendors.find(e => e.value === vals.employeeId && e.type === 'employee')?.label : undefined,
      employeePayableAccountId: isReim ? vals.employeePayableAccountId : undefined,
      // IDP
      idpAmount:           idpAmount,
      idpAccountId:        vals.invoiceType === 'fuel' ? vals.idpAccountId : undefined,
      // Impuestos especiales servicios
      timbrePrensaAmount:     timbrePrensaAmount || undefined,
      timbrePrensaAccountId:  (invoiceType === 'services' && hasTimbrePrens) ? vals.timbrePrensaAccountId : undefined,
      turismoAmount:          turismoAmount || undefined,
      turismoAccountId:       (invoiceType === 'services' && hasTurismo) ? vals.turismoAccountId : undefined,
      // Bebidas alcohólicas (Dto. 21-2004)
      bebidasAmount:          (invoiceType === 'goods' && hasBebidas) ? (bebidasAmount || undefined) : undefined,
      bebidasTipo:            (invoiceType === 'goods' && hasBebidas && bebidasAmount) ? (bebidasTipo || undefined) : undefined,
      bebidasAccountId:       (invoiceType === 'goods' && hasBebidas && bebidasAmount) ? vals.bebidasAccountId : undefined,
      tasaMunicipalAmount:    hasTasaMunicipal ? (tasaMunicipalAmount || undefined) : undefined,
      tasaMunicipalAccountId: hasTasaMunicipal ? vals.tasaMunicipalAccountId : undefined,
      bomberosAmount:         hasBomberos ? (bomberosAmount || undefined) : undefined,
      bomberosAccountId:      hasBomberos ? vals.bomberosAccountId : undefined,
      status,
      notes: vals.notes,
      items: lineItems,
      purchaseOrderId:    purchaseOrderId ?? undefined,
      centroCostoId:      dim?.centroCostoId    || undefined,
      centroBeneficioId:  dim?.centroBeneficioId || undefined,
    }
  }

  /** Guarda como borrador — sin generar póliza contable */
  const handleSaveDraft = async () => {
    try { await form.validateFields(['vendorId', 'invoiceDate']) } catch { return }
    setSaving(true)
    try {
      const dto = buildDto('draft')
      const result: any = id ? await updateBill(id, dto as any) : await createBill(dto as any)
      message.success('Guardado como borrador')
      navigate(fromVendorId ? `/compras/proveedores/${fromVendorId}` : `/compras/facturas/${result.id}`)
    } catch (err: any) {
      message.error(getApiError(err, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }

  /** Guarda y abre — genera la póliza contable automáticamente en un solo paso */
  const handleSaveAndOpen = async () => {
    try { await form.validateFields(['vendorId', 'invoiceDate']) } catch { return }
    setApproving(true)
    try {
      // Paso 1: guardar / crear
      const dto = buildDto('draft')
      const result: any = id ? await updateBill(id, dto as any) : await createBill(dto as any)
      const invoiceId = result.id ?? id
      // Paso 2: aprobar → genera póliza contable (CxP + IVA CF + retenciones)
      await approveBill(invoiceId)
      message.success('Factura abierta — póliza contable generada')
      navigate(fromVendorId ? `/compras/proveedores/${fromVendorId}` : `/compras/facturas/${invoiceId}`)
    } catch (err: any) {
      message.error(getApiError(err, 'No se pudo abrir la factura'))
    } finally {
      setApproving(false)
    }
  }

  const handleApprove = handleSaveAndOpen   // alias — usado por flujos internos existentes

  const handleRegenerate = async () => {
    if (!id) return
    setRegenerating(true)
    try {
      /**
       * Regenerar lee la factura de la base, no la pantalla. Si la retención
       * en pantalla no es la guardada —porque se acaba de recalcular—, hay que
       * guardarla antes o la póliza sale otra vez con el número viejo.
       *
       * En una factura pagada no se puede guardar, así que ahí se avisa en vez
       * de regenerar en falso.
       */
      const sinGuardar = Math.abs(isrAmount - isrGuardado) > 0.001
      if (sinGuardar) {
        if (['open', 'partial', 'overdue'].includes(billStatus)) {
          await updateBill(id, buildDto(billStatus) as any)
          setIsrGuardado(isrAmount)
        } else {
          message.warning(
            'La retención en pantalla no está guardada y esta factura no se puede editar en su estado actual. ' +
            'Anula el pago para poder corregirla.',
            8,
          )
          return
        }
      }

      const updated = await regenerateBillJournalEntry(id)
      if (updated.journalEntryId) {
        const je = await getJournalEntry(updated.journalEntryId)
        setJournalEntry(je)
      }
      if (updated.reclassificationJournalEntryId) {
        const rje = await getJournalEntry(updated.reclassificationJournalEntryId)
        setReclasEntry(rje)
      } else {
        setReclasEntry(null)
      }
      message.success('Póliza contable regenerada')
    } catch (err) {
      message.error(mensajeDeError(err, 'No se pudo regenerar. Intente de nuevo.'))
    } finally {
      setRegenerating(false)
    }
  }

  /** Guarda todos los cambios de una factura ya abierta y regenera su póliza */
  const handleSaveAndRegenerate = async () => {
    if (!id) return
    try { await form.validateFields(['vendorId', 'invoiceDate']) } catch { return }
    setSaving(true)
    try {
      const dto = buildDto(billStatus)
      await updateBill(id, dto as any)
      setIsrGuardado(isrAmount)
      const updated = await regenerateBillJournalEntry(id)
      if (updated.journalEntryId) {
        const je = await getJournalEntry(updated.journalEntryId)
        setJournalEntry(je)
      }
      if (updated.reclassificationJournalEntryId) {
        const rje = await getJournalEntry(updated.reclassificationJournalEntryId)
        setReclasEntry(rje)
      } else {
        setReclasEntry(null)
      }
      message.success('Factura actualizada y póliza regenerada')
      navigate(fromVendorId ? `/compras/proveedores/${fromVendorId}` : `/compras/facturas/${id}`)
    } catch (err: any) {
      message.error(getApiError(err, 'No se pudo actualizar'))
    } finally {
      setSaving(false)
    }
  }

  const canApprove  = !!id && ['draft', 'pending_approval'].includes(billStatus)
  const canPayBill  = !!id && ['open', 'partial', 'overdue'].includes(billStatus) && billBalance > 0

  const openAnticipoModal = async () => {
    if (!watchVendorId) return
    setSelectedAdvId(undefined)
    setAntAmount(0)
    setLoadingAdv(true)
    setAntModal(true)
    try {
      const res = await getVendorAdvances({ vendorId: watchVendorId, status: 'open', limit: 50 })
      const partials = await getVendorAdvances({ vendorId: watchVendorId, status: 'partial', limit: 50 })
      setAdvances([...(res.data ?? []), ...(partials.data ?? [])])
    } catch (e) { message.error(mensajeDeError(e, 'No se pudieron cargar los anticipos')) }
    finally { setLoadingAdv(false) }
  }

  const handleApplyAnticipo = async () => {
    if (!selectedAdvId || !id) return
    setApplyingAdv(true)
    try {
      await applyVendorAdvanceToBill(selectedAdvId, id, antAmount || undefined)
      message.success('Anticipo aplicado correctamente — póliza contable generada')
      setAntModal(false)
      // Reload bill to reflect new balance/status
      const updated = await getBill(id)
      setBillStatus(updated.status)
      setBillBalance(Number(updated.balance ?? 0))
    } catch (e: any) {
      message.error(getApiError(e, 'No se pudo aplicar el anticipo'))
    } finally { setApplyingAdv(false) }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
      <Spin size="large" />
    </div>
  )

  return (
    <div style={{ padding: 24, background: colors.neutralSoft, minHeight: '100vh' }}>
      <Breadcrumb
        style={{ marginBottom: 16 }}
        items={[
          { title: <Link to="/"><HomeOutlined /></Link> },
          { title: <Link to="/compras/facturas">Facturas Proveedor</Link> },
          { title: id ? 'Editar' : 'Nueva Factura Proveedor' },
        ]}
      />

      {fromPO && (
        <Alert
          type="info"
          icon={<SwapOutlined />}
          showIcon
          message="Factura creada desde Orden de Compra"
          description={`Proveedor, líneas e importes copiados de la OC. Completa los datos FEL y guarda.`}
          style={{ marginBottom: 16 }}
          closable
        />
      )}

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>

        {/* ── LEFT COLUMN ─────────────────────────────────────────────────── */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* ── Encabezado unificado: datos generales + FEL ─────────────────── */}
          <Card title={<span style={{ color: colors.action, fontWeight: 600 }}>
            {id ? 'Editar Factura Proveedor' : 'Nueva Factura Proveedor'}
          </span>}>
            <Form form={form} layout="vertical" size="small" initialValues={{ currency: 'GTQ', invoiceType: 'goods', paymentTerms: 'immediate', accountingDate: dayjs() }}>

              {/* Fila 1: NIT | Proveedor | Términos de pago | Tipo de factura */}
              <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr 220px 180px', gap: '0 12px' }}>
                <Form.Item label="NIT" style={{ marginBottom: 8 }}>
                  <Input value={vendorNit} onChange={e => setVendorNit(e.target.value)} placeholder="1234567-8" />
                </Form.Item>

                <Form.Item name="vendorId" label="Proveedor / Empleado" rules={[{ required: true, message: 'Seleccione un proveedor' }]} style={{ marginBottom: 8 }}>
                  <Select
                    showSearch
                    placeholder="Buscar por Razón Social o nombre comercial…"
                    filterOption={false}
                    loading={loadingVendors}
                    onSearch={handleVendorSearch}
                    notFoundContent={loadingVendors ? 'Buscando…' : 'Sin resultados'}
                    optionRender={(opt) => {
                      const v = vendors.find(x => x.value === opt.value)
                      return (
                        <div style={{ lineHeight: 1.3, padding: '2px 0' }}>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{opt.label}</div>
                          {v?.commercialName && v.commercialName !== opt.label?.toString() && (
                            <div style={{ fontSize: 11, color: colors.muted }}>{v.commercialName}</div>
                          )}
                        </div>
                      )
                    }}
                    options={vendors.map(v => ({ value: v.value, label: v.label }))}
                  />
                </Form.Item>

                <Form.Item name="paymentTerms" label="Términos de pago" style={{ marginBottom: 8 }}>
                  <PaymentTermsSelect size="small" />
                </Form.Item>

                <Form.Item name="invoiceType" label="Tipo de factura" rules={[{ required: true }]} style={{ marginBottom: 8 }}>
                  <Select options={BILL_TYPES} />
                </Form.Item>
              </div>

              {/* Checkboxes de impuestos especiales — fila ancha separada del grid */}
              {invoiceType === 'services' && (
                <div style={{ display: 'flex', gap: 16, marginBottom: 8, flexWrap: 'wrap' }}>
                  <Checkbox checked={hasTimbrePrens} onChange={e => setHasTimbrePrens(e.target.checked)}>
                    <span style={{ fontSize: 12 }}>Timbre de Prensa</span>
                  </Checkbox>
                  <Checkbox checked={hasTurismo} onChange={e => setHasTurismo(e.target.checked)}>
                    <span style={{ fontSize: 12 }}>Turismo INGUAT</span>
                  </Checkbox>
                  <Checkbox checked={hasTasaMunicipal} onChange={e => setHasTasaMunicipal(e.target.checked)}>
                    <span style={{ fontSize: 12 }}>Tasa Municipal</span>
                  </Checkbox>
                  <Checkbox checked={hasBomberos} onChange={e => setHasBomberos(e.target.checked)}>
                    <span style={{ fontSize: 12 }}>Bomberos (Dto. 112-97)</span>
                  </Checkbox>
                </div>
              )}
              {invoiceType === 'goods' && (
                <div style={{ display: 'flex', gap: 16, marginBottom: 8 }}>
                  <Checkbox checked={hasBebidas} onChange={e => setHasBebidas(e.target.checked)}>
                    <span style={{ fontSize: 12 }}>Bebidas Alcohólicas (Dto. 21-2004)</span>
                  </Checkbox>
                </div>
              )}

              {/* Tipo de cambio — visible solo cuando la moneda del proveedor no es GTQ */}
              {vendorCurrency !== 'GTQ' && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '6px 12px', marginBottom: 12,
                  background: colors.actionSoft, borderRadius: 6,
                  border: `1px solid ${colors.borderStrong}`,
                }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: colors.inkSoft, whiteSpace: 'nowrap' }}>
                    1 {vendorCurrency} =
                  </span>
                  {editingRate ? (
                    <InputNumber
                      value={exchangeRate}
                      precision={6}
                      min={0.000001}
                      step={0.01}
                      style={{ width: 130 }}
                      autoFocus
                      onChange={v => setExchangeRate(v ?? 1)}
                      onBlur={() => setEditingRate(false)}
                      onPressEnter={() => setEditingRate(false)}
                      addonAfter="GTQ"
                    />
                  ) : (
                    <span style={{ fontSize: 13, fontWeight: 700, color: colors.inkSoft, fontVariantNumeric: 'tabular-nums' }}>
                      {loadingExchangeRate ? '...' : exchangeRate.toFixed(6)} GTQ
                    </span>
                  )}
                  <Button
                    size="small" type="text" icon={<EditOutlined />}
                    onClick={() => setEditingRate(!editingRate)}
                    title="Editar tipo de cambio manualmente"
                    style={{ color: colors.inkSoft }}
                    disabled={loadingExchangeRate}
                  />
                  <span style={{ fontSize: 11, color: colors.muted2, marginLeft: 4 }}>
                    {loadingExchangeRate
                      ? 'Consultando Banguat...'
                      : exchangeRateMeta
                        ? `Tasa del ${dayjs(exchangeRateMeta.effectiveDate).format('DD/MM/YYYY')} (${exchangeRateMeta.source})`
                        : `Vigente al ${rateDate}`}
                  </span>
                </div>
              )}

              {/* Fila 2: Fecha | Serie | Número SAT | Moneda */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0 12px' }}>
                <Form.Item name="invoiceDate" label="Fecha de factura" rules={[{ required: true, message: 'Ingrese la fecha' }]}>
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                </Form.Item>
                <Form.Item name="felSerie" label="Serie FEL">
                  <Input placeholder="A" />
                </Form.Item>
                <Form.Item name="felNumber" label="Número SAT">
                  <Input placeholder="00001" />
                </Form.Item>
                <Form.Item name="currency" label="Moneda">
                  <Select options={[
                    { value: 'GTQ', label: 'GTQ — Quetzal' },
                    { value: 'USD', label: 'USD — Dólar' },
                  ]} />
                </Form.Item>
              </div>

              {/* Fila 3: Autorización SAT | Fecha vencimiento | Fecha contabilización | División | Centro de Costo */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 1fr 1fr', gap: '0 12px' }}>
                <Form.Item name="felAuthNumber" label="Autorización SAT">
                  <Input placeholder="Número de autorización SAT" />
                </Form.Item>
                <Form.Item name="dueDate" label="Fecha de vencimiento">
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                </Form.Item>
                <Form.Item
                  name="accountingDate"
                  label={
                    <span>
                      Fecha de contabilización
                      <span style={{ fontSize: 10, color: colors.muted, marginLeft: 4, fontWeight: 400 }}>
                        (período contable)
                      </span>
                    </span>
                  }
                  tooltip="Fecha en que se registra en libros contables. Puede diferir de la fecha de factura cuando se recibe en un período distinto."
                >
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                </Form.Item>
                <Form.Item name="dimensiones" style={{ marginBottom: 0, gridColumn: 'span 2' }}>
                  <SelectorDimensionesAnaliticas layout="form" />
                </Form.Item>
              </div>

            </Form>
          </Card>

          {/* Checkbox Reembolso de Gastos */}
          <Card styles={{ body: { padding: '12px 16px' } }}>
            <Form form={form} layout="vertical" size="small">
              <Form.Item name="isExpenseReimbursement" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>
                  <span style={{ fontWeight: 600, color: colors.action }}>
                    <TeamOutlined style={{ marginRight: 6 }} />
                    Reembolso de gastos
                  </span>
                  <span style={{ fontSize: 12, color: colors.muted, marginLeft: 8 }}>
                    — la deuda se traslada al empleado mediante un asiento de reclasificación
                  </span>
                </Checkbox>
              </Form.Item>
            </Form>
          </Card>

          {/* Sección de empleado — visible solo si el checkbox está activo */}
          {isReimbursement && (
            <Card
              title={<span style={{ color: colors.accent, fontWeight: 600 }}><TeamOutlined style={{ marginRight: 6 }} />Datos del Empleado</span>}
              style={{ border: '1px solid rgba(10,10,10,0.08)' }}
            >
              <Form form={form} layout="vertical" size="small">
                <Form.Item name="employeePayableAccountId" hidden><Input /></Form.Item>
                <Form.Item name="employeeId" label="Empleado" rules={[{ required: true, message: 'Seleccione el empleado' }]}>
                  <Select
                    showSearch
                    placeholder="Buscar empleado…"
                    filterOption={(v, opt) => String(opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                    options={vendors.filter(v => v.type === 'employee')}
                    notFoundContent="Sin empleados — registre empleados en Proveedores"
                    onChange={(v) => {
                      const emp = vendors.find(e => e.value === v && e.type === 'employee')
                      // Cuenta puente del empleado = payableAccountId configurado en el empleado
                      // (NO expenseAccountId — esa es la cuenta transitoria de pasivo del empleado)
                      const acctId = emp?.payableAccountId ?? emp?.expenseAccountId
                      if (acctId) {
                        form.setFieldValue('employeePayableAccountId', acctId)
                      }
                    }}
                  />
                </Form.Item>
                <div style={{ padding: '8px 12px', background: colors.neutralSoft, borderRadius: 8, fontSize: 12, color: colors.muted }}>
                  Al aprobar se generan <strong>dos asientos</strong>: (1) Dr Gasto / Cr CxP Proveedor — para el Libro de Compras; (2) Dr CxP Proveedor / Cr Cuenta Transitoria Empleado — reclasificación interna.
                </div>
              </Form>
            </Card>
          )}

          {/* Line items + Retenciones & Neto a Pagar */}
          <Card title="Líneas de Factura" styles={{ body: { padding: '12px 16px' } }}>
            <LineItemsEditor items={items} taxes={taxes} onChange={setItems} docType="bill" vendorDefaultTaxId={vendorDefaultTaxId} currency={watchCurr} />

            {/* ── Retenciones & Neto a Pagar ─────────────────────────────── */}
            <div style={{ borderTop: '1px solid rgba(10,10,10,0.08)', marginTop: 16, paddingTop: 16 }}>
              <div style={{ maxWidth: 560, marginLeft: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>

                {/* ISR — con info del proveedor si está configurado */}
                {vendorIsrTax ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <Space size={6} style={{ marginBottom: 2 }}>
                        <Etiqueta color={colors.muted} style={{ margin: 0, fontSize: 11 }}>{vendorIsrTax.code}</Etiqueta>
                        <Text style={{ fontSize: 12, color: colors.ink, fontWeight: 500 }}>{vendorIsrTax.name}</Text>
                      </Space>
                      {desajusteIsr && (
                        <Text style={{ fontSize: 11, color: colors.danger, display: 'block', marginTop: 2 }}>
                          ⚠ Debería ser {fmt(retencionQueCorresponde())} — usa el botón de recalcular
                        </Text>
                      )}
                      {/*
                        * Los tramos del ISR están en quetzales, así que la base
                        * que se compara contra ellos es la convertida. Decía
                        * «Base Q 5,000.00» en una factura en dólares: el número
                        * era de dólares y la Q, de adorno.
                        */}
                      {vendorIsrTax.subtype === 'progressive' && vendorIsrTax.tiers?.length ? (
                        <Text style={{ fontSize: 11, color: colors.muted2, display: 'block', marginTop: 2 }}>
                          Progresivo — Base Q {fmt(totals.subtotal * exchangeRate)}
                          {watchCurr !== 'GTQ' && ` (${watchCurr} ${fmt(totals.subtotal)} × ${exchangeRate})`}
                        </Text>
                      ) : (
                        <Text style={{ fontSize: 11, color: colors.muted2, display: 'block', marginTop: 2 }}>
                          Base {watchCurr} {fmt(totals.subtotal)} × {isrAppliedRate}%
                        </Text>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Text style={{ fontSize: 13, color: colors.ink, fontWeight: 600 }}>−</Text>
                      {editingIsr ? (
                        <>
                          <InputNumber
                            size="small" min={0} step={0.01} prefix={watchCurr === 'GTQ' ? 'Q' : watchCurr} precision={2}
                            value={isrAmount} onChange={(v) => setIsrAmount(v ?? 0)}
                            style={{ width: 120 }}
                            formatter={v => { const p = `${v ?? ''}`.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.') }}
                            parser={v => parseFloat((v ?? '').replace(/,/g, '')) || 0}
                          />
                          <Button size="small" type="text" icon={<CheckOutlined />} onClick={() => setEditingIsr(false)} style={{ color: colors.success }} />
                        </>
                      ) : (
                        <>
                          <Text style={{ fontSize: 14, fontWeight: 700, color: colors.ink, fontVariantNumeric: 'tabular-nums', minWidth: 80, textAlign: 'right' }}>
                            {watchCurr === 'GTQ' ? 'Q' : watchCurr} {fmt(isrAmount)}
                          </Text>
                          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditingIsr(true)} style={{ color: colors.muted2 }} />
                          {/*
                            * Recalcular a mano, para las facturas ya registradas.
                            * En edición el cálculo automático no corre —protege la
                            * retención que el contador ajustó—, así que sin esto la
                            * única forma de corregir una factura vieja era teclear
                            * el número.
                            */}
                          {id && (
                            <Tooltip title={`Recalcular con los datos de ahora: ${fmt(retencionQueCorresponde())}`}>
                              <Button
                                size="small" type="text" icon={<ReloadOutlined />}
                                onClick={() => setIsrAmount(retencionQueCorresponde())}
                                style={{ color: desajusteIsr ? colors.danger : colors.muted2 }}
                              />
                            </Tooltip>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.muted }}>Retención ISR</Text>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Text style={{ color: colors.muted }}>−</Text>
                      {editingIsr ? (
                        <>
                          <InputNumber
                            size="small" min={0} step={0.01} prefix={watchCurr === 'GTQ' ? 'Q' : watchCurr} precision={2}
                            value={isrAmount} onChange={(v) => setIsrAmount(v ?? 0)}
                            style={{ width: 120 }}
                            formatter={v => { const p = `${v ?? ''}`.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.') }}
                            parser={v => parseFloat((v ?? '').replace(/,/g, '')) || 0}
                          />
                          <Button size="small" type="text" icon={<CheckOutlined />} onClick={() => setEditingIsr(false)} style={{ color: colors.success }} />
                        </>
                      ) : (
                        <>
                          <Text style={{ fontSize: 14, fontWeight: 700, color: colors.muted, fontVariantNumeric: 'tabular-nums', minWidth: 80, textAlign: 'right' }}>
                            {watchCurr === 'GTQ' ? 'Q' : watchCurr} {fmt(isrAmount)}
                          </Text>
                          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditingIsr(true)} style={{ color: colors.muted2 }} />
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* IVA Retention */}
                {invoiceType === 'special' ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <Text style={{ fontSize: 12, color: colors.danger, fontWeight: 500 }}>IVA Retenido — Factura Especial</Text>
                      <Text style={{ fontSize: 11, color: colors.muted2, display: 'block' }}>El comprador retiene el 100% del IVA</Text>
                    </div>
                    <Text style={{ fontSize: 13, color: colors.danger, fontWeight: 600 }}>− {simboloDoc} {fmt(totals.taxAmount)}</Text>
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.muted }}>Retención IVA</Text>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Text style={{ color: colors.muted }}>−</Text>
                      {editingIvaRet ? (
                        <>
                          <InputNumber
                            size="small" min={0} step={0.01} prefix="Q" precision={2}
                            value={ivaRetAmount} onChange={(v) => setIvaRetAmount(v ?? 0)}
                            style={{ width: 120 }}
                            formatter={v => { const p = `${v ?? ''}`.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.') }}
                            parser={v => parseFloat((v ?? '').replace(/,/g, '')) || 0}
                          />
                          <Button size="small" type="text" icon={<CheckOutlined />} onClick={() => setEditingIvaRet(false)} style={{ color: colors.success }} />
                        </>
                      ) : (
                        <>
                          <Text style={{ fontSize: 14, fontWeight: 700, color: colors.muted, fontVariantNumeric: 'tabular-nums', minWidth: 80, textAlign: 'right' }}>
                            {simboloDoc} {fmt(ivaRetAmount)}
                          </Text>
                          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditingIvaRet(true)} style={{ color: colors.muted2 }} />
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Exenta: se dice por qué, en vez de dejar el renglón del IDP vacío */}
                {exencionCombustible && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.ink }}>
                      IDP Combustible
                      <Etiqueta color="warning" style={{ fontSize: 10, marginLeft: 6 }}>
                        Exento · {exencionCombustible.decreto ?? 'disposición temporal'}
                      </Etiqueta>
                    </Text>
                    <Text style={{ fontSize: 13, color: colors.ink, fontWeight: 600 }}>Q 0.00</Text>
                  </div>
                )}

                {/* IDP row (combustible) */}
                {idpAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.accent }}>IDP Combustible</Text>
                    <Text style={{ fontSize: 13, color: colors.accent, fontWeight: 600 }}>+ {simboloDoc} {fmt(idpAmount)}</Text>
                  </div>
                )}

                {tasaMunicipalAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.ink }}>Tasa Municipal</Text>
                    <Text style={{ fontSize: 13, color: colors.ink, fontWeight: 600 }}>+ {simboloDoc} {fmt(tasaMunicipalAmount)}</Text>
                  </div>
                )}
                {bomberosAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 12, color: colors.ink }}>Bomberos (Dto. 112-97)</Text>
                    <Text style={{ fontSize: 13, color: colors.ink, fontWeight: 600 }}>+ {simboloDoc} {fmt(bomberosAmount)}</Text>
                  </div>
                )}

                {/* Equivalente GTQ — cuando la factura es en moneda extranjera */}
                {vendorCurrency !== 'GTQ' && exchangeRate > 1 && (
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    background: colors.actionSoft, borderRadius: 6, padding: '6px 12px',
                    border: `1px solid ${colors.borderStrong}`,
                  }}>
                    <Text style={{ fontSize: 11, color: colors.muted }}>
                      Equivalente en GTQ ({vendorCurrency} × {exchangeRate.toFixed(6)})
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: 700, color: colors.inkSoft }}>
                      Q {fmt(Math.round(netPayable * exchangeRate * 100) / 100)}
                    </Text>
                  </div>
                )}

                {/* Neto a Pagar — cuando hay retenciones, IDP u otros impuestos adicionales */}
                {(totalRetention > 0 || idpAmount > 0 || tasaMunicipalAmount > 0 || bomberosAmount > 0) && (
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    background: colors.action, borderRadius: 8, padding: '10px 16px', marginTop: 2,
                  }}>
                    <Text style={{ fontSize: 13, fontWeight: 600, color: colors.actionSoft }}>Neto a Pagar Proveedor</Text>
                    <Text style={{ fontSize: 16, fontWeight: 800, color: colors.surface }}>
                      {watchCurr} {fmt(netPayable)}
                    </Text>
                  </div>
                )}

              </div>
            </div>
          </Card>

          {/* Póliza Contable — visible cuando la factura fue aprobada */}
          {journalEntry && (
            <Card
              title={
                <span style={{ color: colors.action, fontWeight: 600 }}>
                  Póliza Contable — {journalEntry.entryNumber}
                </span>
              }
              styles={{ body: { padding: '8px 0 0 0' } }}
              extra={
                <Space size={8}>
                  <Text style={{ fontSize: 12, color: colors.muted }}>
                    {dayjs(journalEntry.entryDate).format('DD/MM/YYYY')}
                  </Text>
                  <Etiqueta color={journalEntry.status === 'posted' ? colors.success : 'default'} style={{ margin: 0 }}>
                    {journalEntry.status === 'posted' ? 'Publicado' : journalEntry.status}
                  </Etiqueta>
                </Space>
              }
            >
              <Table<JournalEntryLine>
                dataSource={journalEntry.lines ?? []}
                rowKey="id"
                locale={{ emptyText: 'Sin líneas — verifique que el plan de cuentas tenga los códigos: 2101, 1104, 6107' }}
                size="small"
                pagination={false}
                style={{ borderRadius: 0 }}
                columns={[
                  {
                    title: 'Cuenta',
                    width: 220,
                    render: (_: any, line: JournalEntryLine) => (
                      <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
                        {line.accountCode} — {line.accountName}
                      </span>
                    ),
                  },
                  {
                    title: 'Descripción',
                    dataIndex: 'description',
                    render: (v: string) => <span style={{ fontSize: 12, color: colors.muted }}>{v || '—'}</span>,
                  },
                  {
                    title: 'Débito',
                    dataIndex: 'debit',
                    align: 'right' as const,
                    width: 120,
                    render: (v: number) => Number(v) > 0
                      ? <span style={{ fontWeight: 600, color: colors.action, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(v))}</span>
                      : <span style={{ color: colors.muted2 }}>—</span>,
                  },
                  {
                    title: 'Crédito',
                    dataIndex: 'credit',
                    align: 'right' as const,
                    width: 120,
                    render: (v: number) => Number(v) > 0
                      ? <span style={{ fontWeight: 600, color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(v))}</span>
                      : <span style={{ color: colors.muted2 }}>—</span>,
                  },
                ]}
                summary={() => (
                  <Table.Summary fixed>
                    <Table.Summary.Row style={{ background: colors.neutralSoft }}>
                      <Table.Summary.Cell index={0} colSpan={2}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: colors.muted, textTransform: 'uppercase' }}>Totales</span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={2} align="right">
                        <span style={{ fontWeight: 800, color: colors.action, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(journalEntry.totalDebit))}</span>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={3} align="right">
                        <span style={{ fontWeight: 800, color: colors.danger, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(journalEntry.totalCredit))}</span>
                      </Table.Summary.Cell>
                    </Table.Summary.Row>
                  </Table.Summary>
                )}
              />
            </Card>
          )}

          {/* Póliza de Reclasificación — solo si es reembolso aprobado */}
          {reclasEntry && (
            <Card
              title={
                <span style={{ color: colors.accent, fontWeight: 600 }}>
                  Reclasificación — {reclasEntry.entryNumber}
                </span>
              }
              styles={{ body: { padding: '8px 0 0 0' } }}
              extra={
                <Space size={8}>
                  <Text style={{ fontSize: 12, color: colors.muted }}>
                    {dayjs(reclasEntry.entryDate).format('DD/MM/YYYY')}
                  </Text>
                  <Etiqueta color={colors.muted} style={{ margin: 0 }}>CxP Proveedor → CxP Empleado</Etiqueta>
                </Space>
              }
            >
              <Table<JournalEntryLine>
                dataSource={reclasEntry.lines ?? []}
                rowKey="id"
                size="small"
                pagination={false}
                style={{ borderRadius: 0 }}
                columns={[
                  {
                    title: 'Cuenta',
                    width: 220,
                    render: (_: any, line: JournalEntryLine) => (
                      <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
                        {line.accountCode} — {line.accountName}
                      </span>
                    ),
                  },
                  { title: 'Descripción', dataIndex: 'description', render: (v: string) => <span style={{ fontSize: 12, color: colors.muted }}>{v || '—'}</span> },
                  {
                    title: 'Débito', dataIndex: 'debit', align: 'right' as const, width: 120,
                    render: (v: number) => Number(v) > 0
                      ? <span style={{ fontWeight: 600, color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(v))}</span>
                      : <span style={{ color: colors.muted2 }}>—</span>,
                  },
                  {
                    title: 'Crédito', dataIndex: 'credit', align: 'right' as const, width: 120,
                    render: (v: number) => Number(v) > 0
                      ? <span style={{ fontWeight: 600, color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(Number(v))}</span>
                      : <span style={{ color: colors.muted2 }}>—</span>,
                  },
                ]}
              />
            </Card>
          )}

          {/* Notes */}
          <Card title="Notas">
            <Form form={form} layout="vertical" size="small">
              <Form.Item name="notes">
                <Input.TextArea rows={3} placeholder="Notas internas sobre esta factura…" />
              </Form.Item>
            </Form>
          </Card>
        </div>

        {/* ── RIGHT COLUMN ────────────────────────────────────────────────── */}
        <div style={{ width: 300, display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* IDP — solo si fuel */}
          {invoiceType === 'fuel' && (
            <Card title={<span style={{ color: colors.accent, fontWeight: 600 }}>IDP — Combustible</span>}>
              <Form form={form} layout="vertical" size="small">
                <div style={{ marginBottom: 12 }}>
                  <Text style={{ fontSize: 11, color: colors.muted2, display: 'block', marginBottom: 8 }}>
                    Asigná el tipo de combustible de cada línea para calcular el IDP:
                  </Text>
                  {items.filter(it => Number(it.quantity || 0) > 0 || (it.description ?? '').trim()).map(it => {
                    const ft   = fuelTypeDe(it)
                    const rate = ft ? (IDP_RATES[ft] ?? 0) : 0
                    const amt  = Math.round(Number(it.quantity || 0) * rate * 100) / 100
                    return (
                      <div key={it._key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        <Text ellipsis style={{ flex: 1, fontSize: 12, color: colors.muted }}>{it.description || 'Línea'}</Text>
                        <Select
                          size="small" style={{ width: 120 }} placeholder="Combustible" allowClear
                          value={ft}
                          onChange={v => setItems(prev => prev.map(x => x._key === it._key ? { ...x, idpType: v } : x))}
                          options={[
                            { value: 'super',    label: 'Super' },
                            { value: 'regular',  label: 'Regular' },
                            { value: 'diesel',   label: 'Diésel' },
                            { value: 'aviacion', label: 'Aviación' },
                            { value: 'propano',  label: 'Gas Propano' },
                            { value: 'bunker',   label: 'Bunker C' },
                            { value: 'kerosina', label: 'Kerosina' },
                            { value: 'other',    label: 'Otros' },
                          ]}
                        />
                        <Text style={{ width: 72, textAlign: 'right', fontSize: 12, color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>
                          {amt > 0 ? `Q ${fmt(amt)}` : '—'}
                        </Text>
                      </div>
                    )
                  })}
                  {idpAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${colors.accentSoft}`, paddingTop: 6, marginTop: 4 }}>
                      <Text style={{ fontSize: 13, fontWeight: 700, color: colors.accent }}>Total IDP</Text>
                      <Text style={{ fontSize: 14, fontWeight: 800, color: colors.accent, fontVariantNumeric: 'tabular-nums' }}>Q {fmt(idpAmount)}</Text>
                    </div>
                  )}
                </div>
                <Form.Item name="idpAccountId" label="Cuenta IDP por acreditar">
                  <Select showSearch placeholder="Ej. 1106 — IDP por Acreditar" filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())} options={allAccounts} allowClear />
                </Form.Item>
              </Form>
            </Card>
          )}

          {/* Impuestos especiales servicios — Timbre de Prensa / Turismo */}
          {invoiceType === 'services' && (hasTimbrePrens || hasTurismo) && (
            <Card title={<span style={{ color: colors.ink, fontWeight: 600 }}>Impuestos Especiales</span>}>
              <Form form={form} layout="vertical" size="small">
                {hasTimbrePrens && (
                  <div style={{ marginBottom: hasTurismo ? 12 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={{ fontSize: 12, color: colors.muted }}>
                        Timbre de Prensa ({timbrePrensaRate}%)
                        <span style={{ color: colors.borderStrong, marginLeft: 4, fontSize: 11 }}>
                          (Q{fmt(totals.subtotal)} × {timbrePrensaRate}%)
                        </span>
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: 600, color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>
                        Q {fmt(timbrePrensaAmount)}
                      </Text>
                    </div>
                    <Form.Item name="timbrePrensaAccountId" label="Cuenta Timbre de Prensa" style={{ marginBottom: 0 }}>
                      <Select showSearch placeholder="Ej. 6108 — Timbre de Prensa"
                        filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                        options={allAccounts} allowClear />
                    </Form.Item>
                  </div>
                )}
                {hasTurismo && (
                  <div style={{ marginTop: hasTimbrePrens ? 12 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={{ fontSize: 12, color: colors.muted }}>
                        Turismo INGUAT ({turismoRate}%)
                        <span style={{ color: colors.borderStrong, marginLeft: 4, fontSize: 11 }}>
                          (Q{fmt(totals.subtotal)} × {turismoRate}%)
                        </span>
                      </Text>
                      <Text style={{ fontSize: 13, fontWeight: 600, color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>
                        Q {fmt(turismoAmount)}
                      </Text>
                    </div>
                    <Form.Item name="turismoAccountId" label="Cuenta Turismo INGUAT" style={{ marginBottom: 0 }}>
                      <Select showSearch placeholder="Ej. 6109 — Turismo INGUAT"
                        filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                        options={allAccounts} allowClear />
                    </Form.Item>
                  </div>
                )}
              </Form>
            </Card>
          )}

          {/* Tasa Municipal y Bomberos — montos fijos del DTE */}
          {invoiceType === 'services' && (hasTasaMunicipal || hasBomberos) && (
            <Card title={<span style={{ color: colors.ink, fontWeight: 600 }}>Impuestos Adicionales DTE</span>}>
              <Form form={form} layout="vertical" size="small">
                {hasTasaMunicipal && (
                  <div style={{ marginBottom: hasBomberos ? 12 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={{ fontSize: 12, color: colors.muted }}>Tasa Municipal (monto fijo del DTE)</Text>
                      <InputNumber size="small" min={0} precision={2} prefix="Q" style={{ width: 140 }}
                        value={tasaMunicipalMonto ?? 0}
                        onChange={v => setTasaMunicipalMonto(v ?? 0)} />
                    </div>
                    <Form.Item name="tasaMunicipalAccountId" label="Cuenta Tasa Municipal" style={{ marginBottom: 0 }}>
                      <Select showSearch placeholder="Ej. 6112 — Tasa Municipal (EEGSA / Energuate)"
                        filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                        options={allAccounts} allowClear />
                    </Form.Item>
                  </div>
                )}
                {hasBomberos && (
                  <div style={{ marginTop: hasTasaMunicipal ? 12 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={{ fontSize: 12, color: colors.muted }}>Bomberos (Dto. 112-97, monto fijo del DTE)</Text>
                      <InputNumber size="small" min={0} precision={2} prefix="Q" style={{ width: 140 }}
                        value={bomberosMontoSt ?? 0}
                        onChange={v => setBomberosMontoSt(v ?? 0)} />
                    </div>
                    <Form.Item name="bomberosAccountId" label="Cuenta Bomberos" style={{ marginBottom: 0 }}>
                      <Select showSearch placeholder="Ej. 6113 — Impuesto Bomberos (seguros)"
                        filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                        options={allAccounts} allowClear />
                    </Form.Item>
                  </div>
                )}
              </Form>
            </Card>
          )}

          {/* Impuesto sobre Bebidas Alcohólicas — Dto. 21-2004 */}
          {invoiceType === 'goods' && hasBebidas && (
            <Card title={<span style={{ color: colors.ink, fontWeight: 600 }}>Bebidas Alcohólicas (Dto. 21-2004)</span>}>
              <Form form={form} layout="vertical" size="small">
                <div style={{ marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, color: colors.muted, display: 'block', marginBottom: 2 }}>Líneas con el impuesto</Text>
                  <Select mode="multiple" size="small" style={{ width: '100%' }} placeholder="Todas (base = subtotal)"
                    value={bebidasLineas}
                    open={bebidasLineasOpen} onOpenChange={setBebidasLineasOpen}
                    onChange={(v: number[]) => { setBebidasLineas(v); setBebidasBase(null); setBebidasMonto(null); setBebidasLineasOpen(false) }}
                    options={items.map((it, i) => ({ value: i, label: `#${i + 1} — ${(it.description || 'Línea sin descripción').slice(0, 60)}` }))}
                    maxTagCount={2} allowClear />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                  <div>
                    <Text style={{ fontSize: 12, color: colors.muted, display: 'block', marginBottom: 2 }}>Tipo de bebida</Text>
                    <Select size="small" style={{ width: '100%' }} placeholder="Seleccionar tipo"
                      value={bebidasTipo ?? undefined}
                      onChange={v => { setBebidasTipo(v ?? null); setBebidasMonto(null) }}
                      options={BEBIDAS_TIPOS.map(b => ({ value: b.key, label: `${b.label} — ${bebidasRates[b.key] ?? b.rate}%` }))}
                      allowClear />
                  </div>
                  <div>
                    <Text style={{ fontSize: 12, color: colors.muted, display: 'block', marginBottom: 2 }}>Base imponible (sin IVA)</Text>
                    <InputNumber size="small" style={{ width: '100%' }} min={0} precision={2} prefix="Q"
                      value={bebidasBase ?? bebidasBaseAuto}
                      onChange={v => { setBebidasBase(v ?? null); setBebidasMonto(null) }} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, color: colors.muted }}>
                    Impuesto{bebidasTipo ? ` (base × ${bebidasRate}%)` : ''}
                  </Text>
                  <InputNumber size="small" min={0} precision={2} prefix="Q" style={{ width: 130 }}
                    value={bebidasAmount}
                    onChange={v => setBebidasMonto(v ?? 0)} />
                </div>
                <Form.Item name="bebidasAccountId" label="Cuenta Impuesto Bebidas Alcohólicas" style={{ marginBottom: 0 }}>
                  <Select showSearch placeholder="Ej. 6110 — Impuesto Bebidas Alcohólicas"
                    filterOption={(v, opt) => (opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                    options={allAccounts} allowClear />
                </Form.Item>
              </Form>
            </Card>
          )}

          {/* Actions */}
          <Card title="Acciones">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>

              {/* Botón 1: Guardar como borrador */}
              {(billStatus === 'draft' || billStatus === 'pending_approval' || !id) && (
                <Button
                  block icon={<SaveOutlined />} loading={saving}
                  onClick={handleSaveDraft}
                  style={{ borderColor: colors.action, color: colors.action }}
                >
                  Guardar como borrador
                </Button>
              )}

              {/* Botón 2: Guardar como abierto (guarda + genera póliza en un paso) */}
              {(billStatus === 'draft' || billStatus === 'pending_approval' || !id) && (
                <Button
                  block type="primary" icon={<CheckOutlined />} loading={approving}
                  onClick={handleSaveAndOpen}
                 
                >
                  Guardar como abierto
                </Button>
              )}
              {(billStatus === 'draft' || billStatus === 'pending_approval' || !id) && (
                <div style={{ fontSize: 11, color: colors.muted2, textAlign: 'center' }}>
                  Genera póliza contable automáticamente
                </div>
              )}

              {/* Actualizar factura abierta — guarda cambios y regenera póliza */}
              {!!id && ['open', 'partial', 'overdue'].includes(billStatus) && (
                <>
                  <Button
                    block type="primary" icon={<SaveOutlined />} loading={saving}
                    onClick={handleSaveAndRegenerate}
                  >
                    Actualizar factura
                  </Button>
                  <div style={{ fontSize: 11, color: colors.muted2, textAlign: 'center' }}>
                    Guarda todos los cambios y regenera la póliza
                  </div>
                </>
              )}

              {/* Regenerar póliza — disponible en cualquier estado activo (incluyendo paid) */}
              {!!id && !['draft', 'pending_approval', 'voided'].includes(billStatus) && (
                <Button
                  block icon={<SyncOutlined />} loading={regenerating}
                  onClick={handleRegenerate}
                  style={{ borderColor: colors.accent, color: colors.accent }}
                >
                  Regenerar póliza contable
                </Button>
              )}
              {/* Aplicar Anticipo — facturas abiertas/parciales con saldo */}
              {canPayBill && (
                <>
                  <Divider style={{ margin: '8px 0' }} />
                  <Button
                    block icon={<DollarOutlined />}
                    style={{ borderColor: colors.muted, color: colors.muted }}
                    onClick={openAnticipoModal}
                  >
                    Aplicar anticipo
                  </Button>
                </>
              )}

              {billStatus && (
                <Etiqueta color={
                  billStatus === 'paid' ? colors.success :
                  billStatus === 'voided' ? 'volcano' :
                  billStatus === 'pending_approval' ? colors.muted :
                  billStatus === 'open' ? colors.accent : 'default'
                } style={{ width: '100%', textAlign: 'center', marginTop: 4 }}>
                  Estado: {billStatus === 'pending_approval' ? 'Pendiente aprobación' : billStatus}
                </Etiqueta>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* ── Anticipo Modal ─────────────────────────────────────────────────── */}
      <Modal
        title={<><DollarOutlined style={{ color: colors.muted }} /> Aplicar anticipo — {billInvoiceNumber}</>}
        open={antModal}
        onCancel={() => setAntModal(false)}
        onOk={handleApplyAnticipo}
        okText="Aplicar anticipo"
        okButtonProps={{ loading: applyingAdv, style: { background: colors.muted, borderColor: colors.muted }, disabled: !selectedAdvId || antAmount <= 0 }}
        width={520}
      >
        {loadingAdv ? (
          <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
        ) : advances.length === 0 ? (
          <Alert
            type="info"
            showIcon
            message="Sin anticipos disponibles"
            description="Este proveedor no tiene anticipos con saldo disponible. Los anticipos se registran en el módulo de Pagos a Proveedores seleccionando 'Anticipo a proveedor'."
          />
        ) : (
          <Form layout="vertical" style={{ marginTop: 8 }}>
            <Form.Item label="Anticipo a aplicar" required>
              <Select
                placeholder="Seleccionar anticipo..."
                style={{ width: '100%' }}
                value={selectedAdvId}
                onChange={(val) => {
                  setSelectedAdvId(val)
                  const adv = advances.find(a => a.id === val)
                  if (adv) setAntAmount(Math.min(Number(adv.balance), billBalance))
                }}
                options={advances.map(a => ({
                  value: a.id,
                  label: `${a.advanceNumber} — Q ${Number(a.balance).toLocaleString('es-GT', { minimumFractionDigits: 2 })} disponible`,
                }))}
              />
            </Form.Item>
            {selectedAdvId && (() => {
              const adv = advances.find(a => a.id === selectedAdvId)!
              const maxAmt = Math.min(Number(adv.balance), billBalance)
              return (
                <>
                  <Form.Item label={`Monto a aplicar (máx Q ${maxAmt.toLocaleString('es-GT', { minimumFractionDigits: 2 })})`}>
                    <InputNumber
                      style={{ width: '100%' }}
                      value={antAmount}
                      min={0.01}
                      max={maxAmt}
                      step={0.01}
                      precision={2}
                      prefix="Q"
                      onChange={v => setAntAmount(Number(v ?? 0))}
                    />
                  </Form.Item>
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginTop: 4 }}
                    message={`Saldo pendiente factura: Q ${billBalance.toLocaleString('es-GT', { minimumFractionDigits: 2 })}`}
                    description="Póliza: Dr CxP Proveedor → Cr Anticipos a Proveedores"
                  />
                </>
              )
            })()}
          </Form>
        )}
      </Modal>
    </div>
  )
}
