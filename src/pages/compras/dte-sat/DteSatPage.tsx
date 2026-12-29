import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { companiesApi } from '../../../api/companies'
import { useCompanyStore } from '../../../store/companyStore'
import { useNavigate } from 'react-router-dom'
import {
  Alert, Badge, Button, Card, Checkbox, DatePicker, Descriptions, Divider, Form, Input, InputNumber,
  message, Modal, Radio, Segmented, Select, Space, Spin, Steps, Switch, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ApiOutlined, BookOutlined, CheckCircleOutlined, CloudSyncOutlined,
  DeleteOutlined, EyeOutlined, FileTextOutlined, ReloadOutlined, RollbackOutlined,
  SearchOutlined, StopOutlined, SyncOutlined, TeamOutlined, ThunderboltOutlined, UserAddOutlined, WarningOutlined,
} from '@ant-design/icons'
import DocumentLink from '../../../components/DocumentLink'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import { useIsMobile } from '../../../hooks/useMediaQuery'
import dayjs, { Dayjs } from 'dayjs'
import {
  createSatDteVendor, deleteSatDte, reactivateSatDte,
  getSatDteDocuments, getSatDteJobs, getSatDteStats,
  getPurchaseOrders, getBills, postSatDte,
  resolveSatDteVendor, resubirR2SatDte,
  startSatDteImport, syncSatDteJob, getSatDteSugerencias, crearProveedoresAutomaticos, contabilizarReconocidos, type SugerenciaDte,
  type PurchaseOrder, type SatDte, type SatDteStatus, type SatImportJob,
  PAYMENT_TERMS_CONFIG,
} from '../../../api/compras'
import { getAccounts, type Account } from '../../../api/catalogo'
import { getOrganizationProfile } from '../../../api/configuracion'
import { getTaxes, type Tax } from '../../../api/impuestos'
import { getVendor, getVendors } from '../../../api/contactos'
import { getUnidadesActivas, type UnidadMedida } from '../../../api/unidades-medida'
import { getExchangeRateForDate } from '../../../api/monedas'
import { useCan } from '../../../auth/can'
import { colors } from '../../../styles/theme'
import { Etiqueta } from '../../../components/ui'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

const POLL_INTERVAL_MS = 20_000 // 20 segundos — polling para jobs en ejecución

/** Lo que duró la corrida en APIFY (inicio → fin que reporta APIFY), o null si no lo trae */
const segundosEnApify = (job: SatImportJob): number | null => {
  const inicio = job.rawResponse?.startedAt
  const fin = job.rawResponse?.finishedAt
  if (!inicio || !fin) return null
  const seg = dayjs(fin).diff(dayjs(inicio), 'second')
  return seg >= 0 ? seg : null
}

const duracionTexto = (seg: number) => seg >= 60 ? `${Math.floor(seg / 60)}m ${seg % 60}s` : `${seg}s`

const IDP_RATES_FE: Record<string, { label: string; rate: number }> = {
  super:    { label: 'Gasolina superior',      rate: 4.70 },
  regular:  { label: 'Gasolina regular',       rate: 4.60 },
  aviacion: { label: 'Gasolina de aviación',   rate: 4.70 },
  diesel:   { label: 'Diésel y gas oil',       rate: 1.30 },
  propano:  { label: 'Gas propano vehicular',  rate: 0.60 },
  bunker:   { label: 'Fuel oil / Bunker C',    rate: 0.55 },
  kerosina: { label: 'Kerosina (DPK)',         rate: 0.50 },
  other:    { label: 'Otros derivados',        rate: 0.50 },
}

// Palabras clave para adivinar el tipo de combustible IDP desde la descripción del
// ítem del DTE cuando el proveedor todavía no tiene uno registrado (primera compra
// de combustible a ese proveedor). Orden importa: los términos más específicos van
// primero para no confundirlos con "super"/"regular", que son más genéricos.
const IDP_TYPE_SIGNALS: Array<{ tipo: string; signals: string[] }> = [
  { tipo: 'diesel',   signals: ['diesel', 'diésel', 'gas oil'] },
  { tipo: 'propano',  signals: ['propano', 'glp'] },
  { tipo: 'bunker',   signals: ['bunker', 'búnker', 'fuel oil'] },
  { tipo: 'kerosina', signals: ['kerosina', 'kerosene', 'turbo'] },
  { tipo: 'aviacion', signals: ['aviación', 'aviacion', 'avjet', 'jet fuel', 'turbosina'] },
  { tipo: 'super',    signals: ['super', 'súper', 'superior'] },
  { tipo: 'regular',  signals: ['regular', 'corriente'] },
]

const detectarTipoCombustible = (dtes: SatDte[]): string | undefined => {
  const items = dtes.flatMap(d => (d.items ?? []) as any[])
  const texto = items.map(i => (i.descripcion ?? i.description ?? '').toLowerCase()).join(' ')
  if (!texto) return undefined
  return IDP_TYPE_SIGNALS.find(s => s.signals.some(kw => texto.includes(kw)))?.tipo
}

const statusConfig: Record<SatDteStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:    { label: 'Proveedor pendiente', color: 'gold',    icon: <WarningOutlined /> },
  ready:      { label: 'Listo',               color: colors.success,   icon: <CheckCircleOutlined /> },
  duplicate:  { label: 'Duplicado',           color: 'volcano', icon: <FileTextOutlined /> },
  posted:     { label: 'Contabilizado',        color: colors.action,    icon: <BookOutlined /> },
  error:      { label: 'Error',               color: colors.danger,     icon: <WarningOutlined /> },
}

const jobStatusConfig: Record<string, { label: string; color: string }> = {
  queued:    { label: 'En cola',    color: 'default' },
  running:   { label: 'Ejecutando', color: 'processing' },
  succeeded: { label: 'Finalizado', color: colors.success },
  failed:    { label: 'Error',      color: colors.danger },
}

function money(value: unknown, currency = 'GTQ') {
  const amount = Number(value ?? 0) || 0
  try {
    return new Intl.NumberFormat('es-GT', { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
  }
}

function getErrorMessage(err: unknown, fallback: string) {
  const data = (err as any)?.response?.data
  // NestJS custom filter: { error: { message: string | string[] } }
  // Algunos endpoints ponen message directo en data, otros dentro de data.error
  const raw = data?.message ?? data?.error?.message ?? (err as any)?.message
  if (Array.isArray(raw)) return raw.join(' · ')
  return (typeof raw === 'string' && raw) ? raw : fallback
}

export default function DteSatPage() {
  const navigate = useNavigate()
  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const isMobile = useIsMobile()
  const [form] = Form.useForm()
  const [documents, setDocuments] = useState<SatDte[]>([])
  const [jobs, setJobs] = useState<SatImportJob[]>([])
  const [stats, setStats] = useState<Record<string, { count: number; total: number }>>({})
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [syncingJob, setSyncingJob] = useState<string | null>(null)
  const [vendorActionId, setVendorActionId] = useState<string | null>(null)
  const [postingDte, setPostingDte] = useState<SatDte | null>(null)
  const [postLoading, setPostLoading] = useState(false)
  const [vendorModalDte, setVendorModalDte] = useState<SatDte | null>(null)
  const [createVendorLoading, setCreateVendorLoading] = useState(false)
  const [resubirId, setResubirId] = useState<string | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [taxes, setTaxes] = useState<Tax[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string | undefined>()
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const PAGE_SIZE = 200
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [postForm] = Form.useForm()
  const [vendorForm] = Form.useForm()

  // ── Stepper ────────────────────────────────────────────────────────────────
  const [stepperDte, setStepperDte]           = useState<SatDte | null>(null)
  // Documento en moneda extranjera: la póliza va en quetzales, con la tasa del día
  // de la factura. Se muestra antes de registrar para que no haya sorpresas.
  const [stepperTc, setStepperTc] = useState<{ rate: number; effectiveDate: string; source: string } | null>(null)
  const [stepperStep, setStepperStep]         = useState(0)
  const [stepperLoading, setStepperLoading]   = useState(false)
  const [stepperOcChoice, setStepperOcChoice]       = useState<'select' | 'skip' | 'reimbursement' | null>(null)
  const [stepperOcId, setStepperOcId]               = useState<string | undefined>()
  const [stepperPOs, setStepperPOs]                 = useState<PurchaseOrder[]>()
  const [stepperResult, setStepperResult]           = useState<{ invoice: any; dte: SatDte } | null>(null)
  const [stepperForm]                               = Form.useForm()
  const [stepperVendorForm]                         = Form.useForm()
  const [stepperVendorPayableMissing, setStepperVendorPayableMissing] = useState(false)
  const [vendors, setVendors] = useState<{ value: string; label: string; type?: string }[]>([])
  const [unidades, setUnidades] = useState<UnidadMedida[]>([])
  const activeCompany = useCompanyStore(st => st.activeCompany)
  const [satCredentials, setSatCredentials] = useState<{ satNit?: string; nivel?: 'empresa' | 'organizacion' }>({})

  // El NIT que se muestra (y con el que se importa) es el de la EMPRESA ACTIVA.
  // Leyéndolo de la organización, la bandeja de Mario decía «NIT 117457620
  // configurado» —el de Kaizen— y se importaban documentos de la otra empresa.
  // El nivel organización queda solo como respaldo para tenants de una sola empresa.
  useEffect(() => {
    let vigente = true
    const cargarCredenciales = async () => {
      const propio = activeCompany?.id
        ? await companiesApi.getSettings(activeCompany.id)
            .then((s: any) => s?.settingsJson?.satNit as string | undefined)
            .catch(() => undefined)
        : undefined
      if (!vigente) return
      if (propio) { setSatCredentials({ satNit: propio, nivel: 'empresa' }); return }
      const org = await getOrganizationProfile()
        .then((p: any) => p?.settings?.satNit as string | undefined)
        .catch(() => undefined)
      if (vigente) setSatCredentials({ satNit: org, nivel: org ? 'organizacion' : undefined })
    }
    cargarCredenciales()
    return () => { vigente = false }
  }, [activeCompany?.id])

  const [originalBills, setOriginalBills] = useState<{ value: string; label: string }[]>([])
  const [orgImpEsp, setOrgImpEsp] = useState<{ idpAccountCode?: string; timbrePrensaAccountCode?: string; turismoAccountCode?: string; tasaMunicipalAccountCode?: string; bomberosAccountCode?: string; timbrePrensaRate?: number; turismoRate?: number } | null>(null)
  const [stepperHasTimbre, setStepperHasTimbre] = useState(false)
  const [stepperHasTurismo, setStepperHasTurismo] = useState(false)
  // Tasa Municipal / Bomberos: se marcan solos cuando el XML los trae; el usuario puede
  // activarlos o quitarlos y ajustar el monto (mismas 4 opciones que el registro individual)
  const [stepperHasTasa, setStepperHasTasa] = useState(false)
  const [stepperHasBomberos, setStepperHasBomberos] = useState(false)
  const [stepperIsAnulado, setStepperIsAnulado] = useState(false)
  const [stepperTasaMunicipalAmount, setStepperTasaMunicipalAmount] = useState(0)
  const [stepperBomberosAmount, setStepperBomberosAmount] = useState(0)
  const [accountMode, setAccountMode] = useState<'expense' | 'asset' | 'all'>('expense')
  // Lo que el motor propone para este DTE (cuenta e IVA por línea, con su motivo)
  const [stepperSugerencia, setStepperSugerencia] = useState<SugerenciaDte | null>(null)

  // ── Batch (registro masivo) ────────────────────────────────────────────────
  type BatchRowStatus = 'pending' | 'processing' | 'ok' | 'skipped' | 'error' | 'excluded'
  interface BatchLineItem {
    descripcion?: string; description?: string
    cantidad?: string; precio_unitario?: string; total_linea?: string; iva?: string
    accountId?: string; accountLabel?: string
  }
  interface BatchRow {
    id: string; label: string; vendorName: string; dteRef: string
    total: number; moneda: string; status: BatchRowStatus
    accountId?: string; accountLabel?: string
    taxId?: string; taxLabel?: string
    invoiceType?: string
    idpType?: string; idpAccountId?: string
    ocType?: 'direct' | 'select' | 'reimbursement'
    employeeId?: string
    paymentTerms?: string; paymentTermsLabel?: string
    defaultUnit?: string
    accountingDate?: Dayjs
    dteItems?: BatchLineItem[]
    motivoCuenta?: string
    nivelSugerencia?: 'automatico' | 'revision' | 'bloqueado'
    sugerencia?: SugerenciaDte
    result?: string; error?: string; missing?: string
  }
  const [batchOpen,    setBatchOpen]    = useState(false)
  const [batchRows,    setBatchRows]    = useState<BatchRow[]>([])
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchLoading, setBatchLoading] = useState(false)
  const [selectedIds,  setSelectedIds]  = useState<string[]>([])

  // ── Bulk Vendor Registration ────────────────────────────────────────────────
  interface BulkVendorRow {
    dteId: string; nitEmisor: string; name: string
    payableAccountId?: string; paymentTerms: string
    expenseAccountId?: string; defaultPurchaseTaxId?: string
    status: 'pending' | 'processing' | 'ok' | 'error'
    errorMsg?: string; dteCount: number
    detectedType?: 'B' | 'S' | 'C' | 'mixed'
    motivoCuentaGasto?: string
  }
  const [bulkVendorOpen,    setBulkVendorOpen]    = useState(false)
  const [bulkVendorRows,    setBulkVendorRows]    = useState<BulkVendorRow[]>([])
  const [bulkVendorRunning, setBulkVendorRunning] = useState(false)
  const [bulkCommonPayable, setBulkCommonPayable] = useState<string | undefined>()
  const [bulkCommonTerms,   setBulkCommonTerms]   = useState('net_30')
  const [bulkCommonExpense, setBulkCommonExpense] = useState<string | undefined>()
  const [bulkCommonTax,     setBulkCommonTax]     = useState<string | undefined>()

  const isBatchable = (dte: SatDte) =>
    dte.status === 'ready' &&
    !['NCRE', 'NABN'].includes(((dte as any).tipoDocumento ?? '').toUpperCase())

  // ── Cuentas e impuestos ────────────────────────────────────────────────────
  useEffect(() => {
    getAccounts({ isActive: true, limit: 500 })
      .then((res: any) => setAccounts(Array.isArray(res) ? res : (res?.data ?? [])))
      .catch(() => {})
    getTaxes()
      .then((res: any) => {
        const list: Tax[] = Array.isArray(res) ? res : (res?.data ?? [])
        setTaxes(list.filter(t => t.applicability === 'purchases' || t.applicability === 'both'))
      })
      .catch(() => {})
    getVendors({ type: 'employee', limit: 100 })
      .then((res: any) => {
        const list = Array.isArray(res) ? res : (res?.data ?? [])
        setVendors(list.map((v: any) => ({ value: v.id, label: v.name, type: 'employee' })))
      })
      .catch(() => {})
    getUnidadesActivas()
      .then((list) => setUnidades(list))
      .catch(() => {})
    getOrganizationProfile()
      .then((p: any) => {
        const ie = p?.settings?.impuestosEspeciales
        if (ie) setOrgImpEsp({
          idpAccountCode:          ie.idp?.accountCode,
          timbrePrensaAccountCode: ie.timbre_prensa?.accountCode,
          turismoAccountCode:      ie.turismo?.accountCode,
          tasaMunicipalAccountCode: ie.tasa_municipal?.accountCode,
          bomberosAccountCode:     ie.bomberos?.accountCode,
          timbrePrensaRate:        ie.timbre_prensa?.rate ?? 0.5,
          turismoRate:             ie.turismo?.rate ?? 10,
        })
      })
      .catch(() => {})
  }, [])

  // ── Carga principal ────────────────────────────────────────────────────────

  const load = useCallback(async (silent = false, pageOverride?: number) => {
    if (!silent) setLoading(true)
    const currentPage = pageOverride ?? page
    try {
      const [docsRes, jobsRes, statsRes] = await Promise.all([
        getSatDteDocuments({ page: currentPage, limit: PAGE_SIZE, search: search || undefined, status: statusFilter }),
        getSatDteJobs({ limit: 10 }),
        getSatDteStats(),
      ])
      setDocuments(docsRes.data ?? [])
      setTotal((docsRes as any)?.meta?.total ?? docsRes.total ?? 0)
      setJobs(jobsRes.data ?? [])
      setStats(statsRes ?? {})
    } finally {
      if (!silent) setLoading(false)
    }
  }, [search, statusFilter, page])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  // ── Auto-polling para jobs en ejecución ────────────────────────────────────
  // Mientras haya algún job en estado "running", se sincroniza automáticamente
  // cada 20 segundos. El polling se detiene cuando todos terminan.

  const hasRunningJobs = jobs.some(j => j.status === 'running')

  useEffect(() => {
    if (hasRunningJobs) {
      pollRef.current = setInterval(async () => {
        const running = jobs.filter(j => j.status === 'running')
        for (const job of running) {
          try {
            const updated = await syncSatDteJob(job.id)
            if (updated.status === 'succeeded') {
              message.success(`APIFY completó: ${updated.importedCount} nuevos DTEs importados`)
            } else if (updated.status === 'failed') {
              message.error(`APIFY falló: ${updated.errorMessage ?? 'error desconocido'}`)
            }
          } catch { /* silencioso durante polling */ }
        }
        await load(true)
      }, POLL_INTERVAL_MS)
    } else {
      if (pollRef.current) {
        clearInterval(pollRef.current)
        pollRef.current = null
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [hasRunningJobs, jobs, load])

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleImport = async (values: { range: [Dayjs, Dayjs] }) => {
    if (!satCredentials.satNit) {
      message.error('Configura el NIT SAT en Configuración → Configuración fiscal antes de importar')
      return
    }
    setImporting(true)
    try {
      const job = await startSatDteImport({
        fechaInicio: values.range[0].format('YYYY-MM-DD'),
        fechaFin: values.range[1].format('YYYY-MM-DD'),
      })
      message.success(`Importación SAT iniciada — Run APIFY: ${job.apifyRunId ?? job.id}`)
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo iniciar la importación'))
    } finally {
      setImporting(false)
    }
  }

  const handleSync = async (job: SatImportJob) => {
    setSyncingJob(job.id)
    try {
      const updated = await syncSatDteJob(job.id)
      if (updated.status === 'succeeded') {
        message.success(
          `Sincronización completa: ${updated.importedCount} nuevos, ` +
          `${updated.duplicateCount} duplicados` +
          ((updated as any).errorCount > 0 ? `, ${(updated as any).errorCount} errores` : '')
        )
      } else if (updated.status === 'failed') {
        message.error(updated.errorMessage ?? 'El run APIFY falló')
      } else {
        message.info('APIFY sigue ejecutando — se sincronizará automáticamente cada 20 segundos.')
      }
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo sincronizar APIFY'))
    } finally {
      setSyncingJob(null)
    }
  }

  // ── Totales ────────────────────────────────────────────────────────────────

  const handleResolveVendor = async (row: SatDte) => {
    setVendorActionId(row.id)
    try {
      const result = await resolveSatDteVendor(row.id)
      if (result?.vendor) {
        message.success('Proveedor vinculado al DTE SAT')
      } else {
        message.info('No se encontro proveedor con ese NIT. Puedes crearlo desde el DTE.')
      }
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo resolver el proveedor'))
    } finally {
      setVendorActionId(null)
    }
  }

  const handlePost = async (values: {
    concepto: string
    taxId?: string
    accountId?: string
    paymentTerms: string
    accountingDate?: Dayjs
  }) => {
    if (!postingDte) return
    setPostLoading(true)
    try {
      const result = await postSatDte(postingDte.id, {
        taxId:          values.taxId,
        accountId:      values.accountId,
        paymentTerms:   values.paymentTerms,
        accountingDate: values.accountingDate?.format('YYYY-MM-DD'),
        notes:          values.concepto,
      })
      message.success(`DTE contabilizado — Factura ${result.invoice.invoiceNumber} creada`)
      setPostingDte(null)
      postForm.resetFields()
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo contabilizar el DTE'))
    } finally {
      setPostLoading(false)
    }
  }

  const handleCreateVendor = (row: SatDte) => {
    vendorForm.setFieldsValue({ name: row.nombreEmisor ?? '', payableAccountId: undefined })
    setVendorModalDte(row)
  }

  const handleCreateVendorSubmit = async (values: { name?: string; payableAccountId?: string }) => {
    if (!vendorModalDte) return
    setCreateVendorLoading(true)
    try {
      await createSatDteVendor(vendorModalDte.id, {
        name: values.name || undefined,
        payableAccountId: values.payableAccountId,
      })
      message.success('Proveedor creado y vinculado al DTE SAT')
      setVendorModalDte(null)
      vendorForm.resetFields()
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo crear el proveedor'))
    } finally {
      setCreateVendorLoading(false)
    }
  }

  const handleDeleteDte = (row: SatDte) => {
    const hasInvoice = !!row.purchaseInvoiceId
    Modal.confirm({
      title: 'Eliminar DTE de la bandeja',
      content: (
        <div>
          {hasInvoice && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 10, fontSize: 12 }}
              message="Este DTE ya fue contabilizado. La factura de proveedor NO se elimina — debes hacerlo manualmente desde Compras → Facturas de Proveedor antes de reimportar."
            />
          )}
          <Text>¿Eliminar <Text strong>{row.nombreEmisor}</Text> ({row.serie}/{row.numeroDte}) de la bandeja?</Text>
          <br />
          <Text type="secondary" style={{ fontSize: 12 }}>
            Al eliminar, podrás volver a importar el mismo DTE desde SAT.
          </Text>
        </div>
      ),
      okText: 'Eliminar',
      okButtonProps: { danger: true },
      cancelText: 'Cancelar',
      async onOk() {
        try {
          await deleteSatDte(row.id)
          message.success('DTE eliminado de la bandeja')
          await load()
        } catch (err: unknown) {
          message.error(getErrorMessage(err, 'No se pudo eliminar el DTE'))
        }
      },
    })
  }

  const handleReactivate = (row: SatDte) => {
    Modal.confirm({
      title: 'Reactivar DTE para re-procesarlo',
      content: (
        <div>
          <Alert type="info" showIcon style={{ marginBottom: 10, fontSize: 12 }}
            message="Usa esta opción si eliminaste la factura vinculada y necesitas volver a contabilizarla." />
          <Text>¿Reactivar <Text strong>{row.nombreEmisor}</Text> ({row.serie}/{row.numeroDte})?</Text>
          <br />
          <Text type="secondary" style={{ fontSize: 12 }}>
            El DTE volverá al estado "Listo para procesar" y podrás generar una nueva factura.
          </Text>
        </div>
      ),
      okText: 'Reactivar',
      cancelText: 'Cancelar',
      async onOk() {
        try {
          await reactivateSatDte(row.id)
          message.success('DTE reactivado — ya puedes procesarlo nuevamente')
          await load()
        } catch (err: unknown) {
          message.error(getErrorMessage(err, 'No se pudo reactivar el DTE'))
        }
      },
    })
  }

  const handleResubirR2 = async (row: SatDte) => {
    setResubirId(row.id)
    try {
      await resubirR2SatDte(row.id)
      message.success('Documentos subidos a R2 correctamente')
      await load()
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudieron re-subir los documentos. Las URLs APIFY pueden haber expirado — reimporta el período.'))
    } finally {
      setResubirId(null)
    }
  }

  // ── Stepper handlers ───────────────────────────────────────────────────────
  // La memoria de registro por proveedor (cuenta de gasto, IVA, tipo de factura,
  // tipo de combustible) vive en el proveedor mismo — expenseAccountId,
  // defaultPurchaseTaxId, defaultInvoiceType, defaultIdpType — y el backend la
  // actualiza sola al contabilizar (DteSatService.postDte). Antes vivía en
  // localStorage (dte_compras_prefs_<vendorId>): solo la veía quien la había
  // guardado, en ese mismo navegador.

  // Tipo de factura a partir del DTE: tipo de documento SAT (FPEQ/FCAP → pequeño contribuyente,
  // FESP → factura especial, RDON → donación, RECI → exenta) y, para FACT/FCAM/N/C, los ítems
  // (bien_o_servicio: todos S → servicios; combustible por señales → fuel). `seguro` = el DTE lo
  // determina sin ambigüedad; solo si no es seguro (ítems mixtos) manda la preferencia guardada.
  const tipoFacturaDesdeDte = (d: SatDte): { tipo: string; seguro: boolean } => {
    const td = ((d as any).tipoDocumento ?? '').toUpperCase()
    const items: any[] = Array.isArray(d.items) ? d.items : []
    const tipos = items.map(i => (i.bien_o_servicio ?? 'B') as string)
    const todosS = items.length > 0 && tipos.every(t => t === 'S')
    const todosB = items.length > 0 && tipos.every(t => t === 'B')
    const texto = `${(d.nombreEmisor ?? '').toLowerCase()} ${items.map(i => (i.descripcion ?? i.description ?? '').toLowerCase()).join(' ')}`
    const esCombustible = EXPENSE_RULES.find(r => r.type === 'C')?.signals.some(s => texto.includes(s)) ?? false
    const esNC = ['NCRE', 'NABN'].includes(td)
    if (!esNC) {
      if (['FPEQ', 'FCAP', 'FAPE'].includes(td)) return { tipo: 'small_taxpayer', seguro: true }
      if (td === 'FESP') return { tipo: 'special',  seguro: true }
      if (td === 'RDON') return { tipo: 'donation', seguro: true }
      if (td === 'RECI') return { tipo: 'exempt',   seguro: true }
    }
    if (esCombustible) return { tipo: 'fuel', seguro: true }
    if (todosS) return { tipo: 'services', seguro: true }
    if (todosB) return { tipo: 'goods', seguro: true }
    return { tipo: 'goods', seguro: false }
  }

  const openStepper = async (row: SatDte) => {
    const lineas: any[] = Array.isArray(row.items) ? row.items : []
    const autoConcepto = lineas.length > 0
      ? lineas.map(l => l.descripcion || l.description).filter(Boolean).join(' / ')
      : ''
    setStepperDte(row)
    setStepperStep(0)
    setStepperTc(null)
    const monedaDte = (row.moneda ?? 'GTQ').toUpperCase()
    if (monedaDte !== 'GTQ') {
      const fecha = row.fechaEmision ? dayjs(row.fechaEmision).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD')
      getExchangeRateForDate(monedaDte, fecha)
        .then(r => setStepperTc({
          rate: Number(r.officialRate ?? (r.rate > 0 ? 1 / r.rate : 0)),
          effectiveDate: r.effectiveDate,
          source: r.source,
        }))
        .catch(() => setStepperTc(null))
    }
    setStepperOcChoice(null)
    setStepperOcId(undefined)
    setStepperPOs(undefined)
    setStepperResult(null)
    setStepperHasTimbre(false)
    setStepperHasTurismo(false)
    // Pre-marcar anulada si el portal SAT la reporta anulada → se registrará con Q0.
    setStepperIsAnulado(!!row.anulado)
    setAccountMode('expense')

    // Impuestos adicionales REALES parseados por el backend (NombreCorto del XML).
    // Ya no se usa el gap heurístico, que confundía el IDP y las líneas exentas.
    setStepperTasaMunicipalAmount(Number((row as any).tasaMunicipal ?? 0))
    setStepperBomberosAmount(Number((row as any).bomberos ?? 0))
    setStepperHasTasa(Number((row as any).tasaMunicipal ?? 0) > 0)
    setStepperHasBomberos(Number((row as any).bomberos ?? 0) > 0)
    const tipoAuto = tipoFacturaDesdeDte(row)

    // Limpiar completamente el formulario para no heredar campos del DTE anterior
    stepperForm.resetFields()

    // Pre-llenar desde datos maestros del proveedor — términos, cuenta de gasto, IVA,
    // y la "memoria" del último registro (tipo de factura / tipo de combustible),
    // que el backend actualiza sola cada vez que se contabiliza un DTE de este
    // proveedor (ver DteSatService.postDte). Ya no depende de localStorage: es la
    // misma memoria la vea quien la vea, desde cualquier dispositivo.
    let vendorPaymentTerms = 'immediate'
    let vendorExpenseAccountId: string | undefined
    let vendorDefaultTaxId: string | undefined
    let vendorDefaultInvoiceType: string | undefined
    let vendorDefaultIdpType: string | undefined
    if (row.vendorId) {
      try {
        const vendor = await getVendor(row.vendorId) as any
        if (vendor?.paymentTerms)         vendorPaymentTerms       = vendor.paymentTerms
        if (vendor?.expenseAccountId)     vendorExpenseAccountId   = vendor.expenseAccountId
        if (vendor?.defaultPurchaseTaxId) vendorDefaultTaxId       = vendor.defaultPurchaseTaxId
        if (vendor?.defaultInvoiceType)   vendorDefaultInvoiceType = vendor.defaultInvoiceType
        if (vendor?.defaultIdpType)       vendorDefaultIdpType     = vendor.defaultIdpType
        setStepperVendorPayableMissing(!vendor?.payableAccountId)
      } catch { setStepperVendorPayableMissing(false) }
    } else {
      setStepperVendorPayableMissing(false)
    }

    // El motor de sugerencias manda: la cuenta sale del historial de la empresa, con
    // su motivo. La memoria del proveedor y el tipo deducido del DTE quedan de respaldo.
    let sugerencia: SugerenciaDte | null = null
    try {
      sugerencia = await getSatDteSugerencias(row.id)
    } catch { /* sin sugerencia: se llena como antes */ }
    setStepperSugerencia(sugerencia)
    const lineaConCuenta = sugerencia?.lineas.find(l => l.cuentaId)

    const baseVals: Record<string, any> = {
      // El DTE manda cuando es inequívoco (tipoAuto.seguro); si no (ítems mixtos),
      // gana la memoria del proveedor sobre el "bienes" por defecto.
      invoiceType:    tipoAuto.seguro ? tipoAuto.tipo : (vendorDefaultInvoiceType ?? tipoAuto.tipo),
      taxId:          sugerencia?.lineas[0]?.taxId ?? vendorDefaultTaxId,
      paymentTerms:   vendorPaymentTerms,
      accountingDate: row.fechaEmision ? dayjs(row.fechaEmision) : dayjs(),
      concepto:       autoConcepto,
      accountId:      lineaConCuenta?.cuentaId ?? vendorExpenseAccountId,
      idpType:        vendorDefaultIdpType,
    }

    stepperForm.setFieldsValue(baseVals)
    stepperVendorForm.setFieldsValue({ name: row.nombreEmisor ?? '', paymentTerms: 'net_30' })
  }

  const handleStepperResolveVendor = async () => {
    if (!stepperDte) return
    setStepperLoading(true)
    try {
      const result = await resolveSatDteVendor(stepperDte.id)
      if (result?.dte) setStepperDte(result.dte as SatDte)
      if (!result?.vendor) {
        message.info('No se encontró proveedor — puedes crearlo abajo.')
      } else {
        // También vincular los demás DTEs del mismo NIT que estén pendientes
        const sameNitPending = documents.filter(d =>
          d.id !== stepperDte.id &&
          d.nitEmisor === stepperDte.nitEmisor &&
          d.status === 'pending',
        )
        let autoLinked = 0
        for (const dte of sameNitPending) {
          try { await resolveSatDteVendor(dte.id); autoLinked++ } catch { /* silencioso */ }
        }
        if (autoLinked > 0) message.success(`Proveedor vinculado a ${autoLinked + 1} DTE(s) del mismo NIT`)
      }
      await load(true)
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo buscar el proveedor'))
    } finally {
      setStepperLoading(false)
    }
  }

  const handleStepperCreateVendor = async (values: { name?: string; payableAccountId?: string; expenseAccountId?: string; defaultPurchaseTaxId?: string; paymentTerms?: string }) => {
    if (!stepperDte) return
    setStepperLoading(true)
    try {
      const result = await createSatDteVendor(stepperDte.id, {
        name:                values.name,
        payableAccountId:    values.payableAccountId,
        expenseAccountId:    values.expenseAccountId,
        defaultPurchaseTaxId: values.defaultPurchaseTaxId,
        paymentTerms:        values.paymentTerms,
      })
      if ((result as any)?.dte) setStepperDte((result as any).dte as SatDte)
      setStepperVendorPayableMissing(!values.payableAccountId)

      // Auto-vincular todos los demás DTEs del mismo NIT que aún están pendientes
      const sameNitPending = documents.filter(d =>
        d.id !== stepperDte.id &&
        d.nitEmisor === stepperDte.nitEmisor &&
        d.status === 'pending',
      )
      let autoLinked = 0
      for (const dte of sameNitPending) {
        try { await resolveSatDteVendor(dte.id); autoLinked++ } catch { /* silencioso */ }
      }

      message.success(
        autoLinked > 0
          ? `Proveedor creado y vinculado a ${autoLinked + 1} DTE(s) del mismo NIT`
          : 'Proveedor creado y vinculado',
      )
      await load(true)
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo crear el proveedor'))
    } finally {
      setStepperLoading(false)
    }
  }

  const loadOriginalBills = (vendorId: string) => {
    getBills({ vendorId, limit: 100 })
      .then(res => {
        const list = res?.data ?? []
        setOriginalBills(
          list
            .filter((b: any) => b.invoiceType !== 'credit_note')
            .map((b: any) => ({
              value: b.id,
              label: `${b.invoiceNumber} — Q ${Number(b.total ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2 })} (${b.status})`,
            }))
        )
      })
      .catch(() => {})
  }

  const handleEnterOcStep = async () => {
    if (!stepperDte?.vendorId || stepperPOs !== undefined) return
    try {
      const res = await getPurchaseOrders({ limit: 50 }) as any
      const all: PurchaseOrder[] = res?.data ?? res ?? []
      setStepperPOs(all.filter(po => po.vendorId === stepperDte.vendorId && ['sent', 'received'].includes(po.status)))
    } catch { setStepperPOs([]) }
  }

  const handleStepperPost = async (values: {
    concepto: string; taxId?: string; invoiceType?: string; accountId?: string; paymentTerms: string
    accountingDate?: Dayjs; employeeId?: string; idpAccountId?: string; idpType?: string; defaultUnit?: string
    originalInvoiceId?: string; creditNoteReason?: string
    timbrePrensaAccountId?: string; turismoAccountId?: string
    tasaMunicipalAccountId?: string; bomberosAccountId?: string
  }) => {
    if (!stepperDte) return
    setStepperLoading(true)
    try {
      const isNC = ['NCRE', 'NABN'].includes(((stepperDte as any).tipoDocumento ?? '').toUpperCase())
      const isReimbursement = stepperOcChoice === 'reimbursement'
      const invType = values.invoiceType ?? 'goods'
      // Base gravable para Timbre/Turismo: extraer desde IVA del DTE (totalIva / 0.12)
      // NO usar subtotal: cuando hay Turismo, subtotal = total − IVA incluye el turismo → base inflada
      const dteIva      = Number(stepperDte.totalIva ?? 0)
      const dteSubtotal = dteIva > 0
        ? Math.round((dteIva / 0.12) * 100) / 100
        : Number(stepperDte.subtotal ?? 0)
      const timbreRate  = orgImpEsp?.timbrePrensaRate ?? 0.5
      const turismoRate = orgImpEsp?.turismoRate ?? 10
      const timbrePrensaAmount = (invType === 'services' && stepperHasTimbre)
        ? Math.round(dteSubtotal * (timbreRate / 100) * 100) / 100 : 0
      const turismoAmount = (invType === 'services' && stepperHasTurismo)
        ? Math.round(dteSubtotal * (turismoRate / 100) * 100) / 100 : 0
      const result = await postSatDte(stepperDte.id, {
        invoiceType:         invType,
        exchangeRate:        stepperTc?.rate,
        taxId:               stepperIsAnulado ? undefined : values.taxId,
        accountId:           values.accountId,
        paymentTerms:        values.paymentTerms,
        accountingDate:      values.accountingDate?.format('YYYY-MM-DD'),
        notes:               values.concepto,
        purchaseOrderId:     isReimbursement || isNC ? undefined : stepperOcId,
        isExpenseReimbursement: isReimbursement,
        employeeId:          isReimbursement ? values.employeeId : undefined,
        idpAccountId:        invType === 'fuel' ? values.idpAccountId : undefined,
        idpType:             invType === 'fuel' ? values.idpType : undefined,
        defaultUnit:         values.defaultUnit,
        originalInvoiceId:   isNC ? values.originalInvoiceId : undefined,
        creditNoteReason:    isNC ? values.creditNoteReason : undefined,
        timbrePrensaAmount:     timbrePrensaAmount || undefined,
        timbrePrensaAccountId:  timbrePrensaAmount > 0 ? values.timbrePrensaAccountId : undefined,
        turismoAmount:          turismoAmount || undefined,
        turismoAccountId:       turismoAmount > 0 ? values.turismoAccountId : undefined,
        // Tasa Municipal / Bomberos: el monto viene del XML (NombreCorto) y el usuario puede
        // ajustarlo o desactivar la opción. Activo → se envía el monto (0 = el backend lo toma
        // del XML); desactivado → 0 explícito para que el backend NO lo parsee del XML.
        tasaMunicipalAmount:    stepperIsAnulado ? undefined : (stepperHasTasa ? (stepperTasaMunicipalAmount || undefined) : 0),
        tasaMunicipalAccountId: stepperHasTasa ? values.tasaMunicipalAccountId : undefined,
        bomberosAmount:         stepperIsAnulado ? undefined : (stepperHasBomberos ? (stepperBomberosAmount || undefined) : 0),
        bomberosAccountId:      stepperHasBomberos ? values.bomberosAccountId : undefined,
        forceZeroAmount:        stepperIsAnulado || undefined,
        sugerencia:             stepperSugerencia ?? undefined,
      })
      // La memoria (cuenta, IVA, tipo de factura, tipo de combustible) la actualiza
      // el backend en el proveedor — ver comentario en openStepper().
      setStepperResult(result)
      if (result?.dte) setStepperDte(result.dte as SatDte)
      await load(true)
      setStepperStep(4)
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudo contabilizar el DTE'))
    } finally {
      setStepperLoading(false)
    }
  }

  // ── Registro masivo ────────────────────────────────────────────────────────
  const openBatchModal = async (overrideDtes?: SatDte[]) => {
    const dtes = overrideDtes ?? documents.filter(d => selectedIds.includes(d.id) && isBatchable(d))
    if (!dtes.length) { message.warning('Selecciona al menos un DTE listo para procesar'); return }
    setBatchLoading(true)
    setBatchOpen(true)
    const rows: BatchRow[] = []
    for (const d of dtes) {
      let accountId: string | undefined
      let taxId: string | undefined
      let paymentTerms: string | undefined
      let vendorInvoiceType: string | undefined
      let vendorIdpType: string | undefined
      // Datos maestros del proveedor — es la memoria del último registro de este
      // proveedor (DteSatService.postDte la actualiza sola al contabilizar), no
      // localStorage: la ve cualquier usuario, desde cualquier dispositivo.
      if (d.vendorId) {
        try {
          const v = await getVendor(d.vendorId) as any
          accountId         = v?.expenseAccountId ?? undefined
          taxId             = v?.defaultPurchaseTaxId ?? undefined
          paymentTerms      = v?.paymentTerms ?? 'immediate'
          vendorInvoiceType = v?.defaultInvoiceType ?? undefined
          vendorIdpType     = v?.defaultIdpType ?? undefined
        } catch { /* el proveedor solo aporta valores por defecto: sin él se usan los del formulario */ }
      }
      // El motor manda: la cuenta sale del historial de la empresa (proveedor + concepto).
      // La memoria del proveedor queda de respaldo cuando no hay evidencia.
      const sugerencia = await getSatDteSugerencias(d.id).catch(() => null)
      const lineaSugerida = sugerencia?.lineas.find(l => l.cuentaId)
      if (lineaSugerida?.cuentaId) accountId = lineaSugerida.cuentaId
      if (sugerencia?.lineas[0]?.taxId) taxId = sugerencia.lineas[0].taxId

      const accObj = accounts.find(a => a.id === accountId)
      const taxObj = taxes.find(t => t.id === taxId)
      const idpAcc = orgImpEsp?.idpAccountCode ? accounts.find(a => a.code === orgImpEsp!.idpAccountCode) : undefined
      const dteItems: BatchLineItem[] = (d.items ?? []).map((it, idx) => {
        const cuentaLinea = sugerencia?.lineas.find(l => l.indice === idx)?.cuentaId ?? accountId
        const cuentaObj   = accounts.find(a => a.id === cuentaLinea)
        return {
          ...it,
          accountId: cuentaLinea,
          accountLabel: cuentaObj ? `${cuentaObj.code} — ${cuentaObj.name}` : undefined,
        }
      })
      // Auto-detect tipo factura y unidad desde los items del DTE (bien_o_servicio / unidad_medida)
      const firstItem = (d.items as any[])?.[0]
      // El DTE manda cuando es inequívoco (tipo SAT + ítems); si no (ítems mixtos),
      // gana la memoria del proveedor sobre el "bienes" por defecto.
      const tipoAutoFila = tipoFacturaDesdeDte(d)
      const autoInvoiceType = tipoAutoFila.seguro ? tipoAutoFila.tipo : (vendorInvoiceType ?? tipoAutoFila.tipo)
      const autoDefaultUnit = firstItem?.unidad_medida ?? undefined
      // Tipo de combustible: memoria del proveedor primero; si es la primera vez que
      // le compramos combustible (proveedor sin memoria todavía), se adivina por
      // palabra clave en la descripción del ítem — nunca se deja en blanco sin intentar.
      const autoIdpType = autoInvoiceType === 'fuel' ? (vendorIdpType ?? detectarTipoCombustible([d])) : undefined
      // Sin impuesto válido (proveedor sin default): el de la lista por código según el
      // tipo detectado — mismo criterio del registro individual (RG-C02 servicios /
      // RG-C01 bienes). Así el masivo siempre muestra con qué impuesto va.
      const taxIdFinal  = taxObj ? taxId : taxes.find(t => t.code === (autoInvoiceType === 'services' ? 'RG-C02' : 'RG-C01'))?.id
      const taxObjFinal = taxes.find(t => t.id === taxIdFinal)
      rows.push({
        id: d.id,
        label: `${d.nombreEmisor ?? 'Sin nombre'} · ${d.serie ?? '—'}/${d.numeroDte ?? '—'}`,
        vendorName: d.nombreEmisor ?? 'Sin nombre',
        dteRef: `${d.serie ?? '—'} / ${d.numeroDte ?? '—'}`,
        total: Number(d.total),
        moneda: d.moneda ?? 'GTQ',
        status: 'pending',
        accountId,
        accountLabel: accObj ? `${accObj.code} — ${accObj.name}` : accountId ? '(cuenta configurada)' : undefined,
        taxId: taxIdFinal,
        taxLabel: taxObjFinal ? (taxObjFinal.subtype === 'exempt' ? `Exento — ${taxObjFinal.name}` : `${Number(taxObjFinal.rate)}% — ${taxObjFinal.name}`) : undefined,
        invoiceType: autoInvoiceType,
        defaultUnit: autoDefaultUnit,
        idpType: autoIdpType,
        idpAccountId: idpAcc?.id,
        ocType: 'direct',
        paymentTerms: paymentTerms ?? 'immediate',
        paymentTermsLabel: PAYMENT_TERMS_CONFIG[(paymentTerms ?? 'immediate') as keyof typeof PAYMENT_TERMS_CONFIG] ?? paymentTerms ?? 'Inmediato',
        accountingDate: d.fechaEmision ? dayjs(d.fechaEmision) : dayjs(),
        dteItems,
        motivoCuenta:    lineaSugerida?.motivoCuenta ?? sugerencia?.lineas[0]?.motivoCuenta,
        nivelSugerencia: sugerencia?.nivel,
        sugerencia:      sugerencia ?? undefined,
        missing: !accountId ? 'Falta cuenta de gasto — configúrala en el maestro del proveedor' : undefined,
      })
    }
    setBatchRows(rows)
    setBatchLoading(false)
  }

  const handleBatchPost = async () => {
    const processable = batchRows.filter(r => !r.missing)
    if (!processable.length) { message.error('Ningún DTE tiene datos completos para procesar'); return }
    setBatchRunning(true)
    for (const row of batchRows) {
      if (row.missing || row.status === 'excluded') continue
      setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, status: 'processing' } : r))
      try {
        const dte = documents.find(d => d.id === row.id)!
        const multiLine = (row.dteItems?.length ?? 0) > 1
        const result = await postSatDte(row.id, {
          taxId:                  row.taxId,
          invoiceType:            row.invoiceType,
          accountId:              row.accountId,
          paymentTerms:           row.paymentTerms ?? 'immediate',
          defaultUnit:            row.defaultUnit,
          accountingDate:         row.accountingDate?.format('YYYY-MM-DD'),
          isExpenseReimbursement: row.ocType === 'reimbursement',
          employeeId:             row.ocType === 'reimbursement' ? row.employeeId : undefined,
          idpType:                row.invoiceType === 'fuel' ? row.idpType : undefined,
          idpAccountId:           row.invoiceType === 'fuel' ? row.idpAccountId : undefined,
          lineAccounts:           multiLine
            ? row.dteItems!.map((item, idx) => ({ index: idx, accountId: item.accountId ?? row.accountId ?? '' }))
            : undefined,
          sugerencia:             row.sugerencia,
        })
        // La memoria (cuenta, IVA, tipo de factura, tipo de combustible) la actualiza
        // el backend en el proveedor — ver comentario en openBatchModal().
        setBatchRows(prev => prev.map(r => r.id === row.id
          ? { ...r, status: 'ok', result: result.invoice?.invoiceNumber ?? 'OK' }
          : r))
      } catch (err) {
        const errMsg = getErrorMessage(err, 'Error al registrar')
        const alreadyExists = errMsg.includes('Ya existe una factura')
        setBatchRows(prev => prev.map(r => r.id === row.id
          ? { ...r, status: alreadyExists ? 'skipped' : 'error', error: alreadyExists ? 'Esta factura ya estaba registrada' : errMsg }
          : r))
      }
    }
    setBatchRunning(false)
    setSelectedIds([])
    await load(true)
  }

  // Reglas de inferencia: señales en nombre del proveedor o descripción de ítems → keywords de cuenta de gasto
  // Orden importa: la primera regla que coincide gana
  const EXPENSE_RULES: { signals: string[]; accountKw: string[]; taxCode?: string; type?: 'B' | 'S' | 'C' }[] = [
    // Combustibles (también determina impuesto RG-C08)
    { signals: ['combustible','gasolina','diesel','diésel','bunker','kerosina','propano','petróleo','petroleo','gasolinera','estación de servicio','puma energy','texaco','shell','uno energy','despensa familiar combusti'],
      accountKw: ['combustible','gasolina','diesel','petróleo','petroleo'], taxCode: 'RG-C08', type: 'C' },
    // Energía eléctrica
    { signals: ['eléctrica','electrica','eegsa','energuate','deorsa','deocsa','distribuidora de electricidad','energía eléctrica','consumo de energía'],
      accountKw: ['energía','electricidad','luz y energía','luz y fuerza','energia electrica'] },
    // Agua
    { signals: ['agua','empagua','infom','acueducto','aguas','servicio de agua'],
      accountKw: ['agua','servicio de agua'] },
    // Seguros y pólizas
    { signals: ['seguro','seguros','aseguradora','reaseguro','póliza','poliza','mapfre','qualitas','bantrab seguros','g&t seguros','general de seguros','la reforma','el roble'],
      accountKw: ['seguro','póliza','poliza','prima de seguro'] },
    // Telecomunicaciones / Internet
    { signals: ['comunicaciones','claro','tigo','telgua','movistar','telefónica','telefonica','internet','celular','telefonía','telefonia','cable','fibra óptica','servicio telefónico','los olivos','comunicacion'],
      accountKw: ['teléfono','telefono','internet','comunicacion','celular','telefonía'] },
    // Alquiler / Arrendamiento
    { signals: ['arrendamiento','alquiler','arrendadora','bienes raíces','inmobiliaria','renta de','alquiler de'],
      accountKw: ['arrendamiento','alquiler','renta'] },
    // Publicidad y Marketing
    { signals: ['publicidad','marketing','medios','prensa libre','nuestro diario','periódico','radio','televisión','television','agencia de publicidad','banner','señal'],
      accountKw: ['publicidad','propaganda','marketing','mercadeo'] },
    // Transporte y Fletes
    { signals: ['transporte','flete','courier','dhl','fedex','ups','guatex','cargo','envío','mensajería','mensajeria','distribución'],
      accountKw: ['transporte','flete','envío','envio','courier','mensajería'] },
    // Mantenimiento y Reparaciones
    { signals: ['mantenimiento','reparación','reparacion','servicio técnico','tecnico','instalación','instalacion','plomero','electricista','pintura'],
      accountKw: ['mantenimiento','reparación','reparacion','conservacion'] },
    // Papelería y Útiles de Oficina
    { signals: ['papelería','papeleria','librería','libreria','imprenta','office depot','staples','útiles de oficina','suministros de oficina','impresos','formularios'],
      accountKw: ['papelería','papeleria','útiles de oficina','utiles de oficina','suministro'] },
    // Servicios profesionales / Honorarios
    { signals: ['abogado','notario','jurídico','juridico','legal','bufete','firma legal','consultoría legal','escritura','asesoría'],
      accountKw: ['honorario','legal','jurídico','juridico','asesoría legal','servicio profesional'] },
    // Auditoría / Contabilidad
    { signals: ['auditor','contabilidad','contador','auditoria','auditoría','firma de auditores','deloitte','kpmg','pwc','ernst'],
      accountKw: ['honorario','auditoría','auditoria','contabilidad'] },
    // Alimentación / Viáticos
    { signals: ['restaurante','comida','catering','alimentación','alimentos','cafetería','cafeteria','viveres','víveres','supermercado','walmart','paiz','la torre','maxi','pollo campero','campero','industrias de hamburguesas','hamburguesa','prismart'],
      accountKw: ['alimentación','alimentacion','comida','restaurante','viático','viatico'] },
    // Gastos menores / Misceláneos (tiendas varias, uso doméstico)
    { signals: ['dollar city','dollarcity','cemaco','típica','tipica','mercado','bazar','ferretería','ferreteria','truper','multimax','quetzal'],
      accountKw: ['gastos menor','útiles','utiles','misceláneo','miscela','varios'] },
  ]

  // Crea de una vez los proveedores que faltan, con lo que propone el motor.
  // Lo que no se puede crear (sin cuenta por pagar de dónde copiar, DTE sin NIT)
  // se queda pendiente y se dice por qué, para resolverlo en el registro masivo.
  const [creandoProveedores, setCreandoProveedores] = useState(false)
  const crearProveedoresPendientes = async () => {
    setCreandoProveedores(true)
    try {
      const r = await crearProveedoresAutomaticos()
      if (r.creados.length > 0) {
        message.success(`${r.creados.length} proveedor(es) creados: ${r.creados.map(c => c.nombre).join(', ')}`, 8)
      }
      r.omitidos.slice(0, 5).forEach(o => message.warning(`${o.nombre || o.nit}: ${o.motivo}`, 8))
      if (r.creados.length === 0 && r.omitidos.length === 0) message.info('No hay proveedores pendientes de crear')
      await load(true)
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'No se pudieron crear los proveedores'))
    } finally { setCreandoProveedores(false) }
  }

  // Registra de una vez las facturas listas que Lucía reconoce (la cuenta de la
  // última factura del proveedor o un historial suficiente). Las demás quedan en
  // la bandeja y se dice por qué.
  const [contabilizandoReconocidos, setContabilizandoReconocidos] = useState(false)
  const registrarReconocidos = () => {
    Modal.confirm({
      title: '¿Registrar las facturas que Lucía reconoce?',
      content: 'Se registran con la cuenta que Lucía propone, solo las que no dejan dudas: facturas con proveedor y cuenta por pagar, sin más impuesto que el IVA y con todas sus líneas seguras. Las demás quedan en la bandeja con el motivo.',
      okText: 'Registrar',
      cancelText: 'Cancelar',
      onOk: async () => {
        setContabilizandoReconocidos(true)
        try {
          const r = await contabilizarReconocidos()
          const motivos = new Map<string, number>()
          r.pendientes.forEach(p => motivos.set(p.motivo, (motivos.get(p.motivo) ?? 0) + 1))
          Modal.info({
            title: r.contabilizados.length
              ? `${r.contabilizados.length} factura${r.contabilizados.length === 1 ? '' : 's'} registrada${r.contabilizados.length === 1 ? '' : 's'}`
              : 'No se registró ninguna factura',
            width: 560,
            content: (
              <div>
                {r.pendientes.length > 0 && (
                  <>
                    <p style={{ margin: '8px 0 4px' }}>Quedaron {r.pendientes.length} en la bandeja:</p>
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {[...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([motivo, n]) => (
                        <li key={motivo}>{n} · {motivo}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            ),
          })
          await load(true)
        } catch (err: unknown) {
          message.error(getErrorMessage(err, 'No se pudieron registrar las facturas'))
        } finally { setContabilizandoReconocidos(false) }
      },
    })
  }

  const openBulkVendorModal = async () => {
    const res = await getSatDteDocuments({ status: 'pending', limit: 500 })
    const pendingDtes = res.data ?? []
    const byNit = new Map<string, SatDte[]>()
    for (const d of pendingDtes) {
      const nit = d.nitEmisor ?? 'CF'
      if (!byNit.has(nit)) byNit.set(nit, [])
      byNit.get(nit)!.push(d)
    }

    // Todo sale del motor: la cuenta por pagar y el plazo, de cómo están los proveedores
    // que ya tiene la empresa; la cuenta de gasto y el IVA, del concepto de la factura en
    // el historial de la empresa. Si no hay evidencia, el campo queda vacío: antes se
    // adivinaba por el nombre de la cuenta y a Kaizen le proponía una cuenta 5 que no usa.
    const entradas = Array.from(byNit.entries())
    const sugerencias = await Promise.all(entradas.map(([, dtes]) =>
      getSatDteSugerencias(dtes[0].id).catch(() => null)))

    const rows: BulkVendorRow[] = entradas.map(([nit, dtes], i) => {
      const sugerencia = sugerencias[i]
      const linea = sugerencia?.lineas.find(l => l.cuentaId)
      const tipos = dtes.flatMap(d => (d.items ?? []).map((it: any) => it.bien_o_servicio ?? 'B'))
      return {
        dteId:                dtes[0].id,
        nitEmisor:            nit,
        name:                 dtes[0].nombreEmisor ?? '',
        payableAccountId:     sugerencia?.proveedorNuevo?.cuentaPorPagarId,
        paymentTerms:         `net_${sugerencia?.proveedorNuevo?.diasCredito ?? 30}`,
        expenseAccountId:     linea?.cuentaId,
        defaultPurchaseTaxId: sugerencia?.lineas[0]?.taxId,
        motivoCuentaGasto:    linea?.motivoCuenta ?? sugerencia?.lineas[0]?.motivoCuenta,
        status:               'pending' as const,
        dteCount:             dtes.length,
        detectedType:         tipos.length > 0 && tipos.every(t => t === 'S') ? 'S'
          : tipos.length > 0 && tipos.every(t => t === 'B') ? 'B' : 'mixed',
      }
    })
    setBulkVendorRows(rows)
    setBulkCommonPayable(rows[0]?.payableAccountId)
    setBulkCommonTerms(rows[0]?.paymentTerms ?? 'net_30')
    setBulkCommonExpense(undefined)
    setBulkCommonTax(undefined)
    setBulkVendorOpen(true)
  }

  const handleBulkVendorPost = async () => {
    setBulkVendorRunning(true)
    for (const row of bulkVendorRows) {
      if (row.status === 'ok') continue
      setBulkVendorRows(prev => prev.map(r => r.dteId === row.dteId ? { ...r, status: 'processing' } : r))
      try {
        await createSatDteVendor(row.dteId, {
          name:                 row.name || undefined,
          payableAccountId:     row.payableAccountId,
          paymentTerms:         row.paymentTerms,
          expenseAccountId:     row.expenseAccountId,
          defaultPurchaseTaxId: row.defaultPurchaseTaxId,
        })
        // Vincular automáticamente los demás DTEs del mismo NIT
        const sameNitOthers = documents.filter(d =>
          d.nitEmisor === row.nitEmisor && d.id !== row.dteId && d.status === 'pending'
        )
        for (const dte of sameNitOthers) {
          try { await resolveSatDteVendor(dte.id) } catch { /* silencioso */ }
        }
        setBulkVendorRows(prev => prev.map(r => r.dteId === row.dteId ? { ...r, status: 'ok' } : r))
      } catch (err: unknown) {
        setBulkVendorRows(prev => prev.map(r =>
          r.dteId === row.dteId ? { ...r, status: 'error', errorMsg: getErrorMessage(err, 'Error al crear proveedor') } : r
        ))
      }
    }
    setBulkVendorRunning(false)
    await load(true)
  }

  const totals = useMemo(() => ({
    pending:  { count: stats.pending?.count ?? 0,   amount: stats.pending?.total ?? 0 },
    ready:    { count: stats.ready?.count ?? 0,     amount: stats.ready?.total ?? 0 },
    duplicate:{ count: stats.duplicate?.count ?? 0, amount: stats.duplicate?.total ?? 0 },
    posted:   { count: stats.posted?.count ?? 0,    amount: stats.posted?.total ?? 0 },
    total:    Object.values(stats).reduce((s, r) => s + Number(r.total ?? 0), 0),
  }), [stats])

  // ── Columnas documentos ────────────────────────────────────────────────────

  const columns: ColumnsType<SatDte> = [
    {
      title: 'Fecha',
      dataIndex: 'fechaEmision',
      width: 95,
      defaultSortOrder: 'descend' as const,
      sorter: (a, b) => (a.fechaEmision ?? '').localeCompare(b.fechaEmision ?? ''),
      render: (v: string) => v ? dayjs(v).format('DD/MM/YYYY') : '—',
    },
    {
      title: 'Proveedor SAT',
      render: (_, row) => (
        <div>
          <Text strong style={{ fontSize: 12 }}>{row.nombreEmisor ?? 'Sin nombre'}</Text>
          {row.anulado && (
            <Etiqueta color={colors.danger} icon={<WarningOutlined />} style={{ fontSize: 9, marginLeft: 6, padding: '0 5px', lineHeight: '16px' }}>
              ANULADO
            </Etiqueta>
          )}
          <br />
          <Text type="secondary" style={{ fontSize: 11 }}>NIT: {row.nitEmisor ?? '—'}</Text>
        </div>
      ),
    },
    {
      title: 'Tipo / Serie / DTE',
      width: 200,
      render: (_, row) => (
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap' }}>
          <Etiqueta style={{ fontSize: 10, padding: '0 4px', margin: 0, lineHeight: '18px', flexShrink: 0 }}>
            {(row as any).tipoDocumento ?? 'FACT'}
          </Etiqueta>
          <Text style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            {row.serie ?? '—'} / {row.numeroDte ?? '—'}
          </Text>
        </span>
      ),
    },
    {
      title: 'UUID',
      dataIndex: 'uuid',
      width: 320,
      render: (v: string) => (
        <Tooltip title={v}>
          <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', cursor: 'default' }}>
            {v?.slice(0, 30)}…
          </Text>
        </Tooltip>
      ),
    },
    {
      title: 'Subtotal',
      dataIndex: 'subtotal',
      align: 'right',
      width: 100,
      sorter: (a, b) => Number(a.subtotal) - Number(b.subtotal),
      render: (v: number, row) => <Text style={{ fontSize: 12 }}>{money(v, row.moneda)}</Text>,
    },
    {
      title: 'IVA',
      dataIndex: 'totalIva',
      align: 'right',
      width: 90,
      sorter: (a, b) => Number(a.totalIva) - Number(b.totalIva),
      render: (v: number, row) => <Text style={{ fontSize: 12 }}>{money(v, row.moneda)}</Text>,
    },
    {
      title: 'Total',
      dataIndex: 'total',
      align: 'right',
      width: 110,
      sorter: (a, b) => Number(a.total) - Number(b.total),
      render: (v: number, row) => <Text strong style={{ fontSize: 12 }}>{money(v, row.moneda)}</Text>,
    },
    {
      title: 'Proceso',
      width: 140,
      filters: Object.entries(statusConfig).map(([k, v]) => ({ text: v.label, value: k })),
      onFilter: (val, row) => row.status === val,
      render: (_, row) => {
        if (row.status === 'error') return (
          <Etiqueta color={colors.danger} icon={<WarningOutlined />} style={{ fontSize: 10 }}>Error</Etiqueta>
        )
        if (row.status === 'duplicate') return (
          <Etiqueta color="volcano" icon={<FileTextOutlined />} style={{ fontSize: 10 }}>Duplicado</Etiqueta>
        )

        const s1 = true                                    // 1 Importado
        const s2 = !!row.vendorId                         // 2 Proveedor vinculado
        const s3 = false                                   // 3 OC (stepper pendiente)
        const s4 = !!(row.purchaseInvoiceId || row.expenseId) // 4 Registrado
        const s5 = row.status === 'posted'                 // 5 Contabilizado

        const steps = [
          { done: s1, tip: 'Importado desde SAT' },
          { done: s2, tip: s2 ? `Proveedor vinculado` : 'Proveedor pendiente' },
          { done: s3, tip: 'Orden de Compra (pendiente)' },
          { done: s4, tip: s4 ? 'Factura registrada' : 'Sin registrar' },
          { done: s5, tip: s5 ? 'Contabilizado ✓' : 'Sin contabilizar', last: true },
        ]

        const currentLabel =
          s5 ? 'Contabilizado ✓' :
          s4 ? 'Registrado' :
          s2 ? 'Listo' :
               'Proveedor pendiente'

        return (
          <div>
            <div style={{ display: 'flex', gap: 3, alignItems: 'center', marginBottom: 2 }}>
              {steps.map((step, i) => (
                <Tooltip key={i} title={step.tip}>
                  <span style={{
                    fontSize: 13,
                    lineHeight: 1,
                    cursor: 'default',
                    color: step.done
                      ? (step.last ? colors.success : colors.action)
                      : colors.borderStrong,
                  }}>
                    {step.done ? '●' : '○'}
                  </span>
                </Tooltip>
              ))}
            </div>
            <Text type={s5 ? undefined : 'secondary'} style={{
              fontSize: 10,
              color: s5 ? colors.success : undefined,
            }}>
              {currentLabel}
            </Text>
            {Number(row.descuadre) !== 0 && (
              <Tooltip title={`La factura registrada difiere del GranTotal SAT por Q ${Math.abs(Number(row.descuadre)).toFixed(2)} (p. ej. un impuesto especial no registrado). Corrige la factura o regenera la póliza.`}>
                <Etiqueta color={colors.danger} icon={<WarningOutlined />} style={{ fontSize: 10, marginTop: 2 }}>
                  Descuadre Q {Math.abs(Number(row.descuadre)).toFixed(2)} vs SAT
                </Etiqueta>
              </Tooltip>
            )}
          </div>
        )
      },
    },
    {
      title: 'Archivos',
      width: 100,
      render: (_, row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <DocumentLink documentKey={row.xmlKey} docType="fel-xml-proveedor" label="XML" />
          {row.pdfKey
            ? <DocumentLink documentKey={row.pdfKey} docType="fel-pdf-proveedor" label="PDF" />
            : row.pdfUrl
              ? <a href={row.pdfUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, fontWeight: 600 }}>PDF ↗</a>
              : (
                <Space size={4}>
                  {row.uuid && (
                    <Tooltip title="Ver en portal SAT (verificación FEL)">
                      <a
                        href={`https://portal.sat.gob.gt/portal/verificar-fel?uuid=${row.uuid}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: 12, color: colors.accent }}
                      >
                        SAT ↗
                      </a>
                    </Tooltip>
                  )}
                  <Tooltip title="Re-subir PDF a R2 (requiere URL APIFY vigente)">
                    <Button
                      size="small"
                      type="link"
                      icon={<SyncOutlined spin={resubirId === row.id} />}
                      loading={resubirId === row.id}
                      onClick={() => handleResubirR2(row)}
                      style={{ padding: 0, fontSize: 11, color: colors.muted }}
                    />
                  </Tooltip>
                </Space>
              )}
        </div>
      ),
    },
    {
      title: 'Acción',
      width: 110,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4}>
          {row.status === 'posted'
            ? <Tooltip title="Ver factura y póliza contable">
                <Button size="small" icon={<EyeOutlined />}
                  onClick={() => row.purchaseInvoiceId && navigate(`/compras/facturas/${row.purchaseInvoiceId}`)}
                  style={{ fontSize: 11, borderColor: colors.action, color: colors.action }}>
                  Ver factura
                </Button>
              </Tooltip>
            : row.status === 'duplicate'
              ? <Etiqueta color="volcano" style={{ fontSize: 10 }}>Duplicado</Etiqueta>
              : can('compras:facturas:create') ? (
                <Button size="small" type="primary" icon={<BookOutlined />}
                  onClick={() => openStepper(row)}
                  style={{ fontSize: 11, background: colors.action }}>
                  Procesar
                </Button>
              ) : null
          }
          {row.status === 'posted' && can('compras:facturas:create') && (
            <Tooltip title="Re-procesar — usar si la factura vinculada fue eliminada">
              <Button size="small" icon={<RollbackOutlined />}
                onClick={() => handleReactivate(row)}
                style={{ fontSize: 11, color: colors.ink, borderColor: colors.borderStrong }} />
            </Tooltip>
          )}
          {can('compras:facturas:create') && (
            <Tooltip title="Eliminar de la bandeja">
              <Button size="small" danger icon={<DeleteOutlined />}
                onClick={() => handleDeleteDte(row)} style={{ fontSize: 11 }} />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ]

  // ── Columnas jobs ──────────────────────────────────────────────────────────

  const jobColumns: ColumnsType<SatImportJob> = [
    {
      title: 'Fecha',
      dataIndex: 'createdAt',
      width: 110,
      render: (v: string) => v ? dayjs(v).format('DD/MM/YY HH:mm') : '—',
    },
    {
      title: 'Rango',
      width: 190,
      render: (_, row) =>
        `${dayjs(String(row.fechaInicio)).format('DD/MM/YYYY')} → ${dayjs(String(row.fechaFin)).format('DD/MM/YYYY')}`,
    },
    { title: 'NIT SAT', dataIndex: 'satNit', width: 110 },
    {
      title: 'Run APIFY',
      dataIndex: 'apifyRunId',
      render: (v: string) => (
        <Tooltip title={v}>
          <Text code style={{ fontSize: 10 }}>{v ? v.slice(0, 16) + '…' : '—'}</Text>
        </Tooltip>
      ),
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      width: 120,
      render: (v: string) => (
        <Space size={4}>
          <Badge status={v === 'running' ? 'processing' : v === 'succeeded' ? 'success' : v === 'failed' ? 'error' : 'default'} />
          <Etiqueta color={jobStatusConfig[v]?.color} style={{ marginInlineEnd: 0 }}>
            {jobStatusConfig[v]?.label ?? v}
          </Etiqueta>
        </Space>
      ),
    },
    {
      title: 'Finalizado',
      width: 90,
      render: (_, row) => {
        // Jobs previos a la métrica: aproximar con updatedAt (última escritura = cierre del sync)
        const fin = row.finishedAt ?? ((row.status === 'succeeded' || row.status === 'failed') ? row.updatedAt : null)
        return fin ? <span style={{ fontSize: 11 }}>{dayjs(fin).format('HH:mm:ss')}</span> : <Text type="secondary">—</Text>
      },
    },
    {
      title: 'Duración',
      width: 90,
      render: (_, row) => {
        const fin = row.finishedAt ?? ((row.status === 'succeeded' || row.status === 'failed') ? row.updatedAt : null)
        const enLucia = fin && row.createdAt ? Math.max(0, dayjs(fin).diff(dayjs(row.createdAt), 'second')) : null
        const apify = segundosEnApify(row)
        // Lo que tardó la extracción en APIFY; sin ese dato, el tiempo hasta cerrarse en Lucía
        const seg = apify ?? enLucia
        if (seg == null) return <Text type="secondary">—</Text>
        const detalle = apify != null
          ? `APIFY: ${duracionTexto(apify)}${enLucia != null ? ` · hasta cerrarse en Lucía: ${duracionTexto(enLucia)}` : ''}`
          : 'Tiempo hasta cerrarse en Lucía (sin dato de APIFY)'
        return (
          <Tooltip title={detalle}>
            <Etiqueta color={seg > 300 ? colors.danger : seg > 180 ? colors.accent : colors.success} style={{ fontSize: 10 }}>{duracionTexto(seg)}</Etiqueta>
          </Tooltip>
        )
      },
    },
    {
      title: 'Seg/doc',
      width: 80,
      render: (_, row) => {
        const fin = row.finishedAt ?? ((row.status === 'succeeded' || row.status === 'failed') ? row.updatedAt : null)
        const docs = (row.totalCount ?? 0) || (row.importedCount + row.duplicateCount)
        const seg = segundosEnApify(row) ?? (fin && row.createdAt ? dayjs(fin).diff(dayjs(row.createdAt), 'second') : null)
        if (seg == null || docs <= 0) return <Text type="secondary">—</Text>
        const spd = seg / docs
        return <Tooltip title={`${docs} documento(s) procesados`}><span style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>{spd.toFixed(1)}</span></Tooltip>
      },
    },
    {
      title: 'Total / Nuevos / Dup. / Err.',
      width: 160,
      render: (_, row) => (
        <Space size={2} wrap>
          <Etiqueta style={{ fontSize: 10 }}>{(row as any).totalCount ?? '?'} total</Etiqueta>
          <Etiqueta color={colors.success} style={{ fontSize: 10 }}>{row.importedCount} nuevos</Etiqueta>
          <Etiqueta color={colors.accent} style={{ fontSize: 10 }}>{row.duplicateCount} dup.</Etiqueta>
          {(row as any).errorCount > 0 && (
            <Etiqueta color={colors.danger} style={{ fontSize: 10 }}>{(row as any).errorCount} err.</Etiqueta>
          )}
        </Space>
      ),
    },
    {
      title: 'Acciones',
      width: 130,
      render: (_, row) => can('compras:facturas:create') ? (
        <Button
          size="small"
          icon={<CloudSyncOutlined />}
          loading={syncingJob === row.id}
          onClick={() => handleSync(row)}
          disabled={row.status === 'succeeded' || row.status === 'failed'}
        >
          Sincronizar
        </Button>
      ) : null,
    },
  ]

  // ── Valores reactivos del formulario del stepper ──────────────────────────
  const watchedTaxId    = Form.useWatch('taxId',        stepperForm) as string | undefined
  const watchedInvType  = Form.useWatch('invoiceType',  stepperForm) as string | undefined ?? 'goods'
  const watchedIdpType  = Form.useWatch('idpType',      stepperForm) as string | undefined
  const isFuelStep3     = watchedInvType === 'fuel'
  const isServiceStep3  = watchedInvType === 'services'

  const idpCalcAmount = useMemo(() => {
    if (!watchedIdpType || !isFuelStep3 || !stepperDte) return 0
    const qty = ((stepperDte.items as any[]) ?? []).reduce((s: number, l: any) => s + (Number(l.cantidad) || 0), 0)
    return Math.round(qty * (IDP_RATES_FE[watchedIdpType]?.rate ?? 0) * 100) / 100
  }, [watchedIdpType, isFuelStep3, stepperDte])

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>

      {/* ── Modal Stepper — Procesar DTE SAT ─────────────────────────────── */}
      <Modal
        open={!!stepperDte}
        width={740}
        title={null}
        footer={null}
        closable
        maskClosable={false}
        onCancel={() => setStepperDte(null)}
        destroyOnClose
        styles={{ body: { padding: 0 } }}
      >
        {stepperDte && (() => {
          const vendorLinked = !!stepperDte.vendorId
          const isNC = ['NCRE', 'NABN'].includes(((stepperDte as any).tipoDocumento ?? '').toUpperCase())
          const canNext =
            stepperStep === 0 ? true :
            stepperStep === 1 ? (vendorLinked && !stepperVendorPayableMissing) :
            stepperStep === 2 ? (
              isNC ||
              stepperIsAnulado ||
              stepperOcChoice === 'skip' ||
              stepperOcChoice === 'reimbursement' ||
              (stepperOcChoice === 'select' && !!stepperOcId)
            ) :
            false

          return (
            <div>
              {/* Header fijo */}
              <div style={{ padding: '20px 24px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <div>
                    <Text strong style={{ fontSize: 14 }}>{stepperDte.nombreEmisor ?? '—'}</Text>
                    <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>NIT: {stepperDte.nitEmisor}</Text>
                    <br />
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {(stepperDte as any).tipoDocumento ?? 'FACT'} · {stepperDte.serie ?? '—'}/{stepperDte.numeroDte ?? '—'}
                    </Text>
                  </div>
                  {stepperIsAnulado
                    ? <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <StopOutlined style={{ color: colors.danger, fontSize: 14 }} />
                        <Text strong style={{ fontSize: 16, color: colors.danger }}>Q0.00 ANULADA</Text>
                      </span>
                    : <Text strong style={{ fontSize: 18, color: colors.action }}>{money(stepperDte.total, stepperDte.moneda)}</Text>
                  }
                </div>
                <Steps current={stepperStep} size="small" style={{ marginBottom: 14 }} items={[
                  { title: 'DTE' },
                  { title: 'Proveedor' },
                  { title: 'Orden de Compra' },
                  { title: 'Registrar' },
                  { title: 'Listo' },
                ]} />
                <Divider style={{ margin: '0 0 16px' }} />
              </div>

              {/* Contenido del paso actual */}
              <div style={{ padding: '0 24px 8px', minHeight: 200 }}>

                {/* Paso 0 — Datos del DTE */}
                {stepperStep === 0 && (() => {
                  const isNC0 = ['NCRE', 'NABN'].includes(((stepperDte as any).tipoDocumento ?? '').toUpperCase())
                  return (<>
                  {isNC0 && (
                    <div style={{ background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 6, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: colors.ink }}>
                      <strong>Nota de Crédito Proveedor</strong> — Este DTE ({(stepperDte as any).tipoDocumento}) se registrará como Nota de Crédito de Proveedor.
                    </div>
                  )}

                  {/* Toggle Anulada SAT */}
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    background: stepperIsAnulado ? colors.dangerSoft : colors.neutralSoft,
                    border: `1px solid ${stepperIsAnulado ? colors.danger : colors.borderStrong}`,
                    borderRadius: 6, padding: '10px 14px', marginBottom: 12,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StopOutlined style={{ color: stepperIsAnulado ? colors.danger : colors.muted2, fontSize: 16 }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: stepperIsAnulado ? colors.danger : colors.inkSoft }}>
                          Factura anulada en SAT
                        </div>
                        <div style={{ fontSize: 11, color: colors.muted, marginTop: 1 }}>
                          Activa si el PDF del SAT tiene sello <strong>ANULADO</strong>. Se registrará con valor Q0.00 y estado Anulada.
                        </div>
                      </div>
                    </div>
                    <Switch
                      checked={stepperIsAnulado}
                      onChange={setStepperIsAnulado}
                      style={{ background: stepperIsAnulado ? colors.danger : undefined }}
                    />
                  </div>
                  {stepperIsAnulado && (
                    <Alert
                      type="error"
                      showIcon
                      style={{ marginBottom: 12, fontSize: 12 }}
                      message="Factura será registrada con monto Q0.00 y estado ANULADA"
                      description="Se creará el registro para cumplimiento legal/fiscal, pero no generará saldo en el proveedor ni gasto contable."
                    />
                  )}

                  <Descriptions size="small" column={2} style={{ background: colors.neutralSoft, padding: 12, borderRadius: 6 }}>
                    <Descriptions.Item label="Emisor" span={2}><Text strong>{stepperDte.nombreEmisor}</Text></Descriptions.Item>
                    <Descriptions.Item label="Fecha">{stepperDte.fechaEmision ? dayjs(stepperDte.fechaEmision).format('DD/MM/YYYY') : '—'}</Descriptions.Item>
                    <Descriptions.Item label="Serie / DTE">{stepperDte.serie ?? '—'} / {stepperDte.numeroDte ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Subtotal">{money(stepperDte.subtotal, stepperDte.moneda)}</Descriptions.Item>
                    <Descriptions.Item label="IVA">{money(stepperDte.totalIva, stepperDte.moneda)}</Descriptions.Item>
                    <Descriptions.Item label="Total" span={2}>
                      <Text strong style={{ fontSize: 14, color: colors.action }}>{money(stepperDte.total, stepperDte.moneda)}</Text>
                    </Descriptions.Item>
                    {(stepperDte.moneda ?? 'GTQ').toUpperCase() !== 'GTQ' && (
                      <Descriptions.Item label="Tipo de cambio" span={2}>
                        {stepperTc ? (
                          <>
                            <Text strong style={{ fontSize: 13 }}>
                              1 {stepperDte.moneda} = {stepperTc.rate.toFixed(6)} GTQ
                            </Text>
                            <Text type="secondary" style={{ fontSize: 11, marginLeft: 8 }}>
                              del {dayjs(stepperTc.effectiveDate).format('DD/MM/YYYY')}
                              {stepperTc.source === 'banguat' ? ' · Banguat' : ` · ${stepperTc.source}`}
                              {' '}· la póliza se registra en quetzales
                            </Text>
                          </>
                        ) : <Text type="secondary" style={{ fontSize: 12 }}>Buscando la tasa del día de la factura…</Text>}
                      </Descriptions.Item>
                    )}
                    <Descriptions.Item label="Archivos" span={2}>
                      <Space size={16}>
                        {stepperDte.xmlKey
                          ? <DocumentLink documentKey={stepperDte.xmlKey} docType="fel-xml-proveedor" label="XML" />
                          : stepperDte.xmlUrl ? <a href={stepperDte.xmlUrl} target="_blank" rel="noreferrer">XML ↗</a> : <Text type="secondary">XML</Text>}
                        {stepperDte.pdfKey
                          ? <DocumentLink documentKey={stepperDte.pdfKey} docType="fel-pdf-proveedor" label="PDF" />
                          : stepperDte.pdfUrl
                            ? <a href={stepperDte.pdfUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>PDF ↗</a>
                            : <a href={`https://portal.sat.gob.gt/portal/verificar-fel?uuid=${stepperDte.uuid}`} target="_blank" rel="noreferrer" style={{ color: colors.accent }}>Ver en SAT ↗</a>}
                      </Space>
                    </Descriptions.Item>
                  </Descriptions>
                  </>)
                })()}

                {/* Paso 1 — Proveedor */}
                {stepperStep === 1 && (
                  vendorLinked ? (
                    <div style={{ textAlign: 'center', padding: '20px 0' }}>
                      <CheckCircleOutlined style={{ fontSize: 44, color: colors.success, display: 'block', marginBottom: 10 }} />
                      <Text strong style={{ fontSize: 15 }}>Proveedor vinculado</Text>
                      <br />
                      <Text type="secondary">{stepperDte.nombreEmisor} · NIT: {stepperDte.nitEmisor}</Text>
                      {stepperVendorPayableMissing && (
                        <Alert
                          type="error"
                          showIcon
                          style={{ marginTop: 16, textAlign: 'left', fontSize: 12 }}
                          message="Falta la Cuenta por Pagar (CxP) en este proveedor"
                          description={<>No se puede registrar el DTE ni generar la póliza sin esta cuenta. Ve a <strong>Compras → Proveedores</strong>, abre el proveedor y configura su Cuenta por Pagar antes de continuar.</>}
                        />
                      )}
                    </div>
                  ) : (
                    <div>
                      <Alert type="warning" showIcon style={{ marginBottom: 14, fontSize: 12 }}
                        message={`NIT ${stepperDte.nitEmisor} no está registrado. Busca si existe o créalo.`} />
                      <Button icon={<SearchOutlined />} loading={stepperLoading} style={{ marginBottom: 14 }} onClick={handleStepperResolveVendor}>
                        Buscar proveedor por NIT {stepperDte.nitEmisor}
                      </Button>
                      <Divider plain style={{ fontSize: 12 }}>o crear nuevo proveedor</Divider>
                      <Form form={stepperVendorForm} layout="vertical" size="small" onFinish={handleStepperCreateVendor}>
                        {/* Fila 1: Nombre | Cuenta CxP | Términos de pago */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 140px', gap: '0 12px' }}>
                          <Form.Item name="name" label="Nombre" style={{ marginBottom: 8 }}>
                            <Input placeholder={stepperDte.nombreEmisor ?? 'Nombre del proveedor'} />
                          </Form.Item>
                          <Form.Item name="payableAccountId" label="Cuenta por pagar (CxP)" style={{ marginBottom: 8 }}
                            tooltip="Requerida para generar la póliza automáticamente">
                            <Select showSearch allowClear placeholder="2101 — Proveedores"
                              options={accounts.filter(a => !a.isHeader && a.isActive && a.code?.startsWith('2'))
                                .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                          </Form.Item>
                          <Form.Item name="paymentTerms" label="Términos de pago" style={{ marginBottom: 8 }}>
                            <Select placeholder="Neto 30 días"
                              options={Object.entries(PAYMENT_TERMS_CONFIG).map(([k, v]) => ({ value: k, label: v }))} />
                          </Form.Item>
                        </div>
                        {/* Fila 2: Cuenta de gasto | Impuesto IVA */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
                          <Form.Item name="expenseAccountId" label="Cuenta de gasto" style={{ marginBottom: 8 }}
                            tooltip="Cuenta de gasto o activo que se debita en la póliza">
                            <Select showSearch allowClear placeholder="Busca por código o nombre..."
                              filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                              options={accounts.filter(a => !a.isHeader && a.isActive && (a.code?.startsWith('6') || a.code?.startsWith('5') || a.type === 'expense'))
                                .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                          </Form.Item>
                          <Form.Item name="defaultPurchaseTaxId" label="Impuesto IVA" style={{ marginBottom: 8 }}
                            tooltip="Impuesto predeterminado al registrar facturas de este proveedor">
                            <Select showSearch allowClear placeholder="12% — Tasa general 12%"
                              options={taxes.filter(t => !t.isWithholding).map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))} />
                          </Form.Item>
                        </div>
                        {can('compras:proveedores:create') && (
                          <Button type="primary" htmlType="submit" loading={stepperLoading}>
                            Crear y vincular proveedor
                          </Button>
                        )}
                      </Form>
                    </div>
                  )
                )}

                {/* Paso 2 — Orden de Compra / Tipo de registro */}
                {stepperStep === 2 && (() => {
                  const isNC2 = ['NCRE', 'NABN'].includes(((stepperDte as any).tipoDocumento ?? '').toUpperCase())
                  if (isNC2) return (
                    <div style={{ background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 6, padding: '12px 16px', fontSize: 13, color: colors.ink }}>
                      <strong>Nota de Crédito Proveedor</strong> — No aplica Orden de Compra.
                      <br />
                      <Text type="secondary" style={{ fontSize: 12 }}>Continúa para registrar la nota de crédito.</Text>
                    </div>
                  )
                  if (stepperIsAnulado) return (
                    <div style={{ background: colors.dangerSoft, border: `1px solid ${colors.danger}`, borderRadius: 6, padding: '12px 16px', fontSize: 13, color: colors.danger }}>
                      <strong>Factura Anulada</strong> — No aplica Orden de Compra.
                      <br />
                      <Text type="secondary" style={{ fontSize: 12 }}>Continúa para registrar la factura con valor Q0.00.</Text>
                    </div>
                  )
                  return (
                  <div>
                    <Text style={{ display: 'block', marginBottom: 18, fontSize: 13 }}>
                      ¿Cómo se registra este DTE?
                    </Text>
                    <Radio.Group value={stepperOcChoice} style={{ width: '100%' }}
                      onChange={e => { setStepperOcChoice(e.target.value); if (e.target.value !== 'select') setStepperOcId(undefined) }}>
                      <Space direction="vertical" size={14} style={{ width: '100%' }}>
                        <Radio value="skip">
                          <Text strong>Compra directa</Text>
                          <br /><Text type="secondary" style={{ fontSize: 12 }}>La factura se registra sin orden de compra</Text>
                        </Radio>
                        <Radio value="select">
                          <Text strong>Vincular a una Orden de Compra existente</Text>
                          <br /><Text type="secondary" style={{ fontSize: 12 }}>Cierra la OC y vincula la factura</Text>
                        </Radio>
                        <Radio value="reimbursement">
                          <Text strong>Reembolso de Gastos (Empleado)</Text>
                          <br /><Text type="secondary" style={{ fontSize: 12 }}>La deuda se reclasifica al empleado mediante un asiento de reclasificación</Text>
                        </Radio>
                      </Space>
                    </Radio.Group>
                    {stepperOcChoice === 'select' && (
                      <div style={{ marginTop: 14 }}>
                        {stepperPOs === undefined
                          ? <Spin size="small" />
                          : stepperPOs.length === 0
                            ? <Alert type="info" showIcon style={{ fontSize: 12 }}
                                message="No hay OC abiertas para este proveedor. Selecciona 'Continuar sin OC'." />
                            : <Select showSearch style={{ width: '100%' }} placeholder="Selecciona una Orden de Compra"
                                value={stepperOcId} onChange={setStepperOcId}
                                options={stepperPOs.map(po => ({ value: po.id, label: `${po.orderNumber} — ${money(po.total, po.currency)}` }))} />
                        }
                      </div>
                    )}
                  </div>
                  )
                })()}

                {/* Paso 3 — Registrar */}
                {stepperStep === 3 && can('compras:facturas:create') && (
                  <Form form={stepperForm} layout="vertical" size="small" onFinish={handleStepperPost}
                    initialValues={{ invoiceType: 'goods' }}>
                    {stepperIsAnulado && (
                      <Alert
                        type="error"
                        showIcon
                        icon={<StopOutlined />}
                        style={{ marginBottom: 12, fontSize: 12 }}
                        message={<span style={{ fontWeight: 700 }}>ANULADA — Se registrará con Q0.00</span>}
                        description="Selecciona la cuenta contable de referencia. El asiento será Q0 y el estado quedará como ANULADA."
                      />
                    )}
                    {isNC && (
                      <>
                      <Form.Item name="originalInvoiceId" label="Factura original del proveedor (opcional)">
                        <Select allowClear showSearch placeholder="Buscar factura del proveedor..."
                          optionFilterProp="label"
                          options={originalBills}
                          notFoundContent={originalBills.length === 0 ? 'Sin facturas — se puede vincular después' : 'No encontrada'} />
                      </Form.Item>
                      <Form.Item name="creditNoteReason" label="Motivo de la Nota de Crédito">
                        <Input.TextArea rows={2} placeholder="Ej: Devolución de mercadería defectuosa" />
                      </Form.Item>
                      </>
                    )}
                    <Form.Item name="concepto" label="Concepto de la compra"
                      rules={[{ required: true, message: 'Describe qué se está comprando' }]}>
                      <Input.TextArea rows={2} placeholder="Ej: Alimentos para cafetería — Abril 2026" />
                    </Form.Item>
                    {isNC && (
                      <div style={{ background: colors.actionSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '8px 12px', marginBottom: 10, fontSize: 12, color: colors.ink }}>
                        Esta N/C <strong>restará del Crédito Fiscal</strong> según el IVA seleccionado. Elige el sub-tipo para que el Libro de Compras la clasifique correctamente.
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
                      <div>
                        <Form.Item name="invoiceType" label={isNC ? 'Sub-tipo de N/C' : 'Tipo de factura'} style={{ marginBottom: 6 }}>
                          <Select
                            options={isNC ? [
                              { value: 'goods',    label: 'N/C — Bienes' },
                              { value: 'services', label: 'N/C — Servicios' },
                              { value: 'fuel',     label: 'N/C — Combustible' },
                            ] : [
                              { value: 'goods',          label: 'Compra de bienes' },
                              { value: 'services',       label: 'Prestación de servicios' },
                              { value: 'fuel',           label: 'Combustible con IDP' },
                              { value: 'special',        label: 'Factura especial' },
                              { value: 'exempt',         label: 'Exenta' },
                              { value: 'donation',       label: 'Recibo de donación' },
                              { value: 'small_taxpayer', label: 'Pequeño contribuyente' },
                            ]}
                            onChange={(val) => {
                              setStepperHasTimbre(false)
                              setStepperHasTurismo(false)
                              if (val === 'fuel' && orgImpEsp?.idpAccountCode) {
                                const acc = accounts.find(a => a.code === orgImpEsp!.idpAccountCode)
                                if (acc) stepperForm.setFieldValue('idpAccountId', acc.id)
                              }
                            }}
                          />
                        </Form.Item>
                        {isServiceStep3 && (
                          <div style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
                            <Checkbox checked={stepperHasTimbre}
                              onChange={e => {
                                setStepperHasTimbre(e.target.checked)
                                if (e.target.checked && orgImpEsp?.timbrePrensaAccountCode) {
                                  const acc = accounts.find(a => a.code === orgImpEsp.timbrePrensaAccountCode)
                                  if (acc) stepperForm.setFieldValue('timbrePrensaAccountId', acc.id)
                                }
                              }}>
                              <span style={{ fontSize: 11 }}>Timbre de Prensa</span>
                            </Checkbox>
                            <Checkbox checked={stepperHasTurismo}
                              onChange={e => {
                                setStepperHasTurismo(e.target.checked)
                                if (e.target.checked && orgImpEsp?.turismoAccountCode) {
                                  const acc = accounts.find(a => a.code === orgImpEsp.turismoAccountCode)
                                  if (acc) stepperForm.setFieldValue('turismoAccountId', acc.id)
                                }
                              }}>
                              <span style={{ fontSize: 11 }}>Turismo INGUAT</span>
                            </Checkbox>
                            {/* Las mismas 4 opciones del registro individual de factura de compra */}
                            <Checkbox checked={stepperHasTasa}
                              onChange={e => {
                                setStepperHasTasa(e.target.checked)
                                if (e.target.checked && orgImpEsp?.tasaMunicipalAccountCode && !stepperForm.getFieldValue('tasaMunicipalAccountId')) {
                                  const acc = accounts.find(a => a.code === orgImpEsp.tasaMunicipalAccountCode)
                                  if (acc) stepperForm.setFieldValue('tasaMunicipalAccountId', acc.id)
                                }
                              }}>
                              <span style={{ fontSize: 11 }}>Tasa Municipal</span>
                            </Checkbox>
                            <Checkbox checked={stepperHasBomberos}
                              onChange={e => {
                                setStepperHasBomberos(e.target.checked)
                                if (e.target.checked && orgImpEsp?.bomberosAccountCode && !stepperForm.getFieldValue('bomberosAccountId')) {
                                  const acc = accounts.find(a => a.code === orgImpEsp.bomberosAccountCode)
                                  if (acc) stepperForm.setFieldValue('bomberosAccountId', acc.id)
                                }
                              }}>
                              <span style={{ fontSize: 11 }}>Bomberos (Dto. 112-97)</span>
                            </Checkbox>
                          </div>
                        )}
                      </div>
                      <Form.Item name="taxId" label="Impuesto"
                        extra={stepperSugerencia?.lineas[0]?.motivoIva}
                        rules={[{ required: true, message: 'Selecciona el impuesto aplicable' }]}>
                        <Select
                          placeholder="Selecciona el impuesto (IVA)"
                          options={taxes.map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))}
                        />
                      </Form.Item>
                    </div>
                    {stepperSugerencia && (
                      <Alert
                        type={stepperSugerencia.nivel === 'automatico' ? 'success'
                          : stepperSugerencia.nivel === 'bloqueado' ? 'error' : 'warning'}
                        showIcon style={{ marginBottom: 10, fontSize: 12 }}
                        message={
                          stepperSugerencia.nivel === 'automatico' ? 'Lucía reconoce este gasto'
                            : stepperSugerencia.nivel === 'bloqueado' ? 'Falta resolver algo antes de registrar'
                            : 'Revisa la cuenta antes de registrar'
                        }
                        description={
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {stepperSugerencia.bloqueos.map((b, i) => <span key={`b${i}`}>{b}</span>)}
                            {stepperSugerencia.avisos.map((a, i) => <span key={`a${i}`}>{a}</span>)}
                            {stepperSugerencia.lineas.map(l => (
                              <span key={l.indice} style={{ color: colors.inkSoft }}>
                                <b>{l.cuentaCodigo ? `${l.cuentaCodigo} ${l.cuentaNombre}` : 'Sin cuenta sugerida'}</b>
                                {l.descripcion ? ` · ${l.descripcion}` : ''} — {l.motivoCuenta}
                              </span>
                            ))}
                            <span style={{ color: colors.muted }}>
                              Automático a partir de {stepperSugerencia.umbral.minFacturas} facturas
                              con {stepperSugerencia.umbral.minPorcentaje}% de coincidencia.
                            </span>
                          </div>
                        }
                      />
                    )}

                    <Form.Item name="paymentTerms" hidden><input /></Form.Item>
                    <Form.Item
                      label={
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span>Cuenta contable</span>
                          <Segmented
                            size="small"
                            value={accountMode}
                            onChange={v => { setAccountMode(v as typeof accountMode); stepperForm.setFieldValue('accountId', undefined) }}
                            options={[
                              { value: 'expense', label: 'Gasto / Costo' },
                              { value: 'asset',   label: 'Activo' },
                              { value: 'all',     label: 'Todas' },
                            ]}
                          />
                        </div>
                      }
                      name="accountId"
                      extra={stepperSugerencia?.lineas.find(l => l.cuentaId)?.motivoCuenta}
                      rules={[{ required: true, message: 'Selecciona la cuenta contable' }]}
                    >
                      <Select showSearch allowClear
                        placeholder={
                          accountMode === 'asset'   ? 'Busca activo fijo (ej: 1205 Mobiliario)' :
                          accountMode === 'all'      ? 'Busca en todo el catálogo...' :
                                                       'Busca por código o nombre (ej: 6101 Compras)'
                        }
                        filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                        options={accounts
                          .filter(a => {
                            if (a.isHeader || !a.isActive) return false
                            if (accountMode === 'asset')   return a.code?.startsWith('1')
                            if (accountMode === 'all')     return true
                            return a.code?.startsWith('5') || a.code?.startsWith('6') || (a as any).type === 'expense'
                          })
                          .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                      />
                    </Form.Item>

                    {/* IDP — visible cuando tipo = Combustible */}
                    {isFuelStep3 && (
                      <div style={{ background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 6, padding: '10px 12px', marginBottom: 12 }}>
                        <Text strong style={{ fontSize: 12, color: colors.ink, display: 'block', marginBottom: 8 }}>
                          IDP — Combustible (Dto. 38-92)
                        </Text>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
                          <Form.Item name="idpType" label="Tipo de combustible"
                            rules={[{ required: true, message: 'Selecciona el tipo de combustible' }]}
                            style={{ marginBottom: 6 }}>
                            <Select placeholder="Gasolina, diésel..."
                              options={Object.entries(IDP_RATES_FE).map(([k, v]) => ({
                                value: k,
                                label: `${v.label} (Q${v.rate.toFixed(2)}/gal)`,
                              }))}
                            />
                          </Form.Item>
                          <Form.Item name="idpAccountId" label="Cuenta IDP"
                            rules={[{ required: true, message: 'Selecciona la cuenta IDP' }]}
                            style={{ marginBottom: 6 }}>
                            <Select showSearch allowClear placeholder="630011 — IDP"
                              options={accounts.filter(a => !a.isHeader && a.isActive)
                                .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                          </Form.Item>
                        </div>
                        {idpCalcAmount > 0 && (
                          <div style={{ fontSize: 11, color: colors.ink, marginTop: 2 }}>
                            IDP calculado: <strong>Q {idpCalcAmount.toLocaleString('es-GT', { minimumFractionDigits: 2 })}</strong>
                            {' · '}
                            {((stepperDte?.items as any[]) ?? []).reduce((s: number, l: any) => s + (Number(l.cantidad) || 0), 0).toFixed(5)} gal × Q{(IDP_RATES_FE[watchedIdpType!]?.rate ?? 0).toFixed(2)}/gal
                          </div>
                        )}
                      </div>
                    )}

                    {/* Timbre de Prensa / Turismo — cuando tipo = Servicios y checkbox activo */}
                    {isServiceStep3 && (stepperHasTimbre || stepperHasTurismo) && (() => {
                      // Base gravable: se extrae desde el IVA del DTE (totalIva / 0.12)
                      // NO usar subtotal cuando hay impuestos adicionales (Turismo):
                      //   subtotal = total − IVA incluye el Turismo → base inflada
                      // Con IVA: totalIva / 0.12 = base exacta en ambos casos
                      const dteIva  = Number(stepperDte?.totalIva ?? 0)
                      const sub     = dteIva > 0
                        ? Math.round((dteIva / 0.12) * 100) / 100
                        : Number(stepperDte?.subtotal ?? 0)
                      const timbreRate  = orgImpEsp?.timbrePrensaRate ?? 0.5
                      const turismoRate = orgImpEsp?.turismoRate ?? 10
                      const fmt2 = (n: number) => n.toLocaleString('es-GT', { minimumFractionDigits: 2 })
                      return (
                        <div style={{ background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '10px 12px', marginBottom: 12 }}>
                          <Text strong style={{ fontSize: 12, color: colors.ink, display: 'block', marginBottom: 8 }}>
                            Impuestos Especiales
                          </Text>
                          {stepperHasTimbre && (
                            <div style={{ marginBottom: stepperHasTurismo ? 10 : 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={{ fontSize: 11, color: colors.muted }}>Timbre de Prensa ({timbreRate}%)</Text>
                                <Text strong style={{ fontSize: 12, color: colors.ink }}>Q {fmt2(Math.round(sub * timbreRate / 100 * 100) / 100)}</Text>
                              </div>
                              <Form.Item name="timbrePrensaAccountId" label="Cuenta Timbre de Prensa" style={{ marginBottom: 0 }}>
                                <Select showSearch allowClear placeholder="Ej. 6108 — Timbre de Prensa"
                                  options={accounts.filter(a => !a.isHeader && a.isActive).map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                              </Form.Item>
                            </div>
                          )}
                          {stepperHasTurismo && (
                            <div style={{ marginTop: stepperHasTimbre ? 8 : 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={{ fontSize: 11, color: colors.muted }}>Turismo INGUAT ({turismoRate}%)</Text>
                                <Text strong style={{ fontSize: 12, color: colors.ink }}>Q {fmt2(Math.round(sub * turismoRate / 100 * 100) / 100)}</Text>
                              </div>
                              <Form.Item name="turismoAccountId" label="Cuenta Turismo INGUAT" style={{ marginBottom: 0 }}>
                                <Select showSearch allowClear placeholder="Ej. 6109 — Turismo INGUAT"
                                  options={accounts.filter(a => !a.isHeader && a.isActive).map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                              </Form.Item>
                            </div>
                          )}
                        </div>
                      )
                    })()}

                    {/* Tasa Municipal / Bomberos: montos REALES del XML (NombreCorto) pre-marcados; el
                        usuario puede activarlos desde las 4 opciones (servicios), ajustar el monto o quitarlos */}
                    {(stepperHasTasa || stepperHasBomberos) && !stepperIsAnulado && (
                      <div style={{ background: colors.actionSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '10px 12px', marginBottom: 12 }}>
                        <Text strong style={{ fontSize: 12, color: colors.ink, display: 'block', marginBottom: 4 }}>Impuestos adicionales (Tasa Municipal / Bomberos)</Text>
                        <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
                          Monto fijo del DTE (si el XML lo trae se llena solo); cada uno genera una línea independiente en la póliza. Selecciona la cuenta que aplique.
                        </Text>
                        {stepperHasTasa && (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <Text style={{ fontSize: 11, color: colors.muted }}>Tasa Municipal (monto fijo del DTE)</Text>
                              <InputNumber size="small" min={0} precision={2} prefix="Q" style={{ width: 140 }}
                                value={stepperTasaMunicipalAmount}
                                onChange={v => setStepperTasaMunicipalAmount(Number(v ?? 0))} />
                            </div>
                            <Form.Item name="tasaMunicipalAccountId" label="Cuenta Tasa Municipal" style={{ marginBottom: stepperHasBomberos ? 8 : 0 }}>
                              <Select showSearch allowClear placeholder="Ej. 6112 — Tasa Municipal (EEGSA / Energuate)"
                                filterOption={(v, opt) => String(opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                                options={accounts.filter(a => !a.isHeader && a.isActive).map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                            </Form.Item>
                          </>
                        )}
                        {stepperHasBomberos && (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <Text style={{ fontSize: 11, color: colors.muted }}>Bomberos (Dto. 112-97, monto fijo del DTE)</Text>
                              <InputNumber size="small" min={0} precision={2} prefix="Q" style={{ width: 140 }}
                                value={stepperBomberosAmount}
                                onChange={v => setStepperBomberosAmount(Number(v ?? 0))} />
                            </div>
                            <Form.Item name="bomberosAccountId" label="Cuenta Bomberos" style={{ marginBottom: 0 }}>
                              <Select showSearch allowClear placeholder="Ej. 6113 — Impuesto Bomberos (seguros)"
                                filterOption={(v, opt) => String(opt?.label ?? '').toLowerCase().includes(v.toLowerCase())}
                                options={accounts.filter(a => !a.isHeader && a.isActive).map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                            </Form.Item>
                          </>
                        )}
                      </div>
                    )}

                    {/* Empleado — visible solo en modo Reembolso de Gastos */}
                    {stepperOcChoice === 'reimbursement' && (
                      <div style={{ background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '10px 12px', marginBottom: 12 }}>
                        <Text strong style={{ fontSize: 12, color: colors.ink, display: 'block', marginBottom: 4 }}>
                          Datos del Empleado
                        </Text>
                        <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
                          Al aprobar se generan dos asientos: (1) Dr Gasto / Cr CxP Proveedor; (2) Dr CxP Proveedor / Cr Cuenta Transitoria Empleado
                        </Text>
                        <Form.Item name="employeeId" label="Empleado"
                          rules={[{ required: true, message: 'Selecciona el empleado' }]}
                          style={{ marginBottom: 0 }}>
                          <Select showSearch allowClear placeholder="Buscar empleado…"
                            options={vendors}
                            notFoundContent="Sin empleados — regístralos en Compras → Proveedores (tipo Empleado)" />
                        </Form.Item>
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
                      <Form.Item name="accountingDate" label="Fecha contable">
                        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                      </Form.Item>
                      {!isFuelStep3 && (
                        <Form.Item name="defaultUnit" label="Unidad de medida">
                          <Select allowClear showSearch placeholder="Unidad por defecto para las líneas"
                            options={unidades.map(u => ({ value: u.code, label: `${u.code} — ${u.name}` }))}
                          />
                        </Form.Item>
                      )}
                    </div>
                    {stepperOcId && (
                      <Form.Item label="OC vinculada" style={{ marginBottom: 6 }}>
                        <Etiqueta color={colors.action}>{stepperPOs?.find(p => p.id === stepperOcId)?.orderNumber ?? 'OC seleccionada'}</Etiqueta>
                      </Form.Item>
                    )}
                  </Form>
                )}

                {/* Paso 4 — Listo */}
                {stepperStep === 4 && stepperResult && (
                  <div style={{ textAlign: 'center', padding: '20px 0' }}>
                    <CheckCircleOutlined style={{ fontSize: 52, color: colors.success, marginBottom: 14 }} />
                    <Text strong style={{ fontSize: 16, display: 'block', marginBottom: 6 }}>DTE Procesado Correctamente</Text>
                    <div style={{ background: colors.successSoft, border: `1px solid ${colors.successSoft}`, borderRadius: 8, padding: '12px 32px', display: 'inline-block', textAlign: 'left', marginTop: 8 }}>
                      <div>
                        <Text type="secondary">{isNC ? 'Nota de Crédito:' : 'Factura:'}</Text>{' '}
                        <Text strong>{stepperResult.invoice?.invoiceNumber}</Text>
                      </div>
                      {stepperResult.invoice?.journalEntryId && (
                        <div><Text type="secondary">Póliza:</Text> <Text strong style={{ color: colors.success }}>Generada automáticamente</Text></div>
                      )}
                      <div><Text type="secondary">Total:</Text> <Text strong>{money(stepperDte.total, stepperDte.moneda)}</Text></div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer navegación */}
              <div style={{ padding: '12px 24px', borderTop: '1px solid rgba(10,10,10,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Button onClick={() => setStepperStep(s => s - 1)}
                  disabled={stepperStep === 0 || stepperStep === 4 || stepperLoading}>
                  ← Anterior
                </Button>
                <Space>
                  {stepperStep < 3 && (
                    <Tooltip title={stepperStep === 1 && vendorLinked && stepperVendorPayableMissing
                      ? 'Configura la Cuenta CxP del proveedor antes de continuar'
                      : undefined}>
                    <Button type="primary" style={{ background: colors.action }}
                      disabled={!canNext || stepperLoading}
                      onClick={async () => {
                        if (stepperStep === 1) {
                          setStepperStep(2)
                          await handleEnterOcStep()
                        } else if (stepperStep === 2) {
                          if (isNC && stepperDte?.vendorId) loadOriginalBills(stepperDte.vendorId)
                          setStepperStep(3)
                        } else {
                          setStepperStep(s => s + 1)
                        }
                      }}
                    >
                      Siguiente →
                    </Button>
                    </Tooltip>
                  )}
                  {stepperStep === 3 && (
                    <Button type="primary" icon={<BookOutlined />} loading={stepperLoading}
                      onClick={() => stepperForm.submit()}>
                      Registrar y Contabilizar
                    </Button>
                  )}
                  {stepperStep === 4 && (
                    <Space>
                      <Button onClick={() => {
                        const next = documents.find(d => d.id !== stepperDte?.id && (d.status === 'pending' || d.status === 'ready'))
                        if (next) openStepper(next); else setStepperDte(null)
                      }}>
                        Procesar siguiente DTE
                      </Button>
                      <Button type="primary" onClick={() => setStepperDte(null)}>
                        Cerrar
                      </Button>
                    </Space>
                  )}
                </Space>
              </div>
            </div>
          )
        })()}
      </Modal>

      {/* ── Modal Registro Masivo ─────────────────────────────────────────── */}
      {(() => {
        const expenseAccounts = accounts.filter(a => !a.isHeader && a.isActive &&
          (a.code?.startsWith('6') || (a as any).type === 'expense'))
        const allDone = batchRows.length > 0 && batchRows.every(r => r.status === 'ok' || r.status === 'skipped' || r.status === 'error' || r.status === 'excluded' || r.missing)
        const canProcess = !batchRunning && batchRows.some(r => !r.missing && r.accountId && r.status === 'pending')
        return (
        <Modal
          open={batchOpen}
          title={<Space><ThunderboltOutlined style={{ color: colors.success }} /><span>Registro Masivo — {batchRows.filter(r => r.status !== 'excluded').length} documento{batchRows.filter(r => r.status !== 'excluded').length !== 1 ? 's' : ''}</span></Space>}
          width={1360}
          footer={null}
          onCancel={() => { if (!batchRunning) { setBatchOpen(false); setBatchRows([]) } }}
          maskClosable={false}
          destroyOnClose
        >
          {batchLoading ? (
            <div style={{ textAlign: 'center', padding: '40px 0' }}><Spin />  <Text type="secondary" style={{ marginLeft: 8 }}>Cargando datos de proveedores…</Text></div>
          ) : (
            <>
              {/* Tabla con cuenta y unidad editables por fila */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: colors.neutralSoft, borderBottom: `2px solid ${colors.borderStrong}` }}>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, minWidth: 155 }}>Proveedor / DTE</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, width: 165 }}>Tipo factura</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, width: 195 }}>Registro</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, minWidth: 185 }}>Cuenta de gasto</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, minWidth: 150 }}>Impuesto</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, width: 90 }}>Unidad</th>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, fontSize: 11, width: 130 }}>Fecha contable</th>
                    <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600, fontSize: 11, width: 80 }}>Total</th>
                    <th style={{ padding: '7px 10px', textAlign: 'center', fontWeight: 600, fontSize: 11, width: 100 }}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {batchRows.map(row => {
                    const lines = row.dteItems ?? []
                    const multiLine = lines.length > 1
                    return (
                      <React.Fragment key={row.id}>
                        {/* Fila principal del DTE */}
                        <tr style={{ borderBottom: lines.length > 0 ? undefined : '1px solid rgba(10,10,10,0.08)', background: row.status === 'excluded' ? colors.neutralSoft : row.missing ? 'rgba(255,127,0,0.10)' : undefined, opacity: row.status === 'excluded' ? 0.45 : 1 }}>
                          <td style={{ padding: '6px 10px' }}>
                            <div style={{ fontWeight: 600, fontSize: 12 }}>{row.vendorName}</div>
                            <div style={{ fontSize: 10, color: colors.muted, marginTop: 1 }}>{row.dteRef}</div>
                            {row.taxLabel && <div style={{ fontSize: 10, color: colors.muted, marginTop: 1 }}>{row.taxLabel}</div>}
                          </td>
                          <td style={{ padding: '4px 6px', verticalAlign: 'top' }}>
                            {row.status === 'pending' ? (
                              <>
                                <Select size="small" style={{ width: '100%' }}
                                  value={row.invoiceType ?? 'goods'}
                                  onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, invoiceType: val } : r))}
                                  options={[
                                    { value: 'goods',          label: 'Bienes' },
                                    { value: 'services',       label: 'Servicios' },
                                    { value: 'fuel',           label: 'Combustible' },
                                    { value: 'special',        label: 'Especial' },
                                    { value: 'exempt',         label: 'Exenta' },
                                    { value: 'donation',       label: 'Donación' },
                                    { value: 'small_taxpayer', label: 'Peq. Contrib.' },
                                  ]}
                                />
                                {row.invoiceType === 'fuel' && (
                                  <Select size="small" style={{ width: '100%', marginTop: 3 }}
                                    placeholder="Tipo combustible"
                                    value={row.idpType}
                                    onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, idpType: val } : r))}
                                    options={Object.entries(IDP_RATES_FE).map(([k, v]) => ({ value: k, label: `${v.label} (Q${v.rate.toFixed(2)}/gal)` }))}
                                  />
                                )}
                              </>
                            ) : (
                              <Text style={{ fontSize: 11, color: colors.muted }}>{row.invoiceType ?? 'goods'}</Text>
                            )}
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            {row.status === 'pending' ? (
                              <>
                                <Select size="small" style={{ width: '100%' }}
                                  value={row.ocType ?? 'direct'}
                                  onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id
                                    ? { ...r, ocType: val as BatchRow['ocType'], employeeId: undefined }
                                    : r))}
                                  options={[
                                    { value: 'direct',        label: 'Compra directa' },
                                    { value: 'select',        label: 'Vincular OC existente' },
                                    { value: 'reimbursement', label: 'Reembolso (Empleado)' },
                                  ]}
                                />
                                {row.ocType === 'reimbursement' && (
                                  <div style={{ marginTop: 4, background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 6, padding: '5px 7px' }}>
                                    <Text style={{ fontSize: 10, color: colors.ink, display: 'block', marginBottom: 3 }}>Empleado</Text>
                                    <Select size="small" style={{ width: '100%' }} showSearch allowClear
                                      placeholder="Buscar empleado…"
                                      value={row.employeeId}
                                      options={vendors}
                                      filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                                      onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, employeeId: val } : r))}
                                      notFoundContent="Sin empleados registrados"
                                    />
                                  </div>
                                )}
                              </>
                            ) : (
                              <Text style={{ fontSize: 11, color: colors.muted }}>
                                {row.ocType === 'reimbursement' ? 'Reembolso' : row.ocType === 'select' ? 'Vincular OC' : 'Compra directa'}
                              </Text>
                            )}
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            {row.status === 'pending' && !multiLine ? (
                              <Select size="small" style={{ width: '100%' }} showSearch
                                placeholder="Seleccionar cuenta…"
                                filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                                value={row.accountId}
                                status={!row.accountId ? 'error' : undefined}
                                onChange={val => {
                                  const acc = expenseAccounts.find(a => a.id === val)
                                  const lbl = acc ? `${acc.code} — ${acc.name}` : val
                                  setBatchRows(prev => prev.map(r => r.id === row.id
                                    ? { ...r, accountId: val, accountLabel: lbl, missing: undefined,
                                        dteItems: r.dteItems?.map(li => ({ ...li, accountId: val, accountLabel: lbl })) }
                                    : r))
                                }}
                                options={expenseAccounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                              />
                            ) : row.status === 'pending' && multiLine ? (
                              <Text style={{ fontSize: 10, color: colors.muted }}>← asigna por línea</Text>
                            ) : (
                              <Text style={{ fontSize: 11, color: colors.muted }}>{row.accountLabel ?? '—'}</Text>
                            )}
                            {row.missing && row.status === 'pending' && (
                              <div style={{ color: colors.accent, fontSize: 10, marginTop: 2 }}>⚠ {row.missing}</div>
                            )}
                            {/* De dónde salió la cuenta: historial de la empresa, nunca el nombre de la cuenta */}
                            {row.motivoCuenta && row.status === 'pending' && (
                              <div style={{ fontSize: 10, color: colors.muted, marginTop: 2, lineHeight: 1.3 }}>
                                {row.nivelSugerencia === 'automatico' ? '✓ ' : ''}{row.motivoCuenta}
                              </div>
                            )}
                          </td>
                          {/* Impuesto con el que se registrará (visible para validar antes de contabilizar) */}
                          <td style={{ padding: '4px 6px', verticalAlign: 'top' }}>
                            {row.taxLabel
                              ? <Text style={{ fontSize: 11 }}>{row.taxLabel}</Text>
                              : <Text style={{ fontSize: 11, color: colors.accent }}>⚠ Sin impuesto en la lista — se resolverá por código al registrar</Text>}
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            {row.status === 'pending' ? (
                              <Select size="small" style={{ width: '100%' }} allowClear placeholder="UND"
                                value={row.defaultUnit}
                                onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, defaultUnit: val ?? undefined } : r))}
                                options={unidades.map(u => ({ value: u.code, label: u.code }))} />
                            ) : (
                              <Text style={{ fontSize: 11, color: colors.muted }}>{row.defaultUnit ?? '—'}</Text>
                            )}
                          </td>
                          <td style={{ padding: '4px 6px' }}>
                            {row.status === 'pending' ? (
                              <DatePicker size="small" style={{ width: '100%' }} format="DD/MM/YYYY"
                                value={row.accountingDate}
                                onChange={val => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, accountingDate: val ?? dayjs() } : r))}
                              />
                            ) : (
                              <Text style={{ fontSize: 11, color: colors.muted }}>{row.accountingDate?.format('DD/MM/YYYY') ?? '—'}</Text>
                            )}
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: 11 }}>{money(row.total, row.moneda)}</td>
                          <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                            {row.status === 'pending' && !row.missing && (
                              <Space size={2} direction="vertical" style={{ alignItems: 'center' }}>
                                <Etiqueta color="default" style={{ fontSize: 10, margin: 0 }}>Pendiente</Etiqueta>
                                <Button size="small" type="text" danger style={{ fontSize: 10, padding: '0 4px', height: 18, lineHeight: '18px' }}
                                  onClick={() => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, status: 'excluded' } : r))}>
                                  Excluir
                                </Button>
                              </Space>
                            )}
                            {row.status === 'pending' && row.missing  && <Etiqueta color="warning" style={{ fontSize: 10 }}>Sin cuenta</Etiqueta>}
                            {row.status === 'excluded'                && (
                              <Space size={2} direction="vertical" style={{ alignItems: 'center' }}>
                                <Etiqueta color="default" style={{ fontSize: 10, margin: 0, textDecoration: 'line-through' }}>Excluida</Etiqueta>
                                <Button size="small" type="text" style={{ fontSize: 10, padding: '0 4px', height: 18, lineHeight: '18px', color: colors.success }}
                                  onClick={() => setBatchRows(prev => prev.map(r => r.id === row.id ? { ...r, status: 'pending' } : r))}>
                                  Incluir
                                </Button>
                              </Space>
                            )}
                            {row.status === 'processing'              && <Etiqueta color="processing" style={{ fontSize: 10 }}>Procesando…</Etiqueta>}
                            {row.status === 'ok'                      && <Etiqueta color="success" style={{ fontSize: 10 }}>✓ {row.result}</Etiqueta>}
                            {row.status === 'skipped'                 && <Tooltip title={row.error}><Etiqueta color="orange" style={{ fontSize: 10 }}>↓ Ya registrada</Etiqueta></Tooltip>}
                            {row.status === 'error'                   && <Tooltip title={row.error}><Etiqueta color="error" style={{ fontSize: 10 }}>✗ Error</Etiqueta></Tooltip>}
                          </td>
                        </tr>
                        {/* Sub-filas de líneas del DTE */}
                        {lines.map((line, idx) => (
                          <tr key={`${row.id}-line-${idx}`} style={{ borderBottom: idx === lines.length - 1 ? '1px solid rgba(10,10,10,0.08)' : '1px solid rgba(10,10,10,0.04)', background: colors.neutralSoft }}>
                            <td colSpan={3} style={{ padding: '3px 10px 3px 24px' }}>
                              <Text style={{ fontSize: 10, color: colors.inkSoft }}>
                                {String(line.descripcion || line.description || '').trim() || `Línea ${idx + 1}`}
                              </Text>
                            </td>
                            <td style={{ padding: '3px 6px' }}>
                              {row.status === 'pending' && multiLine ? (
                                <Select size="small" style={{ width: '100%' }} showSearch allowClear
                                  placeholder="Cuenta línea…"
                                  filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                                  value={line.accountId}
                                  onChange={val => {
                                    const acc = expenseAccounts.find(a => a.id === val)
                                    setBatchRows(prev => prev.map(r => {
                                      if (r.id !== row.id) return r
                                      const newItems = (r.dteItems ?? []).map((li, i) =>
                                        i === idx ? { ...li, accountId: val, accountLabel: acc ? `${acc.code} — ${acc.name}` : val } : li
                                      )
                                      return { ...r, dteItems: newItems, missing: undefined }
                                    }))
                                  }}
                                  options={expenseAccounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                                />
                              ) : (
                                <Text style={{ fontSize: 10, color: colors.muted }}>{line.accountLabel ?? '↳ cuenta DTE'}</Text>
                              )}
                            </td>
                            <td style={{ padding: '3px 6px' }}>
                              <Text style={{ fontSize: 10, color: colors.muted }}>{line.cantidad ? `× ${line.cantidad}` : ''}</Text>
                            </td>
                            <td />
                            <td style={{ padding: '3px 10px', textAlign: 'right', fontSize: 10, color: colors.muted, fontVariantNumeric: 'tabular-nums' }}>
                              {line.total_linea ? `Q ${Number(line.total_linea).toLocaleString('es-GT', { minimumFractionDigits: 2 })}` : ''}
                            </td>
                            <td />
                          </tr>
                        ))}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>

              {/* Resumen + botones */}
              <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: 12, color: colors.muted }}>
                  {batchRows.filter(r => r.missing).length > 0 && (
                    <Text type="warning" style={{ fontSize: 12 }}>
                      {batchRows.filter(r => r.missing).length} sin cuenta — se omitirán
                    </Text>
                  )}
                  {allDone && (
                    <Text style={{ fontSize: 12, color: colors.success }}>
                      ✓ {batchRows.filter(r => r.status === 'ok').length} registrado{batchRows.filter(r => r.status === 'ok').length !== 1 ? 's' : ''}
                      {batchRows.some(r => r.status === 'skipped') && <span style={{ color: colors.accent }}> · {batchRows.filter(r => r.status === 'skipped').length} ya registrada{batchRows.filter(r => r.status === 'skipped').length !== 1 ? 's' : ''} (omitida{batchRows.filter(r => r.status === 'skipped').length !== 1 ? 's' : ''})</span>}
                      {batchRows.some(r => r.status === 'error') && <span style={{ color: colors.danger }}> · {batchRows.filter(r => r.status === 'error').length} con error</span>}
                    </Text>
                  )}
                </div>
                <Space>
                  {!allDone && <Button onClick={() => { if (!batchRunning) { setBatchOpen(false); setBatchRows([]) } }}>Cancelar</Button>}
                  {!allDone ? (
                    <Button type="primary" icon={<ThunderboltOutlined />} loading={batchRunning}
                      disabled={!canProcess}
                      style={{ background: canProcess ? colors.success : undefined, borderColor: canProcess ? colors.success : undefined }}
                      onClick={handleBatchPost}>
                      Registrar {batchRows.filter(r => !r.missing && r.accountId && r.status === 'pending').length} DTE{batchRows.filter(r => !r.missing && r.accountId && r.status === 'pending').length !== 1 ? 's' : ''}
                    </Button>
                  ) : (
                    <Button type="primary"
                      onClick={() => { setBatchOpen(false); setBatchRows([]) }}>
                      Cerrar
                    </Button>
                  )}
                </Space>
              </div>
            </>
          )}
        </Modal>
        )
      })()}

      {/* Modal — Crear proveedor desde DTE SAT */}
      <Modal
        open={!!vendorModalDte}
        title={<Space><UserAddOutlined style={{ color: colors.action }} /><span>Crear proveedor desde DTE SAT</span></Space>}
        okText="Crear proveedor"
        cancelText="Cancelar"
        confirmLoading={createVendorLoading}
        onOk={() => vendorForm.submit()}
        onCancel={() => { setVendorModalDte(null); vendorForm.resetFields() }}
        width={520}
        destroyOnClose
      >
        {vendorModalDte && (
          <>
            <div style={{ background: colors.neutralSoft, borderRadius: 6, padding: '10px 12px', marginBottom: 16 }}>
              <Text strong>{vendorModalDte.nombreEmisor ?? '—'}</Text>
              <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>NIT: {vendorModalDte.nitEmisor ?? '—'} · {vendorModalDte.moneda ?? 'GTQ'}</Text>
            </div>
            <Form form={vendorForm} layout="vertical" size="small" onFinish={handleCreateVendorSubmit}>
              <Form.Item name="name" label="Nombre del proveedor">
                <Input placeholder={vendorModalDte.nombreEmisor ?? 'Nombre'} />
              </Form.Item>
              <Form.Item
                name="payableAccountId"
                label="Cuenta por pagar (CxP)"
                tooltip="Necesaria para generar la póliza contable automáticamente"
              >
                <Select
                  showSearch
                  allowClear
                  placeholder="Busca por código o nombre (ej: 2101 Proveedores)"
                  options={accounts
                    .filter(a => !a.isHeader && a.isActive && (a.code?.startsWith('21') || a.code?.startsWith('2')))
                    .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>

      {/* Modal — Contabilizar DTE SAT */}
      <Modal
        open={!!postingDte}
        title={<Space><BookOutlined style={{ color: colors.action }} /><span>Contabilizar DTE SAT</span></Space>}
        okText="Contabilizar"
        cancelText="Cancelar"
        confirmLoading={postLoading}
        onOk={() => postForm.submit()}
        onCancel={() => { setPostingDte(null); postForm.resetFields() }}
        width={620}
        destroyOnClose
      >
        {postingDte && (
          <>
            <Descriptions
              size="small"
              column={2}
              style={{ marginBottom: 16, background: colors.neutralSoft, padding: '10px 12px', borderRadius: 6 }}
            >
              <Descriptions.Item label="Proveedor SAT" span={2}>
                <Text strong>{postingDte.nombreEmisor ?? '—'}</Text>
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 11 }}>NIT: {postingDte.nitEmisor ?? '—'}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Fecha emisión">
                {postingDte.fechaEmision ? dayjs(postingDte.fechaEmision).format('DD/MM/YYYY') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Serie / DTE">
                {postingDte.serie ?? '—'} / {postingDte.numeroDte ?? '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Subtotal">{money(postingDte.subtotal, postingDte.moneda)}</Descriptions.Item>
              <Descriptions.Item label="IVA">{money(postingDte.totalIva, postingDte.moneda)}</Descriptions.Item>
              <Descriptions.Item label="Total" span={2}>
                <Text strong style={{ fontSize: 14, color: colors.action }}>{money(postingDte.total, postingDte.moneda)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Factura PDF" span={2}>
                {postingDte.pdfKey
                  ? <DocumentLink documentKey={postingDte.pdfKey} docType="fel-pdf-proveedor" label="Ver PDF de la factura" />
                  : postingDte.pdfUrl
                    ? <a href={postingDte.pdfUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>Ver PDF de la factura ↗</a>
                    : <a
                        href={`https://portal.sat.gob.gt/portal/verificar-fel?uuid=${postingDte.uuid}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: colors.accent }}
                      >
                        Ver en portal SAT (verificación FEL) ↗
                      </a>
                }
              </Descriptions.Item>
            </Descriptions>

            <Form form={postForm} layout="vertical" size="small" onFinish={handlePost}>
              <Form.Item
                name="concepto"
                label="Concepto de la compra"
                rules={[{ required: true, message: 'Describe brevemente qué se está comprando' }]}
              >
                <Input.TextArea
                  rows={2}
                  placeholder="Ej: Servicios de publicidad digital — Abril 2026 / Compra de materiales de oficina"
                />
              </Form.Item>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
                <Form.Item
                  name="taxId"
                  label="Impuesto"
                  rules={[{ required: true, message: 'Selecciona el impuesto aplicable' }]}
                >
                  <Select
                    options={taxes.map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))}
                    placeholder="Selecciona el impuesto (IVA)"
                  />
                </Form.Item>
                <Form.Item
                  name="paymentTerms"
                  label="Términos de pago"
                  rules={[{ required: true, message: 'Selecciona términos' }]}
                >
                  <Select
                    options={Object.entries(PAYMENT_TERMS_CONFIG).map(([k, v]) => ({ value: k, label: v }))}
                    placeholder="Contado / crédito"
                  />
                </Form.Item>
              </div>
              <Form.Item
                name="accountId"
                label="Cuenta de gasto"
                rules={[{ required: true, message: 'Selecciona la cuenta contable de gasto' }]}
              >
                <Select
                  showSearch
                  allowClear
                  placeholder="Busca por código o nombre (ej: 6101 Publicidad)"
                  options={accounts
                    .filter(a => !a.isHeader && a.isActive && (a.code?.startsWith('6') || a.type === 'expense'))
                    .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                />
              </Form.Item>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }}>
                <Form.Item name="accountingDate" label="Fecha contable">
                  <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                </Form.Item>
              </div>
            </Form>
          </>
        )}
      </Modal>

      {/* Header + Formulario de importación — bloque unificado */}
      <Card
        bordered={false}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexShrink: 0 }}>
              <Title level={4} style={{ margin: 0, color: colors.ink }}>
                DTE SAT{hasRunningJobs && <Spin size="small" style={{ marginLeft: 8 }} />}
              </Title>
              <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                Bandeja de facturas importadas desde SAT vía APIFY
                {hasRunningJobs && <Text type="warning" style={{ marginLeft: 6, fontSize: 12 }}>· Importación en progreso</Text>}
              </Text>
            </div>
            {!satCredentials.satNit ? (
              <div style={{ fontSize: 11, color: colors.ink, background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 4, padding: '2px 10px', whiteSpace: 'nowrap' }}>
                ⚠ Configura las credenciales SAT de esta empresa en <strong>Configuración → Configuración fiscal</strong>
              </div>
            ) : satCredentials.nivel === 'organizacion' ? (
              <div style={{ fontSize: 11, color: colors.ink, background: colors.accentSoft, border: `1px solid ${colors.accentSoft}`, borderRadius: 4, padding: '2px 10px', whiteSpace: 'nowrap' }}>
                ⚠ NIT {satCredentials.satNit} — configurado a nivel organización, no de esta empresa
              </div>
            ) : (
              <div style={{ fontSize: 11, color: colors.success, background: colors.successSoft, border: `1px solid ${colors.successSoft}`, borderRadius: 4, padding: '2px 10px', whiteSpace: 'nowrap' }}>
                ✓ NIT {satCredentials.satNit} configurado para {activeCompany?.legalName ?? 'esta empresa'}
              </div>
            )}
          </div>
        }
        extra={<Button icon={<ReloadOutlined />} onClick={() => load()} loading={loading} size="small">Actualizar</Button>}
        style={{ borderTop: `3px solid ${colors.action}` }}
        styles={{ body: { paddingTop: 10, paddingBottom: 10 } }}
      >
        <Form form={form} layout={isMobile ? 'vertical' : 'inline'} size="small" onFinish={handleImport} style={{ width: '100%' }}>
          {/* data-tour: el tour resalta rango de fechas + botón Importar como un solo bloque */}
          <div data-tour="compras-dte-importar" style={{ display: isMobile ? 'block' : 'flex', alignItems: 'center', flexWrap: 'wrap', borderRadius: 8 }}>
          <Form.Item name="range" label="Rango de emisión" style={{ marginBottom: isMobile ? 10 : 0 }}
            rules={[{ required: true, message: 'Selecciona el rango de fechas' }]}
          >
            <RangePicker
              style={{ width: isMobile ? '100%' : 280 }}
              presets={[
                { label: 'Este mes',       value: [dayjs().startOf('month'), dayjs()] },
                { label: 'Mes anterior',   value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
                { label: 'Este trimestre', value: [dayjs().subtract(2, 'month').startOf('month'), dayjs()] },
              ]}
            />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            {can('compras:facturas:create') && (
              <Button type="primary" htmlType="submit" icon={<ApiOutlined />} loading={importing}
                disabled={!satCredentials.satNit}
               >
                Importar Recibidos
              </Button>
            )}
          </Form.Item>
          </div>
          <Form.Item style={{ marginBottom: 0 }}>
            <span style={{ fontSize: 11, color: colors.muted }}>
              ⚠️ SAT permite máximo 3 meses por importación
            </span>
          </Form.Item>
        </Form>
      </Card>

      {/* Tabs: Documentos + Jobs */}
      <Tabs
        type="card"
        items={[
          {
            key: 'documentos',
            label: (
              <Space size={4}>
                <FileTextOutlined />
                Documentos SAT
                {(totals.pending.count + totals.ready.count) > 0 && (
                  <Etiqueta color="gold" style={{ fontSize: 10, marginInlineEnd: 0 }}>
                    {totals.pending.count + totals.ready.count} por procesar
                  </Etiqueta>
                )}
              </Space>
            ),
            children: (
              <Card bordered={false}>
                {/* Barra de filtros */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                  <Space wrap>
                    <Input
                      allowClear
                      prefix={<SearchOutlined />}
                      placeholder="Buscar UUID, NIT, proveedor o DTE"
                      value={search}
                      onChange={e => { setSearch(e.target.value); setPage(1) }}
                      style={{ width: 300 }}
                    />
                    <Button
                      size="small"
                      type={!statusFilter ? 'primary' : 'default'}
                      onClick={() => { setStatusFilter(undefined); setPage(1) }}
                    >
                      Todos
                    </Button>
                    {Object.entries(statusConfig).map(([key, cfg]) => (
                      <Button
                        key={key}
                        size="small"
                        type={statusFilter === key ? 'primary' : 'default'}
                        onClick={() => { setStatusFilter(key); setPage(1) }}
                      >
                        {cfg.label}
                        {stats[key]?.count ? ` (${stats[key].count})` : ''}
                      </Button>
                    ))}
                    {stats.pending?.count > 0 && !statusFilter && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: colors.accentSoft, border: `1px solid ${colors.accent}`, borderRadius: 6, padding: '3px 10px', fontSize: 12, color: colors.ink, cursor: 'pointer' }}
                          onClick={openBulkVendorModal}>
                          <WarningOutlined style={{ color: colors.accent }} />
                          <span><strong>{stats.pending.count}</strong> prov. pendientes — <strong>Registrar en lote</strong></span>
                        </div>
                        <Button size="small" loading={creandoProveedores} onClick={crearProveedoresPendientes}
                          title="Los crea con la cuenta por pagar y el plazo que usan los demás proveedores de esta empresa">
                          Crearlos con los datos sugeridos
                        </Button>
                      </>
                    )}
                    {stats.ready?.count > 0 && !statusFilter && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: colors.successSoft, border: `1px solid ${colors.successSoft}`, borderRadius: 6, padding: '3px 10px', fontSize: 12, color: colors.success, cursor: 'pointer' }}
                        onClick={async () => {
                          const res = await getSatDteDocuments({ status: 'ready', limit: 500 })
                          const allReady = (res.data ?? []).filter(isBatchable)
                          openBatchModal(allReady)
                        }}>
                        <CheckCircleOutlined style={{ color: colors.success }} />
                        <span><strong>{stats.ready.count} facturas listas</strong> — Registrar en lote</span>
                      </div>
                    )}
                    {stats.ready?.count > 0 && !statusFilter && can('compras:facturas:create') && (
                      <Button size="small" loading={contabilizandoReconocidos} onClick={registrarReconocidos}
                        title="Solo las que no dejan dudas; las demás quedan en la bandeja con el motivo">
                        Registrar las que Lucía reconoce
                      </Button>
                    )}
                  </Space>
                  {selectedIds.length > 0 && can('compras:facturas:create') && (
                    <Button
                      type="primary"
                      icon={<ThunderboltOutlined />}
                      style={{ flexShrink: 0 }}
                      onClick={() => openBatchModal()}
                    >
                      Registrar {selectedIds.length} seleccionado{selectedIds.length !== 1 ? 's' : ''}
                    </Button>
                  )}
                </div>
                <ResponsiveTable
                  columns={columns}
                  dataSource={documents}
                  rowKey="id"
                  loading={loading}
                  size="small"
                  scroll={{ x: 'max-content', y: 'calc(100vh - 352px)' }}
                  pagination={{
                    current: page,
                    pageSize: PAGE_SIZE,
                    total,
                    showSizeChanger: false,
                    showTotal: t => `${t} documentos`,
                    onChange: (p) => setPage(p),
                  }}
                  rowClassName={row =>
                    row.status === 'ready' ? 'ant-table-row-ready' :
                    row.status === 'error' ? 'ant-table-row-error' : ''
                  }
                  rowSelection={{
                    selectedRowKeys: selectedIds,
                    onChange: keys => setSelectedIds(keys as string[]),
                    getCheckboxProps: row => ({ disabled: !isBatchable(row) }),
                    columnWidth: 36,
                  }}
                  mobileEmptyText="Sin documentos"
                  renderMobileCard={(r: SatDte) => {
                    const money = `${r.moneda && r.moneda !== 'GTQ' ? r.moneda + ' ' : 'Q '}${Number(r.total).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
                    const estado = r.anulado
                      ? <Etiqueta color="red" style={{ margin: 0 }}>Anulado</Etiqueta>
                      : r.status === 'posted' ? <Etiqueta color="green" style={{ margin: 0 }}>Contabilizado</Etiqueta>
                      : r.status === 'duplicate' ? <Etiqueta color="orange" style={{ margin: 0 }}>Duplicado</Etiqueta>
                      : r.status === 'error' ? <Etiqueta color="red" style={{ margin: 0 }}>Error</Etiqueta>
                      : r.status === 'ready' ? <Etiqueta color="blue" style={{ margin: 0 }}>Listo</Etiqueta>
                      : <Etiqueta style={{ margin: 0 }}>Pendiente</Etiqueta>
                    return (
                      <MobileCard
                        title={r.nombreEmisor || '—'}
                        subtitle={
                          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {(r.tipoDocumento || 'DTE')} {r.serie ?? ''}{r.numeroDte ? `-${r.numeroDte}` : ''}
                            {r.fechaEmision ? ` · ${dayjs(r.fechaEmision).format('DD/MM/YYYY')}` : ''}
                          </span>
                        }
                        amount={r.anulado ? 'Q 0.00' : money}
                        status={estado}
                        chevron={false}
                      />
                    )
                  }}
                />
              </Card>
            ),
          },
          {
            key: 'jobs',
            label: (
              <Space size={4}>
                <CloudSyncOutlined />
                Importaciones
                {hasRunningJobs && <Badge status="processing" />}
              </Space>
            ),
            children: (
              <Card bordered={false}>
                {hasRunningJobs && (
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 12, fontSize: 12 }}
                    message="Hay importaciones en curso — sincronizando automáticamente cada 20 segundos"
                    action={<Spin size="small" />}
                  />
                )}
                <Table
                  columns={jobColumns}
                  dataSource={jobs}
                  rowKey="id"
                  loading={loading}
                  size="small"
                  scroll={{ x: 950 }}
                  pagination={false}
                />
              </Card>
            ),
          },
        ]}
      />

      {/* ── Modal Registro Masivo de Proveedores ─────────────────────────── */}
      <Modal
        open={bulkVendorOpen}
        title={<Space><TeamOutlined /><span>Registro masivo de proveedores — {bulkVendorRows.length} nuevo{bulkVendorRows.length !== 1 ? 's' : ''}</span></Space>}
        width="95vw"
        style={{ maxWidth: 1500 }}
        onCancel={() => !bulkVendorRunning && setBulkVendorOpen(false)}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {bulkVendorRows.filter(r => r.status === 'ok').length}/{bulkVendorRows.length} registrados
            </Text>
            <Space>
              <Button onClick={() => setBulkVendorOpen(false)} disabled={bulkVendorRunning}>Cancelar</Button>
              {can('compras:proveedores:create') && (
                <Button
                  type="primary"
                  icon={<ThunderboltOutlined />}
                  loading={bulkVendorRunning}
                  disabled={bulkVendorRunning || bulkVendorRows.every(r => r.status === 'ok')}
                  onClick={handleBulkVendorPost}
                >
                  Registrar todos
                </Button>
              )}
            </Space>
          </div>
        }
      >
        {/* Config común */}
        <div style={{ background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 8, padding: '12px 16px', marginBottom: 16 }}>
          <Text strong style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>Configuración común (se aplica a todos)</Text>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 180px', gap: '8px 12px', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>Cuenta por pagar (CxP) <span style={{ color: colors.danger }}>*</span></div>
              <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="2101 — Proveedores"
                value={bulkCommonPayable} onChange={setBulkCommonPayable}
                filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={accounts.filter(a => !a.isHeader && a.isActive && a.code?.startsWith('2'))
                  .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
            </div>
            <div>
              <div style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>Cuenta de gasto</div>
              <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="Busca por código o nombre"
                value={bulkCommonExpense} onChange={setBulkCommonExpense}
                filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={accounts.filter(a => !a.isHeader && a.isActive && (a.code?.startsWith('5') || a.code?.startsWith('6')))
                  .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
            </div>
            <div>
              <div style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>Impuesto IVA</div>
              <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="12% — Tasa general 12%"
                value={bulkCommonTax} onChange={setBulkCommonTax}
                filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                options={taxes.filter(t => t.code?.startsWith('RG-C')).map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))} />
            </div>
            <div>
              <div style={{ fontSize: 12, color: colors.muted, marginBottom: 4 }}>Condiciones de pago</div>
              <Select size="small" style={{ width: '100%' }} value={bulkCommonTerms} onChange={setBulkCommonTerms}
                options={Object.entries(PAYMENT_TERMS_CONFIG).map(([k, v]) => ({ value: k, label: v }))} />
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Button size="small" type="default" onClick={() => setBulkVendorRows(prev => prev.map(r =>
              r.status !== 'ok' ? {
                ...r,
                payableAccountId:     bulkCommonPayable,
                expenseAccountId:     bulkCommonExpense,
                defaultPurchaseTaxId: bulkCommonTax,
                paymentTerms:         bulkCommonTerms,
              } : r
            ))}>
              Aplicar a todos
            </Button>
          </div>
        </div>

        {/* Tabla de proveedores */}
        <Table<BulkVendorRow>
          size="small"
          pagination={{ pageSize: 20, hideOnSinglePage: true, size: 'small' }}
          rowKey="dteId"
          dataSource={bulkVendorRows}
          scroll={{ x: 1020 }}
          columns={[
            {
              title: 'NIT Emisor', dataIndex: 'nitEmisor', width: 110, fixed: 'left',
              render: (nit: string) => <Etiqueta style={{ fontFamily: 'monospace', fontSize: 11 }}>{nit}</Etiqueta>,
            },
            {
              title: 'Nombre del proveedor', dataIndex: 'name', width: 300,
              render: (name: string, row: BulkVendorRow) => (
                <Input size="small" value={name} disabled={row.status === 'ok' || bulkVendorRunning}
                  onChange={e => setBulkVendorRows(prev => prev.map(r =>
                    r.dteId === row.dteId ? { ...r, name: e.target.value } : r
                  ))} />
              ),
            },
            {
              title: 'Cuenta CxP', dataIndex: 'payableAccountId', width: 240,
              render: (val: string | undefined, row: BulkVendorRow) => (
                <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="2101 — Prov."
                  value={val} disabled={row.status === 'ok' || bulkVendorRunning}
                  onChange={v => setBulkVendorRows(prev => prev.map(r =>
                    r.dteId === row.dteId ? { ...r, payableAccountId: v } : r
                  ))}
                  filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                  options={accounts.filter(a => !a.isHeader && a.isActive && a.code?.startsWith('2'))
                    .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
              ),
            },
            {
              title: 'Cuenta gasto', dataIndex: 'expenseAccountId', width: 240,
              render: (val: string | undefined, row: BulkVendorRow) => (
                <div>
                <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="Gasto..."
                  value={val} disabled={row.status === 'ok' || bulkVendorRunning}
                  onChange={v => setBulkVendorRows(prev => prev.map(r =>
                    r.dteId === row.dteId ? { ...r, expenseAccountId: v } : r
                  ))}
                  filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                  options={accounts.filter(a => !a.isHeader && a.isActive && (a.code?.startsWith('5') || a.code?.startsWith('6')))
                    .map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                {/* De dónde salió la cuenta: del historial de la empresa, nunca del nombre de la cuenta */}
                {row.motivoCuentaGasto && (
                  <div style={{ fontSize: 10, color: colors.muted, marginTop: 2, lineHeight: 1.3 }}>{row.motivoCuentaGasto}</div>
                )}
                </div>
              ),
            },
            {
              title: 'Impuesto IVA', dataIndex: 'defaultPurchaseTaxId', width: 280,
              render: (val: string | undefined, row: BulkVendorRow) => {
                const typeLabel: Record<string, { label: string; color: string }> = {
                  B:     { label: 'Bien',       color: colors.action },
                  S:     { label: 'Servicio',   color: colors.muted },
                  C:     { label: 'Combustible',color: colors.accent },
                  mixed: { label: 'Mixto',      color: colors.muted },
                }
                const chip = row.detectedType ? typeLabel[row.detectedType] : null
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {chip && (
                      <Tag style={{ fontSize: 10, margin: 0, padding: '0 5px', width: 'fit-content', color: chip.color, borderColor: chip.color, background: `${chip.color}15` }}>
                        {chip.label}
                      </Tag>
                    )}
                    <Select showSearch allowClear size="small" style={{ width: '100%' }} placeholder="RG-C01..."
                      value={val} disabled={row.status === 'ok' || bulkVendorRunning}
                      onChange={v => setBulkVendorRows(prev => prev.map(r =>
                        r.dteId === row.dteId ? { ...r, defaultPurchaseTaxId: v } : r
                      ))}
                      filterOption={(input, opt) => String(opt?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                      options={taxes.filter(t => t.code?.startsWith('RG-C')).map(t => ({ value: t.id, label: t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}` }))} />
                  </div>
                )
              },
            },
            {
              title: 'DTEs', dataIndex: 'dteCount', width: 50, align: 'center',
              render: (n: number) => <Badge count={n} color={colors.muted} />,
            },
            {
              title: 'Estado', dataIndex: 'status', width: 115, fixed: 'right',
              render: (status: BulkVendorRow['status'], row: BulkVendorRow) => {
                if (status === 'ok')         return <Etiqueta color="green" icon={<CheckCircleOutlined />}>Registrado</Etiqueta>
                if (status === 'processing') return <Etiqueta color="blue" icon={<Spin />}>Procesando</Etiqueta>
                if (status === 'error')      return <Tooltip title={row.errorMsg}><Etiqueta color="red" icon={<WarningOutlined />}>Error</Etiqueta></Tooltip>
                return <Etiqueta color="gold" icon={<WarningOutlined />}>Pendiente</Etiqueta>
              },
            },
          ]}
        />
      </Modal>
    </Space>
  )
}
