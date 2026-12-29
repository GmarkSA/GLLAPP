import { useEffect, useState, useCallback, useRef } from 'react'
import {
  Input, Button, Badge, Modal, message, Select,
  Divider, InputNumber, Radio, Typography, Spin, Empty, Form, Pagination,
} from 'antd'
import {
  SearchOutlined, PlusOutlined, MinusOutlined, DeleteOutlined,
  ShoppingCartOutlined, CheckCircleOutlined,
  ArrowLeftOutlined, ReloadOutlined, PrinterOutlined, UserAddOutlined,
  SettingOutlined, BankOutlined,
} from '@ant-design/icons'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getProducts, type Product } from '../../api/inventario'
import { totalDe } from '../../api/paginacion'
import { getCustomers, createCustomer, type Customer } from '../../api/contactos'
import { createPOSVenta, getUbicacion, type Ubicacion } from '../../api/expedientes'
import { getBankAccounts, type BankAccount } from '../../api/bancos'
import { getTaxes } from '../../api/impuestos'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Text } = Typography

// ─── Types ────────────────────────────────────────────────────────────────────
interface CartItem {
  product: Product
  quantity: number
  unitPrice: number
  discount: number
  lineTotal: number
}

const CF_CUSTOMER: Customer = { id: 'consumidor-final', name: 'Consumidor Final' }

const PAYMENT_METHODS = [
  { value: 'efectivo',      label: '💵 Efectivo' },
  { value: 'tarjeta',       label: '💳 Tarjeta' },
  { value: 'transferencia', label: '🏦 Transferencia' },
  { value: 'mixto',         label: '🔀 Mixto' },
]

// ─── Bank config per POS ──────────────────────────────────────────────────────
interface POSBankConfig {
  efectivo?:      string   // bankAccountId
  tarjeta?:       string
  transferencia?: string
  mixto?:         string
}

function bankConfigKey(posId: string | null) {
  return `pos_bank_cfg_${posId ?? 'default'}`
}
function loadBankConfig(posId: string | null): POSBankConfig {
  try { return JSON.parse(localStorage.getItem(bankConfigKey(posId)) || '{}') } catch { return {} }
}
function saveBankConfig(posId: string | null, cfg: POSBankConfig) {
  localStorage.setItem(bankConfigKey(posId), JSON.stringify(cfg))
}

// ─── Bank Config Modal ────────────────────────────────────────────────────────
function BankConfigModal({ open, posId, accounts, onClose }: {
  open: boolean
  posId: string | null
  accounts: BankAccount[]
  onClose: () => void
}) {
  const [cfg, setCfg] = useState<POSBankConfig>({})

  useEffect(() => {
    if (open) setCfg(loadBankConfig(posId))
  }, [open, posId])

  const accountOptions = [
    { value: '', label: '— Sin vincular —' },
    ...accounts.map(a => ({
      value: a.id,
      label: `${a.type === 'petty_cash' ? '💵' : a.type === 'checking' ? '🏦' : a.type === 'credit_card' ? '💳' : '🏛️'} ${a.name}${a.currentBalance != null ? ` (Q ${Number(a.currentBalance).toLocaleString('es-GT', { minimumFractionDigits: 2 })})` : ''}`,
    })),
  ]

  const handleSave = () => {
    saveBankConfig(posId, cfg)
    message.success('Configuración de cuentas guardada')
    onClose()
  }

  const row = (label: string, icon: string, key: keyof POSBankConfig) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
      <div style={{ minWidth: 130, fontSize: 13 }}>{icon} {label}</div>
      <Select
        style={{ flex: 1 }} value={cfg[key] || ''} allowClear
        placeholder="Sin vincular (opcional)"
        onChange={v => setCfg(prev => ({ ...prev, [key]: v || undefined }))}
        options={accountOptions}
      />
    </div>
  )

  return (
    <Modal
      title={<><BankOutlined /> Cuentas bancarias del POS</>}
      open={open} onOk={handleSave} onCancel={onClose}
      okText="Guardar configuración" width={520}
      
    >
      <div style={{ background: colors.neutralSoft, borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: colors.inkSoft }}>
        <BankOutlined style={{ marginRight: 6 }} />
        Cada cobro registrará automáticamente un <strong>ingreso en la cuenta seleccionada</strong>.
        Si no vinculas una cuenta, la venta se procesa igual pero <strong>sin registro bancario</strong>.
      </div>
      {accounts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '20px 0', color: colors.muted2 }}>
          <BankOutlined style={{ fontSize: 32, marginBottom: 8, display: 'block' }} />
          No hay cuentas bancarias registradas en el ERP.
          <div style={{ fontSize: 12, marginTop: 4 }}>
            Crea cuentas en <strong>Bancos → Cuentas bancarias</strong>.
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 8 }}>
          {row('Efectivo / Caja', '💵', 'efectivo')}
          {row('Tarjeta', '💳', 'tarjeta')}
          {row('Transferencia', '🏦', 'transferencia')}
          {row('Pago mixto', '🔀', 'mixto')}
        </div>
      )}
    </Modal>
  )
}

// ─── Helper: extract array from any API response shape ────────────────────────
/**
 * Cuántos artículos trae cada página del catálogo.
 *
 * Antes se pedían 80 y punto: con 1,584 en el inventario, los que quedaban
 * fuera no existían para la caja a menos que el cajero supiera el nombre
 * exacto. El servidor admite hasta 500 por llamada.
 */
const POR_PAGINA = 100

function extractList(r: any): any[] {
  // After unwrap: plain array | { data: [...], total } | { items: [...] }
  if (Array.isArray(r))        return r
  if (Array.isArray(r?.data))  return r.data
  if (Array.isArray(r?.items)) return r.items
  return []
}

// ─── Quick Create Customer Modal ──────────────────────────────────────────────
function QuickCreateCustomerModal({ open, onClose, onCreated }: {
  open: boolean
  onClose: () => void
  onCreated: (c: Customer) => void
}) {
  const [form]         = Form.useForm()
  const [saving,       setSaving]       = useState(false)
  useEffect(() => { if (open) { form.resetFields() } }, [open, form])

  const handleSave = async () => {
    try {
      const v = await form.validateFields()
      setSaving(true)
      const payload: any = { name: v.name, type: 'individual', currency: 'GTQ' }
      const nit = v.taxId?.trim()
      if (nit) payload.taxId = nit
      if (v.email?.trim()) payload.email = v.email.trim()
      if (v.phone?.trim()) payload.phone = v.phone.trim()
      const newCustomer: any = await createCustomer(payload)
      message.success(`Cliente "${newCustomer.name}" creado`)
      onCreated(newCustomer)
      onClose()
    } catch (err: any) {
      const msg = err?.response?.data?.message
      message.error(Array.isArray(msg) ? msg.join(' · ') : (msg || 'Error al crear cliente'))
    } finally { setSaving(false) }
  }

  return (
    <Modal
      title={<><UserAddOutlined /> Nuevo cliente</>}
      open={open} onOk={handleSave} onCancel={onClose}
      okText="Crear cliente" width={460}
      okButtonProps={{ loading: saving, style: { background: colors.action } }}
      destroyOnClose
    >
      <div style={{ background: colors.neutralSoft, borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: colors.action }}>
        El cliente quedará registrado en el <strong>maestro de clientes del ERP</strong> y disponible para futuras ventas.
      </div>
      <Form form={form} layout="vertical" size="small">
        <Form.Item label="NIT / CUI" name="taxId">
          <Input placeholder="1234567-8 o CUI" autoFocus />
        </Form.Item>
        <Form.Item name="name" label="Nombre completo / Empresa" rules={[{ required: true, message: 'Requerido' }]}>
          <Input placeholder="Ej: Juan García / Ferretería Los Pinos" />
        </Form.Item>
        <div style={{ display: 'flex', gap: 12 }}>
          <Form.Item name="email" label="Correo electrónico" style={{ flex: 1 }}>
            <Input placeholder="correo@ejemplo.com" type="email" />
          </Form.Item>
          <Form.Item name="phone" label="Teléfono" style={{ flex: 1 }}>
            <Input placeholder="5555-1234" />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  )
}

// ─── Product Card ─────────────────────────────────────────────────────────────
function ProductCard({ product, onAdd }: { product: Product; onAdd: () => void }) {
  const stock   = Number(product.stockOnHand ?? 0)
  // Un servicio no lleva inventario: su existencia es cero porque no hay nada
  // que contar. Tratar ese cero como «sin stock» dejaba la tarjeta bloqueada y
  // ningún servicio se podía facturar desde la caja.
  // El tipo también cuenta: un servicio cargado por Excel sin la columna
  // «lleva_stock» queda con la bandera en sí, y seguiría bloqueado.
  const llevaInventario = product.isInventoriable !== false && product.itemType !== 'servicio'
  const noStock = llevaInventario && stock <= 0
  return (
    <div
      onClick={() => !noStock && onAdd()}
      style={{
        background: noStock ? colors.neutralSoft : colors.surface,
        border: `1.5px solid ${noStock ? 'rgba(10,10,10,0.08)' : 'rgba(10,10,10,0.08)'}`,
        borderRadius: 10, padding: '12px 10px',
        cursor: noStock ? 'not-allowed' : 'pointer',
        transition: 'all 0.15s', opacity: noStock ? 0.55 : 1, userSelect: 'none',
      }}
      onMouseEnter={e => { if (!noStock) (e.currentTarget as HTMLDivElement).style.borderColor = colors.action }}
      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = noStock ? 'rgba(10,10,10,0.08)' : 'rgba(10,10,10,0.08)' }}
    >
      <div style={{
        height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: noStock ? colors.neutralSoft : colors.neutralSoft, borderRadius: 8, marginBottom: 8, fontSize: 26,
      }}>
        {product.itemType === 'servicio' ? '🛠️' : '📦'}
      </div>
      {product.sku && (
        <div style={{ fontSize: 10, color: colors.muted2, fontVariantNumeric: 'tabular-nums', marginBottom: 2 }}>{product.sku}</div>
      )}
      <div style={{
        fontSize: 12, fontWeight: 600, color: colors.action, lineHeight: 1.3,
        marginBottom: 6, minHeight: 28, overflow: 'hidden', display: '-webkit-box',
        WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
      }}>
        {product.name}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: colors.action, marginBottom: 4 }}>
        Q {Number(product.salesPrice ?? 0).toFixed(2)}
      </div>
      {llevaInventario ? (
        <Badge
          count={noStock ? 'Sin stock' : `Stock: ${stock}`}
          style={{ background: noStock ? colors.danger : stock < 5 ? colors.accent : colors.success, fontSize: 10 }}
        />
      ) : (
        <Badge count="Servicio" style={{ background: colors.action, fontSize: 10 }} />
      )}
    </div>
  )
}

// ─── Cart Item Row ─────────────────────────────────────────────────────────────
function CartRow({ item, onQty, onSetQty, onRemove }: {
  item: CartItem; onQty: (d: number) => void; onSetQty: (q: number) => void; onRemove: () => void
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: `1px solid ${colors.neutralSoft}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: colors.action, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {item.product.name}
        </div>
        <div style={{ fontSize: 11, color: colors.muted }}>
          Q {Number(item.unitPrice).toFixed(2)} c/u
          {item.discount > 0 && <Etiqueta color={colors.accent} style={{ marginLeft: 4, fontSize: 10 }}>-{item.discount}%</Etiqueta>}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <Button size="small" type="text" icon={<MinusOutlined />} onClick={() => onQty(-1)} disabled={item.quantity <= 1} />
        <InputNumber
          size="small" min={1} value={item.quantity} controls={false}
          onChange={v => onSetQty(Number(v) || 1)}
          style={{ width: 44, textAlign: 'center' }}
        />
        <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => onQty(1)} />
      </div>
      <div style={{ minWidth: 65, textAlign: 'right', fontWeight: 700, fontSize: 13, color: colors.action }}>
        Q {item.lineTotal.toFixed(2)}
      </div>
      <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={onRemove} />
    </div>
  )
}

// ─── Receipt Modal ────────────────────────────────────────────────────────────
interface ReceiptData {
  invoiceNumber?: string
  felUuid?:       string
  felStatus?:     string
  felSerie?:      string
  felNumero?:     string
  felMensaje?:    string
  total:          number
  paymentMethod:  string
  subtotal?:      number
  taxAmount?:     number
  taxLabel?:      string
  customerName:   string
  items:          CartItem[]
  change?:        number
  received?:      number
}

function ReceiptModal({ open, data, onClose }: {
  open: boolean
  data: ReceiptData | null
  onClose: () => void
}) {
  if (!data) return null
  const now = new Date()
  const felOk = data.felStatus === 'certificada'
  return (
    <Modal open={open} onCancel={onClose} footer={null} width={380} title={null} styles={{ body: { padding: 0 } }}>
      <div style={{ padding: '24px 28px', fontVariantNumeric: 'tabular-nums' }}>
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <CheckCircleOutlined style={{ fontSize: 44, color: colors.success }} />
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 8 }}>¡Venta completada!</div>
          <div style={{ fontSize: 12, color: colors.muted }}>
            {now.toLocaleDateString('es-GT')} {now.toLocaleTimeString('es-GT')}
          </div>
        </div>
        <Divider style={{ margin: '8px 0' }} />
        {data.invoiceNumber && (
          <div style={{ textAlign: 'center', marginBottom: 6 }}>
            <Etiqueta color={colors.action} style={{ fontSize: 13 }}>Factura: {data.invoiceNumber}</Etiqueta>
          </div>
        )}
        {/* Estado FEL */}
        <div style={{ textAlign: 'center', marginBottom: 10 }}>
          {felOk ? (
            <div>
              <Etiqueta color={colors.success} style={{ fontSize: 11, marginBottom: 2 }}>
                ✓ FEL Certificada — SAT
              </Etiqueta>
              {data.felSerie && data.felNumero && (
                <div style={{ fontSize: 10, color: colors.success }}>
                  Serie {data.felSerie} · No. {data.felNumero}
                </div>
              )}
              {data.felUuid && (
                <div style={{ fontSize: 9, color: colors.muted, marginTop: 2 }}>
                  UUID: {data.felUuid.slice(0, 20)}…
                </div>
              )}
            </div>
          ) : data.felStatus === 'error' ? (
            <Etiqueta color={colors.accent} style={{ fontSize: 11 }}>
              ⚠ FEL pendiente — certificar desde Facturas
            </Etiqueta>
          ) : null}
        </div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>
          <Text type="secondary">Cliente: </Text><strong>{data.customerName}</strong>
        </div>
        <div style={{ background: colors.neutralSoft, borderRadius: 6, padding: '8px 10px', marginBottom: 12 }}>
          {data.items.map((item, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <span>{item.quantity}x {item.product.name}</span>
              <span>Q {item.lineTotal.toFixed(2)}</span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 13 }}>
          {/* El impuesto del ticket es el de la venta, no un 12% recalculado aquí. */}
          {Number(data.taxAmount ?? 0) > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>Subtotal</span><span>Q {Number(data.subtotal ?? 0).toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>{data.taxLabel ?? 'IVA'}</span><span>Q {Number(data.taxAmount).toFixed(2)}</span>
              </div>
            </>
          )}
          <Divider style={{ margin: '6px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16 }}>
            <span>TOTAL</span>
            <span style={{ color: colors.action }}>Q {data.total.toFixed(2)}</span>
          </div>
          {data.paymentMethod === 'efectivo' && data.received != null && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, color: colors.muted }}>
                <span>Recibido</span><span>Q {Number(data.received).toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: colors.success, fontWeight: 700 }}>
                <span>Cambio</span><span>Q {Math.max(0, data.change ?? 0).toFixed(2)}</span>
              </div>
            </>
          )}
        </div>
        <Divider style={{ margin: '12px 0' }} />
        <div style={{ display: 'flex', gap: 8 }}>
          <Button icon={<PrinterOutlined />} style={{ flex: 1 }} onClick={() => window.print()}>Imprimir</Button>
          <Button type="primary" style={{ flex: 1 }} onClick={onClose}>Nueva venta</Button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Main POS Page ────────────────────────────────────────────────────────────
export default function POSPage() {
  const navigate     = useNavigate()
  const [searchParams] = useSearchParams()
  const posId        = searchParams.get('pos')

  const [products,      setProducts]      = useState<Product[]>([])
  const [totalProds,    setTotalProds]    = useState(0)
  const [pagina,        setPagina]        = useState(1)
  const [loadingProds,  setLoadingProds]  = useState(false)
  const [search,        setSearch]        = useState('')
  const [searchAplicado, setSearchAplicado] = useState('')
  const [cart,          setCart]          = useState<CartItem[]>([])

  // ── Customer state ─────────────────────────────────────────────────────────
  const [customer,         setCustomer]         = useState<Customer>(CF_CUSTOMER)
  const [customers,        setCustomers]         = useState<Customer[]>([])
  const [custSearch,       setCustSearch]        = useState('')
  const [searchingCust,    setSearchingCust]     = useState(false)
  const [showCreateCustomer, setShowCreateCustomer] = useState(false)

  // ── POS / payment state ────────────────────────────────────────────────────
  const [posInfo,        setPosInfo]        = useState<Ubicacion | null>(null)
  const [tasaPorImpuesto, setTasaPorImpuesto] = useState<Map<string, number>>(new Map())
  const [paymentMethod,  setPaymentMethod]  = useState<string>('efectivo')
  const [receivedAmt,    setReceivedAmt]    = useState<number | null>(null)
  const [processing,     setProcessing]     = useState(false)
  const [receiptData,    setReceiptData]    = useState<any>(null)
  const [receiptOpen,    setReceiptOpen]    = useState(false)
  const [clock,          setClock]          = useState(new Date())

  // ── Banking integration state ──────────────────────────────────────────────
  const [bankAccounts,   setBankAccounts]   = useState<BankAccount[]>([])
  const [bankConfig,     setBankConfig]     = useState<POSBankConfig>(() => loadBankConfig(posId))
  const [showBankConfig, setShowBankConfig] = useState(false)

  const searchRef = useRef<any>(null)

  // Clock
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // Load POS info
  useEffect(() => {
    if (posId) getUbicacion(posId).then(setPosInfo).catch(() => {})
  }, [posId])

  // Load bank accounts (for payment configuration)
  useEffect(() => {
    getBankAccounts({ status: 'active' })
      .then(r => setBankAccounts(Array.isArray(r) ? r : []))
      .catch(() => {})
    // La tasa sale del impuesto del artículo. Antes era un 12% fijo: en
    // Pequeño Contribuyente le inventaba al cliente un IVA que no se debe.
    getTaxes()
      .then((r: any) => {
        const lista = Array.isArray(r) ? r : (r?.data ?? [])
        setTasaPorImpuesto(new Map(lista.map((t: any) => [String(t.id), Number(t.rate) || 0])))
      })
      .catch(() => {})
  }, [])

  // ── Load products ──────────────────────────────────────────────────────────
  const loadProducts = useCallback(async (q = '', p = 1) => {
    setLoadingProds(true)
    try {
      const res: any = await getProducts({ search: q || undefined, page: p, limit: POR_PAGINA })
      setProducts(extractList(res))
      setTotalProds(totalDe(res))
    } finally { setLoadingProds(false) }
  }, [])

  // Solo lo que el cajero teclea se espera; abrir la caja y cambiar de página
  // cargan de una. Meter la carga inicial en el debounce dejaba la rejilla en
  // blanco un cuarto de segundo cada vez que se abría el POS.
  useEffect(() => {
    const t = setTimeout(() => setSearchAplicado(search), 250)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => { loadProducts(searchAplicado, pagina) }, [searchAplicado, pagina, loadProducts])

  // ── Load customers (initial + search) ─────────────────────────────────────
  const loadCustomers = useCallback(async (q = '') => {
    setSearchingCust(true)
    try {
      const res = await getCustomers({ search: q || undefined, limit: 30, page: 1 })
      setCustomers(extractList(res))
    } catch {
      setCustomers([])
    } finally { setSearchingCust(false) }
  }, [])

  // Load customers on mount
  useEffect(() => { loadCustomers() }, [loadCustomers])

  // Search customers with debounce
  useEffect(() => {
    const t = setTimeout(() => loadCustomers(custSearch), 250)
    return () => clearTimeout(t)
  }, [custSearch, loadCustomers])

  // Build Select options: CF always first, then ERP customers
  const customerOptions = [
    {
      value: CF_CUSTOMER.id,
      label: '👤 Consumidor Final',
      customer: CF_CUSTOMER,
    },
    ...customers.map(c => ({
      value: c.id!,
      label: `${c.name}${c.taxId && c.taxId !== 'CF' ? ` — NIT: ${c.taxId}` : ''}`,
      customer: c,
    })),
  ]

  // ── Cart operations ────────────────────────────────────────────────────────
  const addToCart = (product: Product) => {
    const price = Number(product.salesPrice ?? 0)
    setCart(prev => {
      const idx = prev.findIndex(c => c.product.id === product.id)
      if (idx >= 0) {
        return prev.map((c, i) => i === idx
          ? { ...c, quantity: c.quantity + 1, lineTotal: (c.quantity + 1) * c.unitPrice }
          : c)
      }
      return [...prev, { product, quantity: 1, unitPrice: price, discount: 0, lineTotal: price }]
    })
  }

  const updateQty = (idx: number, delta: number) => {
    setCart(prev => prev.map((c, i) => {
      if (i !== idx) return c
      const qty = Math.max(1, c.quantity + delta)
      return { ...c, quantity: qty, lineTotal: qty * c.unitPrice * (1 - c.discount / 100) }
    }))
  }

  /**
   * Escribir la cantidad directo, para cuando son varias unidades del mismo
   * artículo: escanear el código una vez y teclear "10" en vez de darle a +
   * nueve veces.
   */
  const setQty = (idx: number, nuevaQty: number) => {
    setCart(prev => prev.map((c, i) => {
      if (i !== idx) return c
      const qty = Math.max(1, Math.floor(nuevaQty) || 1)
      return { ...c, quantity: qty, lineTotal: qty * c.unitPrice * (1 - c.discount / 100) }
    }))
  }

  const removeFromCart = (idx: number) => setCart(prev => prev.filter((_, i) => i !== idx))

  // ── Totals ─────────────────────────────────────────────────────────────────
  const grandTotal     = cart.reduce((s, c) => s + c.lineTotal, 0)
  /**
   * El precio del mostrador ya lleva el impuesto —igual que en el editor de
   * facturas—, así que de cada línea se EXTRAE la base con la tasa de su
   * propio artículo. Con un 12% fijo, el total de la factura no coincidía con
   * lo que el cajero cobraba y la caja quedaba corta todos los días.
   */
  const tasaDe = (p: Product) =>
    p.salesTaxId ? (tasaPorImpuesto.get(String(p.salesTaxId)) ?? 0) : 0
  const ivaTotal = Math.round(cart.reduce((s, c) => {
    const tasa = tasaDe(c.product)
    return s + (tasa > 0 ? c.lineTotal - c.lineTotal / (1 + tasa / 100) : 0)
  }, 0) * 100) / 100
  const subtotalSinIva = Math.round((grandTotal - ivaTotal) * 100) / 100
  /**
   * La tasa que se le enseña al cajero. Sale de los artículos del carrito, no
   * de un 12% escrito a mano: en Pequeño Contribuyente ese rótulo le mostraba
   * un impuesto que la empresa no cobra. Con artículos de tasas distintas no
   * hay una sola, y entonces se rotula sin porcentaje.
   */
  const tasasEnElCarrito = [...new Set(cart.map(c => tasaDe(c.product)))]
  const rotuloImpuesto = tasasEnElCarrito.length === 1
    ? `IVA (${tasasEnElCarrito[0]}%)` : 'IVA'
  const change         = (receivedAmt ?? 0) - grandTotal

  // ── Checkout ───────────────────────────────────────────────────────────────
  const handleCheckout = async () => {
    if (cart.length === 0) { message.warning('El carrito está vacío'); return }
    if (paymentMethod === 'efectivo' && receivedAmt != null && receivedAmt < grandTotal) {
      message.error('Monto recibido insuficiente'); return
    }
    setProcessing(true)
    try {
      const items = cart.map(c => ({
        productId: c.product.id,
        description: c.product.name,
        quantity: c.quantity,
        unitPrice: c.unitPrice,
        discountPercent: c.discount,
        taxPercent: tasaDe(c.product),
        // El backend suma el impuesto sobre el precio salvo que se le diga que
        // ya viene incluido. Sin esto facturaba Q51.52 por una venta de Q46.
        taxInclusive: true,
        lineTotal: Number(c.lineTotal.toFixed(2)),
      }))

      // bankAccountId se pasa al backend — él crea el movimiento bancario
      const linkedAccountId = bankConfig[paymentMethod as keyof POSBankConfig]

      const result: any = await createPOSVenta({
        customerId:   customer.id || 'consumidor-final',
        customerName: customer.name,
        items,
        subtotal:     Number(subtotalSinIva.toFixed(2)),
        taxAmount:    Number(ivaTotal.toFixed(2)),
        total:        Number(grandTotal.toFixed(2)),
        paymentMethod,
        bankAccountId: linkedAccountId ?? undefined,
        notes:  posInfo ? `POS: ${posInfo.name}` : undefined,
        posId:  posId ?? undefined,
      })

      // Aviso según estado FEL
      if (result?.felStatus === 'certificada') {
        message.success(`Venta certificada ante SAT — UUID: ${result.felUuid?.slice(0, 8)}…`)
      } else if (result?.felStatus === 'error') {
        message.warning(`Venta procesada. FEL pendiente: ${result.felMensaje ?? 'Error de conexión con certificador'}`)
      } else {
        message.success('Venta procesada exitosamente')
      }

      setReceiptData({
        invoiceNumber: result?.invoiceNumber,
        felUuid:       result?.felUuid,
        felStatus:     result?.felStatus,
        felMensaje:    result?.felMensaje,
        felSerie:      result?.felSerie,
        felNumero:     result?.felNumero,
        total:         grandTotal,
        subtotal:      subtotalSinIva,
        taxAmount:     ivaTotal,
        taxLabel:      rotuloImpuesto,
        paymentMethod,
        customerName:  customer.name,
        items:         [...cart],
        received:      receivedAmt,
        change,
      })
      setReceiptOpen(true)
      setCart([])
      setCustomer(CF_CUSTOMER)
      setCustSearch('')
      setReceivedAmt(null)
      setTimeout(() => searchRef.current?.focus(), 100)
    } catch (err: any) {
      message.error(mensajeDeError(err, 'No se pudo procesar la venta'))
    } finally { setProcessing(false) }
  }

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'F10') { e.preventDefault(); handleCheckout() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: colors.neutralSoft, overflow: 'hidden' }}>

      {/* ── TOP BAR ─────────────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 20px', height: 52, background: colors.action, flexShrink: 0,
        boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Button type="text" icon={<ArrowLeftOutlined />}
            style={{ color: colors.surface }} onClick={() => navigate(-1)}>
            Salir
          </Button>
          <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.2)' }} />
          <div>
            <span style={{ color: colors.action, fontWeight: 700, fontSize: 16 }}>🛒 Terminal POS</span>
            {posInfo && <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, marginLeft: 8 }}>— {posInfo.name}</span>}
          </div>
        </div>
        <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
          {clock.toLocaleTimeString('es-GT')} · {clock.toLocaleDateString('es-GT')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Button
            size="small" type="text"
            icon={<BankOutlined />}
            style={{
              color: Object.values(bankConfig).some(Boolean)
                ? colors.action        // blue = at least one account linked
                : 'rgba(255,255,255,0.45)',
            }}
            title={Object.values(bankConfig).some(Boolean)
              ? 'Cuentas bancarias vinculadas — clic para editar'
              : 'Vincular cuentas bancarias al POS'}
            onClick={() => setShowBankConfig(true)}
          />
          <Button size="small" type="text" icon={<ReloadOutlined />}
            style={{ color: 'rgba(255,255,255,0.7)' }}
            onClick={() => { loadProducts(search); loadCustomers(custSearch) }}
            title="Recargar catálogo y clientes" />
        </div>
      </div>

      {/* ── MAIN AREA ───────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* ── LEFT: Product catalog ────────────────────────────────────────── */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '12px 12px 12px 16px' }}>
          <Input
            ref={searchRef}
            prefix={<SearchOutlined style={{ color: colors.muted2 }} />}
            placeholder="Buscar artículo por nombre o SKU... (F2)"
            value={search}
            // Buscar desde la página 3 devolvía la página 3 del resultado
            // —vacía— y parecía que el artículo no existía.
            onChange={e => { setSearch(e.target.value); setPagina(1) }}
            allowClear size="large" style={{ marginBottom: 10, borderRadius: 8 }}
          />
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {loadingProds ? (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 200 }}>
                <Spin size="large" />
              </div>
            ) : products.length === 0 ? (
              <Empty description="Sin artículos" style={{ marginTop: 60 }} />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: 12, paddingBottom: 16 }}>
                {products.map(p => (
                  <ProductCard key={p.id} product={p} onAdd={() => addToCart(p)} />
                ))}
              </div>
            )}
          </div>
          {totalProds > POR_PAGINA && (
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
              <Pagination
                size="small"
                current={pagina}
                pageSize={POR_PAGINA}
                total={totalProds}
                showSizeChanger={false}
                onChange={p => setPagina(p)}
              />
            </div>
          )}
          <div style={{ fontSize: 11, color: colors.muted2, textAlign: 'center', paddingTop: 6 }}>
            {totalProds > POR_PAGINA
              ? `${products.length} de ${totalProds} artículo(s)`
              : `${products.length} artículo(s)`} · F2 = buscar · F10 = cobrar
          </div>
        </div>

        {/* ── RIGHT: Cart + Checkout ───────────────────────────────────────── */}
        <div style={{
          width: 430, flexShrink: 0, display: 'flex', flexDirection: 'column',
          background: colors.surface, borderLeft: '1px solid rgba(10,10,10,0.08)', overflow: 'hidden',
        }}>

          {/* Customer selector */}
          <div style={{ padding: '10px 14px 8px', borderBottom: '1px solid rgba(10,10,10,0.08)' }}>
            <div style={{ fontSize: 11, color: colors.muted, marginBottom: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>CLIENTE</span>
              <Button
                type="link" size="small" icon={<UserAddOutlined />}
                style={{ padding: 0, fontSize: 11, height: 'auto' }}
                onClick={() => setShowCreateCustomer(true)}
              >
                Nuevo cliente
              </Button>
            </div>
            <Select
              showSearch
              filterOption={false}
              value={customer.id || CF_CUSTOMER.id}
              style={{ width: '100%' }}
              loading={searchingCust}
              placeholder="Consumidor Final"
              searchValue={custSearch}
              onSearch={v => setCustSearch(v)}
              onSelect={(_val: any, opt: any) => {
                setCustomer(opt.customer)
                setCustSearch('')
              }}
              notFoundContent={searchingCust ? <Spin size="small" /> : 'Sin resultados'}
              options={customerOptions}
              optionFilterProp="label"
            />
            {customer.id !== CF_CUSTOMER.id && (
              <div style={{ fontSize: 11, color: colors.success, marginTop: 4 }}>
                ✓ {customer.name}
                {(customer as any).taxId && (customer as any).taxId !== 'CF'
                  ? ` — NIT: ${(customer as any).taxId}` : ''}
                <Button type="link" size="small" style={{ fontSize: 11, padding: '0 0 0 8px', color: colors.danger, height: 'auto' }}
                  onClick={() => { setCustomer(CF_CUSTOMER); setCustSearch('') }}>
                  ✕ Quitar
                </Button>
              </div>
            )}
          </div>

          {/* Cart items */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 14px' }}>
            {cart.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: colors.muted2 }}>
                <ShoppingCartOutlined style={{ fontSize: 40, marginBottom: 8, display: 'block' }} />
                Carrito vacío — selecciona un artículo
              </div>
            ) : (
              cart.map((item, idx) => (
                <CartRow key={item.product.id} item={item}
                  onQty={delta => updateQty(idx, delta)}
                  onSetQty={qty => setQty(idx, qty)}
                  onRemove={() => removeFromCart(idx)} />
              ))
            )}
          </div>

          {/* Totals + Payment */}
          <div style={{ borderTop: '1px solid rgba(10,10,10,0.08)', padding: '10px 14px' }}>
            {ivaTotal > 0 && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: colors.muted, marginBottom: 3 }}>
                  <span>Subtotal (sin IVA)</span><span>Q {subtotalSinIva.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: colors.muted, marginBottom: 6 }}>
                  <span>{rotuloImpuesto}</span><span>Q {ivaTotal.toFixed(2)}</span>
                </div>
              </>
            )}
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              fontSize: 20, fontWeight: 800, color: colors.action,
              background: colors.neutralSoft, borderRadius: 8, padding: '8px 10px', marginBottom: 10,
            }}>
              <span>TOTAL</span><span>Q {grandTotal.toFixed(2)}</span>
            </div>

            {/* Payment method */}
            <div style={{ fontSize: 11, color: colors.muted, marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>FORMA DE PAGO</span>
              {(() => {
                const linkedId  = bankConfig[paymentMethod as keyof POSBankConfig]
                const linkedAcc = linkedId ? bankAccounts.find(a => a.id === linkedId) : null
                return linkedAcc ? (
                  <span style={{ fontSize: 12, color: colors.success }}>
                    🏦 {linkedAcc.name}
                  </span>
                ) : bankAccounts.length > 0 ? (
                  <button
                    style={{ fontSize: 12, color: colors.accent, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    onClick={() => setShowBankConfig(true)}
                  >
                    Sin cuenta vinculada — configurar
                  </button>
                ) : null
              })()}
            </div>
            <Radio.Group
              value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 10 }}
            >
              {PAYMENT_METHODS.map(m => (
                <Radio.Button key={m.value} value={m.value}
                  style={{ textAlign: 'center', fontSize: 13, borderRadius: 6, height: 38, lineHeight: '36px' }}>
                  {m.label}
                </Radio.Button>
              ))}
            </Radio.Group>

            {/* Efectivo: amount + change */}
            {paymentMethod === 'efectivo' && (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, color: colors.muted, marginBottom: 4 }}>Recibido (Q)</div>
                    <InputNumber
                      style={{ width: '100%' }} min={0} step={10} prefix="Q"
                      placeholder="0.00" value={receivedAmt} onChange={v => setReceivedAmt(v)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, color: colors.muted, marginBottom: 4 }}>Cambio (Q)</div>
                    <div style={{
                      height: 32, lineHeight: '32px', textAlign: 'center', borderRadius: 6,
                      background: change >= 0 ? colors.successSoft : colors.dangerSoft,
                      fontWeight: 700, fontSize: 15,
                      color: change >= 0 ? colors.success : colors.danger,
                      border: `1px solid ${change >= 0 ? colors.successSoft : colors.dangerSoft}`,
                    }}>
                      Q {Math.max(0, change).toFixed(2)}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 10, flexWrap: 'wrap' }}>
                  {[20, 50, 100, 200, 500].map(amt => (
                    <Button key={amt} style={{ borderRadius: 6, fontSize: 13 }}
                      onClick={() => setReceivedAmt(amt)}>Q{amt}</Button>
                  ))}
                  <Button style={{ borderRadius: 6, fontSize: 13 }}
                    onClick={() => setReceivedAmt(Math.ceil(grandTotal / 10) * 10)}>
                    Exacto
                  </Button>
                </div>
              </>
            )}

            {/* COBRAR */}
            <Button
              type="primary" block size="large" loading={processing}
              disabled={cart.length === 0} onClick={handleCheckout}
              style={{
                background: cart.length > 0 ? colors.action : undefined,
                height: 52, fontSize: 17, fontWeight: 700, borderRadius: 8, letterSpacing: 1,
              }}
              icon={<CheckCircleOutlined />}
            >
              COBRAR — Q {grandTotal.toFixed(2)}
            </Button>

            {cart.length > 0 && (
              <Button type="text" danger size="small" block style={{ marginTop: 6 }}
                onClick={() => setCart([])}>
                Limpiar carrito
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Quick create customer */}
      <QuickCreateCustomerModal
        open={showCreateCustomer}
        onClose={() => setShowCreateCustomer(false)}
        onCreated={newCustomer => {
          setCustomers(prev => [newCustomer, ...prev])
          setCustomer(newCustomer)
        }}
      />

      {/* Receipt */}
      <ReceiptModal open={receiptOpen} data={receiptData} onClose={() => setReceiptOpen(false)} />

      {/* Bank account configuration */}
      <BankConfigModal
        open={showBankConfig}
        posId={posId}
        accounts={bankAccounts}
        onClose={() => {
          setShowBankConfig(false)
          // Re-read config in case it was saved
          setBankConfig(loadBankConfig(posId))
        }}
      />
    </div>
  )
}
