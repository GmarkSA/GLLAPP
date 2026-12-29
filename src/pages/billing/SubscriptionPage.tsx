import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert, Badge, Button, Card, Col, Divider, Form, Input, Modal,
  Popconfirm, Progress, Row, Select, Space, Spin, Table, Typography, message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  CheckCircleOutlined, ClockCircleOutlined, CreditCardOutlined,
  DollarOutlined, FileTextOutlined, LockOutlined,
  SyncOutlined, TeamOutlined, WarningOutlined, MinusCircleOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getBillingState, changePlan, getGtqExchangeRate,
  deletePayment, cancelSubscription,
  tokenizarTarjeta, activarCobros, METODO_COBRO_LABEL,
  type BillingState, type PlanConfig, type SubscriptionPayment,
  type BillingCurrency, type CardType, type PaymentResponse,
} from '../../api/billing'
import { useAuthStore } from '../../store/authStore'
import { esAdminUsuario } from '../../api/consolidacion'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'


const MODULOS_LUCIA = [
  { value: 'ventas',       label: 'Ventas' },
  { value: 'compras',      label: 'Compras' },
  { value: 'bancos',       label: 'Bancos y Tesorería' },
  { value: 'contabilidad', label: 'Contabilidad' },
  { value: 'activos',      label: 'Activos Fijos' },
  { value: 'financiero',   label: 'Financiero' },
  { value: 'reportes',     label: 'Reportes' },
  { value: 'planillas',    label: 'Planillas' },
  { value: 'fel',          label: 'FEL — Factura Electrónica' },
  { value: 'inventario',   label: 'Inventario' },
  { value: 'pos',          label: 'Terminal POS' },
  { value: 'proyectos',    label: 'Proyectos' },
]

const { Title, Text } = Typography

// ── Helpers ───────────────────────────────────────────────────────────────────

const money = (n: number, cur = 'USD') =>
  new Intl.NumberFormat('es-GT', { style: 'currency', currency: cur, minimumFractionDigits: 2 }).format(n)

// Convierte un monto desde la moneda del plan a la moneda de visualización.
// Solo hay tasa GTQ↔USD; para otras (p.ej. EUR) se muestra en la moneda del plan.
function convertPrecio(amount: number, from: string, to: string, gtqPorUsd: number): { value: number; cur: string } {
  if (from === to) return { value: amount, cur: to }
  if (from === 'USD' && to === 'GTQ') return { value: amount * gtqPorUsd, cur: 'GTQ' }
  if (from === 'GTQ' && to === 'USD') return { value: amount / gtqPorUsd, cur: 'USD' }
  return { value: amount, cur: from }
}


const RESULT_COLOR: Record<string, string> = {
  approved: 'success',
  declined: 'error',
  pending:  'processing',
  error:    'warning',
}

function detectCardType(num: string): CardType {
  return num.startsWith('4') ? 'visa' : 'mastercard'
}
function billingErrorMsg(e: any, fallback = 'Error inesperado'): string {
  const data = e?.response?.data
  const raw = data?.message ?? data?.error?.message ?? e?.message
  if (Array.isArray(raw)) return raw.join(' · ')
  return (typeof raw === 'string' && raw) ? raw : fallback
}

// ── PlanCard ──────────────────────────────────────────────────────────────────

function formatCardInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim()
}
function PlanCard({
  plan, current, currency, exchangeRate, onSelect, onTrial, cancelada, disponibleDesde,
}: {
  plan: PlanConfig
  current?: string
  currency: BillingCurrency
  exchangeRate: number
  onSelect: (plan: PlanConfig) => void
  onTrial?: boolean
  /** La suscripción está cancelada: su plan se puede reactivar */
  cancelada?: boolean
  /** Cancelada con período pagado vigente: fin del período (DD/MM/YYYY) */
  disponibleDesde?: string | null
}) {
  const isActive = current === plan.plan
  // Solo el plan ya pagado espera al fin de su período (reactivarlo antes cobraría
  // dos veces el mismo tramo); los demás planes se pueden contratar
  const bloqueado = isActive && !!disponibleDesde
  const etiqueta = bloqueado ? `Activo hasta ${disponibleDesde}`
    : cancelada && isActive ? 'Reactivar'
    : null
  const planCur = plan.currency || 'USD'
  const precioNativo = Number(plan.priceMonthly)
  const { value: displayPrice, cur: displayCur } = convertPrecio(precioNativo, planCur, currency, exchangeRate)
  const isFree = precioNativo === 0

  const borderColor = isActive ? colors.action : 'rgba(10,10,10,0.08)'

  return (
    <Card
      style={{
        borderRadius: 10, border: `2px solid ${borderColor}`,
        boxShadow: isActive ? '0 2px 12px rgba(27,58,107,0.15)' : '0 1px 4px rgba(0,0,0,0.06)',
        position: 'relative', height: '100%',
      }}
    >
      {isActive && (
        <div style={{
          position: 'absolute', top: -1, right: 16,
          background: colors.action, color: colors.surface,
          fontSize: 11, fontWeight: 700, padding: '2px 10px',
          borderRadius: '0 0 6px 6px', letterSpacing: '.05em',
        }}>
          PLAN ACTUAL
        </div>
      )}

      <div style={{ textAlign: 'center', paddingBottom: 16 }}>
        <Etiqueta color={plan.plan === 'enterprise' ? 'gold' : plan.plan === 'professional' ? colors.action : 'default'}
          style={{ fontSize: 11, marginBottom: 8 }}
        >
          {(((plan as any).displayName as string) || plan.plan).toUpperCase()}
        </Etiqueta>
        <div style={{ fontSize: 28, fontWeight: 800, color: colors.action, lineHeight: 1 }}>
          {isFree ? 'Gratis' : money(displayPrice, displayCur)}
        </div>
        {!isFree && (
          <Text type="secondary" style={{ fontSize: 12 }}>
            / mes en {displayCur}
            {displayCur !== planCur && (
              <span style={{ marginLeft: 4, color: colors.muted }}>
                (≈ {money(precioNativo, planCur)})
              </span>
            )}
          </Text>
        )}
      </div>

      <Divider style={{ margin: '12px 0' }} />

      <Space direction="vertical" size={6} style={{ width: '100%', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <TeamOutlined style={{ color: colors.muted }} />
          <Text style={{ fontSize: 13 }}>
            {plan.maxCompanies >= 999 ? 'Empresas ilimitadas' : `${plan.maxCompanies} empresa${plan.maxCompanies > 1 ? 's' : ''}`}
          </Text>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <TeamOutlined style={{ color: colors.muted }} />
          <Text style={{ fontSize: 13 }}>
            {plan.maxUsers >= 999 ? 'Usuarios ilimitados' : `${plan.maxUsers} usuarios`}
          </Text>
        </div>
        {Array.isArray((plan as any).modules) && ((plan as any).modules as string[]).length > 0 && (
          <>
            {/* Matriz de módulos — estilo Zoho: todos visibles y comparables entre planes */}
            <Text strong style={{ fontSize: 12, marginTop: 4 }}>Módulos incluidos</Text>
            {MODULOS_LUCIA.map(m => {
              const incluido = ((plan as any).modules as string[]).includes(m.value)
              return (
                <div key={m.value} style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: incluido ? 1 : 0.45 }}>
                  {incluido
                    ? <CheckCircleOutlined style={{ color: colors.success, fontSize: 12 }} />
                    : <MinusCircleOutlined style={{ color: colors.muted2, fontSize: 12 }} />}
                  <Text style={{ fontSize: 12 }}>{m.label}</Text>
                </div>
              )
            })}
          </>
        )}
        {plan.features.map((f, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircleOutlined style={{ color: colors.success, fontSize: 12 }} />
            <Text style={{ fontSize: 12 }}>{f}</Text>
          </div>
        ))}
      </Space>

      <Button
        type={(isActive && !cancelada) || bloqueado ? 'default' : 'primary'}
        block
        disabled={bloqueado || (isActive && !cancelada)}
        onClick={() => onSelect(plan)}
        style={(isActive && !cancelada) || bloqueado ? {} : { background: colors.action, borderColor: colors.action }}
      >
        {etiqueta ?? (isActive ? 'Plan actual' : isFree ? 'Usar gratis' : onTrial ? '30 días gratis' : 'Seleccionar')}
      </Button>
    </Card>
  )
}

// ── CardForm ──────────────────────────────────────────────────────────────────

function CardForm({
  plan, currency, exchangeRate, onSuccess, onCancel, tenantName, tenantEmail,
}: {
  plan: PlanConfig
  currency: BillingCurrency
  exchangeRate: number
  onSuccess: (result: PaymentResponse) => void
  onCancel: () => void
  tenantName?: string
  tenantEmail?: string
}) {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [step, setStep] = useState<'tokenizando' | 'activando' | null>(null)
  const [cardDisplay, setCardDisplay] = useState('')

  // El cobro real de QPayPro es en la moneda del plan → se muestra esa, no la de visualización.
  const planCur = plan.currency || 'USD'
  const cargoTexto = money(Number(plan.priceMonthly), planCur)

  // Pre-llenar con datos del tenant al montar el formulario
  useEffect(() => {
    const prefill: Record<string, string> = {}
    if (tenantName) prefill.holderName = tenantName.toUpperCase()
    if (tenantEmail) prefill.email = tenantEmail
    if (Object.keys(prefill).length) form.setFieldsValue(prefill)
  }, [tenantName, tenantEmail, form])

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields()
      const rawNum = values.ccNumber.replace(/\s/g, '')
      const [expMonth, expYear] = (values.expiry as string).split('/')
      const nameParts = (values.holderName as string).trim().split(/\s+/)
      const firstName = nameParts[0] ?? 'Cliente'
      const lastName  = nameParts.slice(1).join(' ') || '-'

      setSaving(true)
      setStep('tokenizando')

      await tokenizarTarjeta({
        datosCliente: {
          firstName,
          lastName,
          email:     values.email,
          telefono:  values.telefono,
          nit:       (values.nit || 'CF').trim().toUpperCase(),
          ciudad:    'Guatemala',
        },
        ccNumber:  rawNum,
        expMonth:  expMonth.trim(),
        expYear:   expYear.trim(),
        ccCvv2:    values.cvv,
        cardType:  detectCardType(rawNum),
        plan:      plan.plan,
      })

      setStep('activando')
      const result = await activarCobros()

      message.success('¡Cobros automáticos configurados! QPay Pro procesará el cobro automáticamente; en cuanto se confirme, tu comprobante quedará disponible para descargar en el historial de cobros.', 10)
      onSuccess({ success: true, message: result.message } as PaymentResponse)
    } catch (e: any) {
      message.error(
        billingErrorMsg(e, 'No se pudo configurar la suscripción. Verifica los datos e intenta de nuevo.'),
        8,
      )
    } finally {
      setSaving(false)
      setStep(null)
    }
  }

  return (
    <div>
      <div style={{
        background: colors.neutralSoft, borderRadius: 8, padding: '12px 16px',
        marginBottom: 20, border: `1px solid ${colors.borderStrong}`,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <Text strong style={{ color: colors.action }}>Plan {plan.displayName}</Text>
            <div style={{ fontSize: 22, fontWeight: 800, color: colors.action }}>
              {cargoTexto} <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>/ mes</Text>
            </div>
          </div>
          <LockOutlined style={{ fontSize: 28, color: colors.action, opacity: 0.4 }} />
        </div>
        <Text type="secondary" style={{ fontSize: 11 }}>
          Pago seguro procesado por QPayPro Sandbox. La tarjeta se envia al backend para tokenizacion/cobro y no se almacena completa.
        </Text>
      </div>

      <Form form={form} layout="vertical" size="middle" autoComplete="on">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Form.Item name="email" label="Correo electrónico"
            rules={[{ required: true, type: 'email', message: 'Ingresa un correo válido' }]}
          >
            <Input autoComplete="email" placeholder="tu@empresa.com" inputMode="email" />
          </Form.Item>
          <Form.Item name="telefono" label="Teléfono"
            rules={[{ required: true, message: 'Requerido' }]}
          >
            <Input autoComplete="tel" placeholder="50212345678" inputMode="tel" />
          </Form.Item>
        </div>

        <Form.Item name="nit" label="NIT (opcional — usa CF si no aplica)">
          <Input placeholder="CF" autoComplete="off" style={{ textTransform: 'uppercase' }}
            onChange={e => form.setFieldValue('nit', e.target.value.toUpperCase())}
          />
        </Form.Item>

        <Form.Item name="holderName" label="Nombre en la tarjeta"
          rules={[{ required: true, message: 'Ingresa el nombre del titular' }]}
        >
          <Input
            autoComplete="cc-name"
            name="ccname"
            prefix={<CreditCardOutlined style={{ color: colors.muted }} />}
            placeholder="JUAN GARCIA LOPEZ"
            style={{ textTransform: 'uppercase' }}
          />
        </Form.Item>

        <Form.Item name="ccNumber" label="Numero de tarjeta"
          rules={[
            { required: true, message: 'Ingresa el numero de tarjeta' },
            {
              validator: (_, value: string) => {
                const digits = (value ?? '').replace(/\s/g, '')
                return /^\d{16}$/.test(digits)
                  ? Promise.resolve()
                  : Promise.reject('Numero de tarjeta invalido (16 digitos)')
              },
            },
          ]}
        >
          <Input
            autoComplete="cc-number"
            name="cardnumber"
            inputMode="numeric"
            prefix={
              cardDisplay.startsWith('4')
                ? <Etiqueta color={colors.action} style={{ padding: '0 4px', fontSize: 11 }}>VISA</Etiqueta>
                : cardDisplay
                  ? <Etiqueta color={colors.accent} style={{ padding: '0 4px', fontSize: 11 }}>MC</Etiqueta>
                  : <CreditCardOutlined style={{ color: colors.muted }} />
            }
            placeholder="0000 0000 0000 0000"
            maxLength={19}
            onChange={e => {
              const formatted = formatCardInput(e.target.value)
              setCardDisplay(formatted.replace(/\s/g, ''))
              form.setFieldValue('ccNumber', formatted)
            }}
          />
        </Form.Item>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Form.Item name="expiry" label="Vencimiento (MM/AA)"
            rules={[
              { required: true, message: 'Requerido' },
              { pattern: /^(0[1-9]|1[0-2])\/\d{2}$/, message: 'Formato MM/AA' },
              {
                // Rechaza vencimientos en el pasado. Red de seguridad contra el
                // autocompletado del navegador: Chrome ignora autoComplete="off" en
                // campos de pago y puede rellenar la expiración de una tarjeta
                // guardada de pruebas anteriores (bug del 12/25 enviado a QPayPro).
                validator: (_, value: string) => {
                  const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(value ?? '')
                  if (!m) return Promise.resolve() // el formato lo valida la regla anterior
                  const finDeMes = dayjs(`20${m[2]}-${m[1]}-01`).endOf('month')
                  return finDeMes.isBefore(dayjs())
                    ? Promise.reject('Tarjeta vencida — verifica el vencimiento (el navegador pudo autocompletar una fecha vieja)')
                    : Promise.resolve()
                },
              },
            ]}
          >
            <Input
              autoComplete="off"
              name="vencimiento-lucia"
              inputMode="numeric"
              placeholder="MM/AA"
              maxLength={5}
              onChange={e => {
                let val = e.target.value.replace(/\D/g, '')
                if (val.length >= 3) val = val.slice(0, 2) + '/' + val.slice(2, 4)
                form.setFieldValue('expiry', val)
              }}
            />
          </Form.Item>

          <Form.Item name="cvv" label="CVV / CVC"
            rules={[
              { required: true, message: 'Requerido' },
              { pattern: /^\d{3,4}$/, message: '3 o 4 digitos' },
            ]}
          >
            <Input
              autoComplete="cc-csc"
              name="cvc"
              inputMode="numeric"
              placeholder="000"
              maxLength={4}
              suffix={<LockOutlined style={{ color: colors.muted, fontSize: 12 }} />}
              onChange={e => {
                form.setFieldValue('cvv', e.target.value.replace(/\D/g, ''))
              }}
            />
          </Form.Item>
        </div>

        <Alert
          type="info" showIcon icon={<LockOutlined />}
          style={{ fontSize: 12, marginBottom: 16 }}
          message="Cobros Automáticos QPayPro"
          description={
            step === 'tokenizando'
              ? 'Registrando tarjeta en QPayPro...'
              : step === 'activando'
                ? 'Activando suscripción recurrente...'
                : `Tu tarjeta queda registrada para cobros mensuales de ${cargoTexto}. El primer cobro se procesa en el siguiente ciclo de QPayPro.`
          }
        />

        <div style={{ display: 'flex', gap: 10 }}>
          <Button block onClick={onCancel} disabled={saving}>Cancelar</Button>
          <Button type="primary" block loading={saving} onClick={handleSubmit}
            style={{ background: colors.action, flex: 2 }}
            icon={<LockOutlined />}
          >
            {step === 'tokenizando'
              ? 'Registrando tarjeta...'
              : step === 'activando'
                ? 'Activando suscripción...'
                : `Configurar cobro ${cargoTexto} / mes`}
          </Button>
        </div>
      </Form>
    </div>
  )
}

// PaymentHistory
function PaymentHistory({ payments, onDelete, esperandoCobro }: { payments: SubscriptionPayment[]; onDelete: (id: string) => void; esperandoCobro?: boolean }) {
  // Misma pestaña: los tokens viven en sessionStorage (aislados por tab) — una
  // pestaña nueva nace sin sesión y el guard redirige fuera del voucher.
  const navigate = useNavigate()
  const cols: ColumnsType<SubscriptionPayment> = [
    {
      title: 'Fecha',
      dataIndex: 'chargedAt',
      width: 150,
      render: v => dayjs(v).format('DD/MM/YYYY HH:mm'),
    },
    {
      title: 'Plan',
      dataIndex: 'plan',
      render: v => <Etiqueta>{v.toUpperCase()}</Etiqueta>,
    },
    {
      title: 'Monto',
      align: 'right',
      render: (_, r) => (
        <Text strong>{money(Number(r.amount), r.currency)}</Text>
      ),
    },
    {
      title: 'Tarjeta',
      render: (_, r) => r.metodo && r.metodo !== 'tarjeta'
        ? <Text>{METODO_COBRO_LABEL[r.metodo]}</Text>
        : r.cardLast4 ? (
        <Space>
          <CreditCardOutlined />
          <Text>{r.cardBrand} ••••{r.cardLast4}</Text>
        </Space>
      ) : '—',
    },
    {
      title: 'Estado',
      dataIndex: 'result',
      render: v => (
        <Badge status={RESULT_COLOR[v] as any}
          text={v === 'approved' ? 'Aprobado' : v === 'declined' ? 'Rechazado' : v === 'pending' ? 'Pendiente' : 'Error'}
        />
      ),
    },
    {
      title: 'Ref.',
      // Los cobros de tarjeta llevan el idTrans de QPayPro; los manuales, la boleta o el link
      render: (_, r) => {
        const v = r.qpayproTransactionId ?? r.referencia
        return v ? <Text code style={{ fontSize: 11 }}>{v}</Text> : '—'
      },
    },
    {
      title: 'Voucher',
      render: (_, r) => r.result === 'approved' ? (
        <Button size="small" type="link" style={{ padding: 0 }}
          icon={<CheckCircleOutlined />}
          onClick={() => navigate(`/configuracion/suscripcion/comprobante/${r.id}`)}>
          Ver voucher
        </Button>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: 'Factura (FEL)',
      render: (_, r) => r.felInvoiceUrl ? (
        <Button size="small" type="link" style={{ padding: 0 }}
          icon={<FileTextOutlined />}
          onClick={() => window.open(r.felInvoiceUrl!, '_blank', 'noopener')}>
          {r.felSerie ? `${r.felSerie}-${r.felNumero}` : 'Descargar'}
        </Button>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: '',
      width: 48,
      render: (_, r) => (
        <Popconfirm
          title="¿Eliminar este registro?"
          description="Se eliminará del historial. No afecta cobros reales."
          onConfirm={() => onDelete(r.id)}
          okText="Eliminar" cancelText="Cancelar"
          okButtonProps={{ danger: true }}
        >
          <Button size="small" danger type="text" icon={<span style={{ fontSize: 13 }}>🗑</span>} />
        </Popconfirm>
      ),
    },
  ]

  if (!payments.length) {
    if (esperandoCobro) {
      return (
        <div style={{ textAlign: 'center', padding: 32 }}>
          <ClockCircleOutlined style={{ fontSize: 32, marginBottom: 8, color: colors.action }} />
          <div style={{ fontWeight: 600, color: colors.ink }}>Tu pago está en proceso</div>
          <div style={{ color: colors.muted, marginTop: 6, maxWidth: 440, margin: '6px auto 0' }}>
            En cuanto QPay Pro confirme el cobro, tu comprobante y tu factura aparecerán aquí para descargar.
          </div>
          <div style={{ color: colors.muted2, fontSize: 12, marginTop: 8 }}>
            La confirmación puede tardar desde unos minutos hasta un par de días hábiles, según el procesamiento del banco.
          </div>
        </div>
      )
    }
    return (
      <div style={{ textAlign: 'center', padding: 32, color: colors.muted }}>
        <DollarOutlined style={{ fontSize: 32, marginBottom: 8 }} />
        <div>Sin historial de cobros</div>
      </div>
    )
  }

  return (
    <Table
      dataSource={payments}
      rowKey="id"
      columns={cols}
      size="small"
      pagination={{ pageSize: 8, size: 'small' }}
      scroll={{ x: 820 }}
    />
  )
}

// ── SubscriptionPage ──────────────────────────────────────────────────────────

export default function SubscriptionPage() {
  // Los días de prueba se cuentan desde el momento de abrir la pantalla. Fijarlo
  // aquí evita leer el reloj en cada repintado: el mismo dibujo daba resultados
  // distintos según cuándo tocara repetirlo.
  const [ahora] = useState(() => Date.now())
  const [state, setState]           = useState<BillingState | null>(null)
  const [loading, setLoading]       = useState(true)
  const [currency, setCurrency]     = useState<BillingCurrency>(() => {
    const saved = localStorage.getItem('lucia_billing_currency')
    return saved === 'USD' || saved === 'GTQ' ? saved : 'GTQ'  // por defecto Quetzales
  })
  const [selectedPlan, setSelectedPlan] = useState<PlanConfig | null>(null)
  const [modalOpen, setModalOpen]   = useState(false)
  const [changingPlan, setChangingPlan] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [rateInfo, setRateInfo]     = useState<{ rate: number; updatedAt?: string; updatedBy?: string }>({ rate: 7.7 })


  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [data, rateData] = await Promise.all([
        getBillingState(),
        getGtqExchangeRate().catch(() => ({ rate: 7.7 })),
      ])
      setState(data)
      setRateInfo(rateData)
      // La moneda de visualización es preferencia del usuario (localStorage, default GTQ);
      // no se fuerza desde billingCurrency para que al refrescar no vuelva a USD.
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo cargar la información de suscripción'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const exchangeRate = rateInfo.rate
  const sub = state?.subscription
  // Cancelar es de administradores del cliente (el backend lo exige igual)
  const esAdmin = esAdminUsuario(useAuthStore(s => s.user))
  // Fin del período pagado: la fecha se guarda como el día a medianoche UTC
  const finPeriodo = sub?.nextChargeAt ? dayjs(new Date(sub.nextChargeAt).toISOString().slice(0, 10)) : null
  const suscripcionCancelada = sub?.status === 'cancelled'
  // Cancelada con período pagado vigente: fin de ese período (su plan espera hasta entonces)
  const disponibleDesde = suscripcionCancelada && finPeriodo && !finPeriodo.isBefore(dayjs(), 'day')
    ? finPeriodo.format('DD/MM/YYYY')
    : null
  // En trial no hay suscripción activa pero el tenant ya tiene un plan asignado;
  // usar tenant.plan como fallback para que el card correcto muestre "Plan actual".
  // Cancelada: el plan que se pagó (el de la suscripción), no el de la cuenta
  const activePlan = sub?.status === 'active' || sub?.status === 'cancelled'
    ? sub.plan
    : (state?.tenant?.plan ?? undefined)
  const isProcesandoPago  = sub?.status === 'procesando_pago'

  const handleSelectPlan = (plan: PlanConfig) => {
    // Cancelada con período vigente: otro plan se cobra el día que se contrata
    if (disponibleDesde && Number(plan.priceMonthly) > 0) {
      Modal.confirm({
        title: `¿Contratar ${plan.displayName} ahora?`,
        content: `Tu plan actual está pagado hasta el ${disponibleDesde}. Si contratas ${plan.displayName} hoy, `
          + 'QPayPro cobra el nuevo plan hoy mismo y desde hoy corre su período.',
        okText: 'Sí, continuar', cancelText: 'Esperar',
        onOk: () => { setSelectedPlan(plan); setModalOpen(true) },
      })
      return
    }
    if (!sub?.qpayproCardToken && Number(plan.priceMonthly) > 0) {
      // Sin tarjeta registrada → abrir formulario completo
      setSelectedPlan(plan)
      setModalOpen(true)
    } else if (sub?.qpayproCardToken && plan.plan !== sub.plan) {
      // Con tarjeta ya registrada → cambiar plan directamente
      setSelectedPlan(plan)
      setModalOpen(true)
    }
  }

  const handleChangePlanConfirm = async () => {
    if (!selectedPlan) return
    setChangingPlan(true)
    try {
      const result = await changePlan(selectedPlan.plan, currency)
      message.success(result.message)
      setModalOpen(false)
      await load()
    } catch (e: any) {
      message.error(billingErrorMsg(e, 'Error al cambiar de plan'), 6)
    } finally {
      setChangingPlan(false)
    }
  }


  const handleDeletePayment = async (id: string) => {
    try {
      await deletePayment(id)
      message.success('Registro eliminado')
      await load()
    } catch (e: any) {
      message.error(billingErrorMsg(e, 'Error al eliminar'), 4)
    }
  }

  const handleCancelSubscription = async () => {
    setCancelling(true)
    try {
      const res = await cancelSubscription()
      message.success(res.message || 'Suscripción cancelada y datos de tarjeta eliminados.', 10)
      await load()
    } catch (e: any) {
      message.error(billingErrorMsg(e, 'No se pudo cancelar la suscripción'), 6)
    } finally {
      setCancelling(false)
    }
  }

  // hasCard: legacy token OR suscripción CA registrada (Cobros Automáticos usa idSuscripcionQpaypro)
  const hasCard = !!sub?.qpayproCardToken || !!sub?.idSuscripcionQpaypro || !!sub?.idTokenTarjetaQpaypro
  const isNewSubscription = !hasCard || !sub

  if (loading && !state) {
    return <Spin spinning style={{ display: 'block', margin: '80px auto' }} />
  }

  const trialEndsAt = state?.tenant?.trialEndsAt ? new Date(state.tenant.trialEndsAt) : null
  const trialDaysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((trialEndsAt.getTime() - ahora) / 86400000))
    : null
  // isInTrial: para el banner de trial pre-existente (solo si el backend lo marca explícitamente)
  const isInTrial = state?.tenant?.status === 'trial'
  // onTrial: para el botón "30 días gratis" — cubre también 'trialing' (QPayPro) y trialEndsAt futuro
  // Quien ya tuvo una suscripción pagada y la canceló no tiene prueba gratis
  const onTrialButton = !suscripcionCancelada && (state?.tenant?.status === 'trial'
    || state?.tenant?.status === 'trialing'
    || state?.subscription?.status === 'trialing'
    || trialDaysLeft !== null)
  // Inferir fecha de inicio: trialEndsAt - 30 días
  const trialStartedAt = trialEndsAt ? new Date(trialEndsAt.getTime() - 30 * 24 * 60 * 60 * 1000) : null
  const trialDaysElapsed = trialStartedAt
    ? Math.min(30, Math.max(0, Math.floor((ahora - trialStartedAt.getTime()) / 86400000)))
    : null
  const trialProgressPct = trialDaysElapsed !== null ? Math.round((trialDaysElapsed / 30) * 100) : 0
  const trialColor = trialDaysLeft === null ? 'warning'
    : trialDaysLeft <= 7 ? 'error'
    : trialDaysLeft <= 15 ? 'warning'
    : 'info'
  const fmtDate = (d: Date) => d.toLocaleDateString('es-GT', { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <div style={{ maxWidth: 960, margin: '0 auto' }}>
      {/* Banner: suscripción en proceso de confirmación de pago */}
      {isProcesandoPago && (
        <Alert
          type="info"
          showIcon
          icon={<SyncOutlined spin />}
          style={{ marginBottom: 20, borderRadius: 10 }}
          message="Primer cobro en proceso"
          description={
            <>
              Tu suscripción está activa en QPayPro. El cobro se procesa automáticamente a las 00:00 del día
              correspondiente. En cuanto se confirme, tu comprobante y factura electrónica aparecerán aquí.{' '}
              <Button size="small" type="link" style={{ padding: 0 }} onClick={load}>
                Actualizar estado
              </Button>
            </>
          }
        />
      )}

      {/* Banner de trial — oculto si hay cobro en proceso (ya salió del trial) */}
      {isInTrial && !isProcesandoPago && (
        <Card
          style={{
            marginBottom: 20, borderRadius: 10,
            borderColor: trialDaysLeft !== null && trialDaysLeft <= 7 ? colors.danger
              : trialDaysLeft !== null && trialDaysLeft <= 15 ? colors.accent : colors.actionText,
            background: trialDaysLeft !== null && trialDaysLeft <= 7 ? colors.dangerSoft
              : trialDaysLeft !== null && trialDaysLeft <= 15 ? colors.accentSoft : colors.actionSoft,
          }}
          bodyStyle={{ padding: '16px 20px' }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <ClockCircleOutlined style={{
              fontSize: 24, marginTop: 2,
              color: trialDaysLeft !== null && trialDaysLeft <= 7 ? colors.danger
                : trialDaysLeft !== null && trialDaysLeft <= 15 ? colors.accent : colors.actionText,
            }} />
            <div style={{ flex: 1 }}>
              {trialDaysLeft !== null && trialDaysLeft > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>
                      Período de prueba gratuita —{' '}
                      <span style={{
                        fontSize: 20,
                        color: trialDaysLeft <= 7 ? colors.danger : trialDaysLeft <= 15 ? colors.accent : colors.actionText,
                      }}>
                        {trialDaysLeft} día{trialDaysLeft !== 1 ? 's' : ''}
                      </span>
                      {' '}restantes
                    </span>
                    <Etiqueta color={trialDaysLeft <= 7 ? 'red' : trialDaysLeft <= 15 ? 'orange' : 'blue'}>
                      Día {trialDaysElapsed} de 30
                    </Etiqueta>
                  </div>
                  <Progress
                    percent={trialProgressPct}
                    strokeColor={trialDaysLeft <= 7 ? colors.danger : trialDaysLeft <= 15 ? colors.accent : colors.actionText}
                    trailColor="rgba(0,0,0,0.06)"
                    showInfo={false}
                    size="small"
                    style={{ marginBottom: 6 }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: colors.muted }}>
                    <span>Activado: {trialStartedAt ? fmtDate(trialStartedAt) : '—'}</span>
                    <span>Vence: {trialEndsAt ? fmtDate(trialEndsAt) : '—'}</span>
                  </div>
                  {trialDaysLeft <= 15 && (
                    <div style={{ marginTop: 8, fontSize: 12, color: trialDaysLeft <= 7 ? colors.danger : colors.accent }}>
                      Suscríbete ahora para no perder acceso a tus datos. El proceso toma menos de 2 minutos.
                    </div>
                  )}
                </>
              ) : (
                <strong style={{ color: colors.danger }}>
                  Tu período de prueba ha vencido — activa tu suscripción para seguir usando el sistema
                </strong>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <Title level={4} style={{ margin: 0, color: colors.ink }}>Suscripción y Facturación</Title>
        <Text type="secondary">Gestiona tu plan, tarjeta de pago e historial de cobros</Text>
      </div>

      {/* Selector de moneda */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Text strong style={{ color: colors.action }}>Planes disponibles</Text>
        <Space>
          <Text type="secondary" style={{ fontSize: 13 }}>Ver precios en:</Text>
          <Select
            value={currency}
            onChange={v => { setCurrency(v); localStorage.setItem('lucia_billing_currency', v) }}
            size="small"
            style={{ width: 100 }}
            options={[
              { value: 'USD', label: 'USD ($)' },
              { value: 'GTQ', label: 'GTQ (Q)' },
            ]}
          />
          {currency === 'GTQ' && (
            <Etiqueta color={colors.action} style={{ fontSize: 11 }}>
              T/C: Q {exchangeRate.toFixed(4)} / USD
              {rateInfo.updatedBy && (
                <span style={{ marginLeft: 4, opacity: 0.75 }}>
                  · por {rateInfo.updatedBy}
                </span>
              )}
            </Etiqueta>
          )}
        </Space>
      </div>

      {/* Planes */}
      <Row gutter={[16, 16]} style={{ marginBottom: 28 }}>
        {[...(state?.plans ?? [])].sort((a, b) => Number(a.priceMonthly) - Number(b.priceMonthly)).map(plan => (
          <Col xs={24} sm={12} md={6} key={plan.plan}>
            <PlanCard
              plan={plan}
              current={activePlan}
              currency={currency}
              exchangeRate={exchangeRate}
              onSelect={handleSelectPlan}
              onTrial={onTrialButton}
              cancelada={suscripcionCancelada}
              disponibleDesde={disponibleDesde}
            />
          </Col>
        ))}
      </Row>

      {/* Historial */}
      <Card
        style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}
        title={
          <Space>
            <ClockCircleOutlined style={{ color: colors.muted }} />
            <span style={{ color: colors.action, fontWeight: 600 }}>Historial de cobros</span>
          </Space>
        }
        extra={<Button size="small" icon={<SyncOutlined />} onClick={load} loading={loading}>Actualizar</Button>}
      >
        <Spin spinning={loading}>
          <PaymentHistory
            payments={state?.paymentHistory ?? []}
            onDelete={handleDeletePayment}
            esperandoCobro={!!sub && hasCard && sub.status !== 'cancelled'}
          />
        </Spin>
      </Card>

      {/* Modal — Formulario de tarjeta o confirmación de cambio */}
      <Modal
        open={modalOpen}
        title={
          <Space>
            <CreditCardOutlined style={{ color: colors.muted }} />
            <span style={{ color: colors.action }}>
              {isNewSubscription || !hasCard ? 'Activar suscripción' : `Cambiar a plan ${selectedPlan?.displayName}`}
            </span>
          </Space>
        }
        onCancel={() => { setModalOpen(false); setSelectedPlan(null) }}
        footer={null}
        destroyOnClose
        maskClosable={false}
        width={500}
      >
        {selectedPlan && (isNewSubscription || !hasCard) ? (
          <CardForm
            plan={selectedPlan}
            currency={currency}
            exchangeRate={exchangeRate}
            tenantName={state?.tenant?.name}
            tenantEmail={state?.tenant?.email}
            onSuccess={async () => {
              setModalOpen(false)
              await load()
            }}
            onCancel={() => { setModalOpen(false); setSelectedPlan(null) }}
          />
        ) : selectedPlan && hasCard ? (
          <div>
            <Alert
              type="info" showIcon
              style={{ marginBottom: 16 }}
              message={`Se realizará un cobro de ${money(
                currency === 'GTQ'
                  ? Number(selectedPlan.priceMonthly) * exchangeRate
                  : Number(selectedPlan.priceMonthly),
                currency
              )} con tu tarjeta ${sub?.qpayproCardBrand} ••••${sub?.qpayproCardLast4}`}
            />
            {Number(selectedPlan.priceMonthly) === 0 && (
              <Alert type="success" showIcon message="Plan gratuito — no se realizará ningún cobro." style={{ marginBottom: 16 }} />
            )}
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={() => setModalOpen(false)}>Cancelar</Button>
              <Button type="primary" loading={changingPlan} onClick={handleChangePlanConfirm}
                icon={<CheckCircleOutlined />}
              >
                Confirmar cambio
              </Button>
            </Space>
          </div>
        ) : null}
      </Modal>

      {/* Suscripción cancelada: hasta cuándo sigue operando */}
      {sub?.status === 'cancelled' && (
        <Alert
          type="warning" showIcon style={{ marginTop: 24, borderRadius: 10 }}
          message="Suscripción cancelada"
          description={finPeriodo && !finPeriodo.isBefore(dayjs(), 'day')
            ? `No habrá más cobros. Puedes seguir usando Lucía hasta el ${finPeriodo.format('DD/MM/YYYY')}; después quedará en solo lectura hasta que vuelvas a suscribirte.`
            : 'No habrá más cobros. Tu cuenta está en solo lectura hasta que vuelvas a suscribirte.'}
        />
      )}

      {/* Cancelar suscripción — si hay suscripción activa o en proceso; solo administradores */}
      {sub && hasCard && sub.status !== 'cancelled' && esAdmin && (
        <Card
          style={{ marginTop: 24, borderRadius: 10, borderColor: colors.surface, background: colors.dangerSoft }}
          bodyStyle={{ padding: '16px 20px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <WarningOutlined style={{ color: colors.danger }} />
                <Text strong style={{ color: colors.danger }}>Cancelar suscripción</Text>
              </div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Se detendrán los cobros automáticos y se eliminarán los datos de tu tarjeta
                {sub.qpayproCardBrand && sub.qpayproCardLast4
                  ? ` (${sub.qpayproCardBrand} ••••${sub.qpayproCardLast4})`
                  : ''} de nuestros servidores. Podrás volver a suscribirte cuando quieras.
              </Text>
            </div>
            <Popconfirm
              title="Cancelar suscripción"
              description={`Se cancelarán los cobros automáticos y se eliminará tu tarjeta guardada.${finPeriodo ? ` Podrás seguir usando Lucía hasta el ${finPeriodo.format('DD/MM/YYYY')}.` : ''} ¿Deseas continuar?`}
              okText="Sí, cancelar"
              cancelText="No"
              okButtonProps={{ danger: true, loading: cancelling }}
              onConfirm={handleCancelSubscription}
            >
              <Button danger loading={cancelling} icon={<WarningOutlined />}>
                Cancelar suscripción
              </Button>
            </Popconfirm>
          </div>
        </Card>
      )}

      {/* Aviso de seguridad */}
      <div style={{ textAlign: 'center', marginTop: 20 }}>
        <Space>
          <LockOutlined style={{ color: colors.muted }} />
          <Text type="secondary" style={{ fontSize: 12 }}>
            Pagos seguros procesados por <strong>QPay Pro</strong> · Visa · Mastercard · PCI-DSS
          </Text>
          <WarningOutlined style={{ color: colors.muted }} />
          <Text type="secondary" style={{ fontSize: 12 }}>
            Tus datos de tarjeta nunca se almacenan en nuestros servidores
          </Text>
        </Space>
      </div>

    </div>
  )
}
