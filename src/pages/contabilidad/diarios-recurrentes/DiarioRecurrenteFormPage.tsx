import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import {
  Button, Form, Input, DatePicker, Select, Typography, Divider,
  Table, InputNumber, Space, message, Checkbox, Radio, Tooltip, Popconfirm,
} from 'antd'
import {
  PlusOutlined, DeleteOutlined, ArrowLeftOutlined, SaveOutlined, ReloadOutlined,
  HistoryOutlined, PlayCircleOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  createAsientoRecurrente, getAsientoRecurrente, updateAsientoRecurrente,
  getHistorialAsientoRecurrente, generarAsientoRecurrente,
  type AsientoRecurrente, type LineaPlantilla, type HistorialAsientoRecurrente,
} from '../../../api/asientos-recurrentes'
import { type AsientoDetalle } from '../../../api/asientos'
import { getApiError } from '../../../api/axios'
import { getAccounts, getAccountGroups, type Account } from '../../../api/catalogo'
import { getTaxes, type Tax } from '../../../api/impuestos'
import { getCustomers, getVendors, type Customer, type Vendor } from '../../../api/contactos'
import { getActivosFijos, type ActivoFijo } from '../../../api/activos-fijos'
import { getExchangeRateForDate } from '../../../api/monedas'
import SelectorDimensionesAnaliticas, { useCentrosOptions } from '../../../components/SelectorDimensionesAnaliticas'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title } = Typography

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const formatPeriodo = (periodo: string) => {
  const [year, month] = periodo.split('-')
  return `${MESES[Number(month) - 1]} ${year}`
}

const CURRENCIES = [
  { label: 'GTQ — Quetzal',         value: 'GTQ' },
  { label: 'USD — Dólar americano',  value: 'USD' },
  { label: 'EUR — Euro',             value: 'EUR' },
  { label: 'MXN — Peso mexicano',    value: 'MXN' },
]

interface AccountMeta { isCustomer: boolean; isVendor: boolean; isFixedAsset: boolean }

interface LineState {
  key:              string
  accountId:        string; accountCode: string; accountName: string
  accountMeta:      AccountMeta
  description:      string
  auxiliarId:       string
  taxCode:          string; taxAmount: number | null
  debit:            number | null; credit: number | null
  centroCostoId:    string | null
  centroBeneficioId: string | null
}

const emptyLine = (): LineState => ({
  key: Math.random().toString(36).slice(2),
  accountId: '', accountCode: '', accountName: '',
  accountMeta: { isCustomer: false, isVendor: false, isFixedAsset: false },
  description: '', auxiliarId: '', taxCode: '', taxAmount: null, debit: null, credit: null,
  centroCostoId: null, centroBeneficioId: null,
})

const fromPlantilla = (l: LineaPlantilla): LineState => ({
  key: Math.random().toString(36).slice(2),
  accountId: l.accountId ?? '', accountCode: l.accountCode, accountName: l.accountName,
  accountMeta: { isCustomer: false, isVendor: false, isFixedAsset: false },
  description: l.description ?? '', auxiliarId: '',
  taxCode: '', taxAmount: null,
  debit: Number(l.debit) || null, credit: Number(l.credit) || null,
  centroCostoId: null, centroBeneficioId: null,
})

const fromAsiento = (l: AsientoDetalle['lines'][0]): LineState => ({
  key: Math.random().toString(36).slice(2),
  accountId: l.accountId ?? '', accountCode: l.accountCode, accountName: l.accountName,
  accountMeta: { isCustomer: false, isVendor: false, isFixedAsset: false },
  description: l.description ?? '',
  auxiliarId: l.customerId ?? l.vendorId ?? l.fixedAssetId ?? '',
  taxCode: l.taxCode ?? '', taxAmount: l.taxAmount ? Number(l.taxAmount) : null,
  debit: Number(l.debit) || null, credit: Number(l.credit) || null,
  centroCostoId:    l.centroCostoId    ?? null,
  centroBeneficioId: l.centroBeneficioId ?? null,
})

export default function DiarioRecurrenteFormPage() {
  const { id }      = useParams<{ id: string }>()
  const navigate    = useNavigate()
  const location    = useLocation()
  const desdeDiario = (location.state as any)?.desdeDiario as AsientoDetalle | undefined
  const isNew       = !id || id === 'nueva'

  const [form]      = Form.useForm()
  const [plantilla, setPlantilla]  = useState<AsientoRecurrente | null>(null)
  const [lines,     setLines]      = useState<LineState[]>([emptyLine(), emptyLine()])
  const [accounts,  setAccounts]   = useState<Account[]>([])
  const [groups,    setGroups]     = useState<Account[]>([])
  const [taxes,     setTaxes]      = useState<Tax[]>([])
  const [customers, setCustomers]  = useState<Customer[]>([])
  const [vendors,   setVendors]    = useState<Vendor[]>([])
  const [assets,    setAssets]     = useState<ActivoFijo[]>([])
  const [saving,    setSaving]     = useState(false)
  const [generando, setGenerando]  = useState(false)
  const [historial, setHistorial]  = useState<HistorialAsientoRecurrente[]>([])
  const [nuncaVence, setNuncaVence] = useState(true)
  const [currency,  setCurrency]   = useState('GTQ')
  const [centrosCosto, centrosBeneficio] = useCentrosOptions()
  const [loadingRate, setLoadingRate] = useState(false)
  const [rateMeta,    setRateMeta]    = useState<{ effectiveDate: string; source: string } | null>(null)

  const watchCurrency   = Form.useWatch('currency',    form)
  const watchFechaInicio = Form.useWatch('fechaInicio', form)

  const totalDebit  = lines.reduce((s, l) => s + (l.debit  ?? 0), 0)
  const totalCredit = lines.reduce((s, l) => s + (l.credit ?? 0), 0)
  const diferencia  = totalDebit - totalCredit

  const loadMeta = useCallback(async () => {
    const [all, grps, custs, vends, af, txs] = await Promise.allSettled([
      getAccounts({ activas: true }),
      getAccountGroups(),
      getCustomers({ limit: 500 }),
      getVendors({ limit: 500 }),
      getActivosFijos({ limit: 500 }),
      getTaxes(),
    ])
    if (all.status === 'fulfilled') setAccounts(Array.isArray(all.value) ? all.value : [])
    if (grps.status === 'fulfilled') setGroups(Array.isArray(grps.value) ? grps.value : [])
    if (txs.status === 'fulfilled') setTaxes(Array.isArray(txs.value) ? txs.value : [])
    if (custs.status === 'fulfilled') { const v = custs.value as any; setCustomers(Array.isArray(v) ? v : v?.data ?? []) }
    if (vends.status === 'fulfilled') { const v = vends.value as any; setVendors(Array.isArray(v) ? v : v?.data ?? []) }
    if (af.status   === 'fulfilled') { const v = af.value   as any; setAssets(Array.isArray(v) ? v : v?.data ?? []) }
  }, [])

  const loadPlantilla = useCallback(async () => {
    if (isNew || !id) return
    try {
      const p = await getAsientoRecurrente(id)
      setPlantilla(p)
      const nv = p.nuncaVence !== false
      setNuncaVence(nv)
      form.setFieldsValue({
        nombre: p.nombre, descripcion: p.descripcion, referencia: p.referencia,
        frecuencia: p.frecuencia, diaEjecucion: p.diaEjecucion,
        fechaInicio: p.fechaInicio ? dayjs(p.fechaInicio) : null,
        fechaFin:    p.fechaFin    ? dayjs(p.fechaFin)    : null,
        nuncaVence: nv, autoPublicar: p.autoPublicar, currency: 'GTQ',
      })
      setLines(p.lineas.map(fromPlantilla))
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo cargar la plantilla')) }
    try { setHistorial(await getHistorialAsientoRecurrente(id!)) } catch { /* no crítico */ }
  }, [id, isNew, form])

  useEffect(() => { loadMeta() }, [loadMeta])

  useEffect(() => {
    if (!watchCurrency || watchCurrency === 'GTQ') {
      form.setFieldValue('exchangeRate', 1)
      setRateMeta(null)
      return
    }
    const date = watchFechaInicio ? dayjs(watchFechaInicio).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD')
    setLoadingRate(true)
    getExchangeRateForDate(watchCurrency, date)
      .then(r => {
        const rate = r.officialRate ?? (r.rate > 0 ? 1 / r.rate : 1)
        form.setFieldValue('exchangeRate', Number(rate.toFixed(6)))
        setRateMeta({ effectiveDate: r.effectiveDate, source: r.source })
      })
      .catch(() => message.warning('No se pudo cargar el tipo de cambio para la fecha seleccionada'))
      .finally(() => setLoadingRate(false))
  }, [watchCurrency, watchFechaInicio, form])

  useEffect(() => {
    if (desdeDiario) {
      form.setFieldsValue({
        nombre: `Recurrente: ${desdeDiario.description}`,
        descripcion: desdeDiario.description, referencia: desdeDiario.reference,
        frecuencia: 'MENSUAL', diaEjecucion: 1, fechaInicio: dayjs(),
        nuncaVence: true, autoPublicar: false, currency: desdeDiario.currency ?? 'GTQ',
      })
      setNuncaVence(true)
      setCurrency(desdeDiario.currency ?? 'GTQ')
      setLines(desdeDiario.lines.map(fromAsiento))
    } else { loadPlantilla() }
  }, [desdeDiario, loadPlantilla, form])

  const fetchRate = (currencyCode: string) => {
    if (!currencyCode || currencyCode === 'GTQ') return
    const d = form.getFieldValue('fechaInicio') ? dayjs(form.getFieldValue('fechaInicio')).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD')
    setLoadingRate(true)
    getExchangeRateForDate(currencyCode, d)
      .then(r => {
        const rate = r.officialRate ?? (r.rate > 0 ? 1 / r.rate : 1)
        form.setFieldValue('exchangeRate', Number(rate.toFixed(6)))
        setRateMeta({ effectiveDate: r.effectiveDate, source: r.source })
      })
      .catch(() => message.warning('No se pudo cargar el tipo de cambio'))
      .finally(() => setLoadingRate(false))
  }

  const handleGenerar = async () => {
    if (!id) return
    setGenerando(true)
    try {
      const resultado = await generarAsientoRecurrente(id) as any
      message.success(`Borrador generado: ${resultado?.entryNumber ?? ''}`)
      try { setHistorial(await getHistorialAsientoRecurrente(id)) } catch { /* ignore */ }
    } catch (e: any) {
      message.error(getApiError(e, 'Error al generar'))
    } finally { setGenerando(false) }
  }

  const updateLine = (key: string, patch: Partial<LineState>) =>
    setLines(prev => prev.map(l => l.key === key ? { ...l, ...patch } : l))

  const resolveFlags = (acct: Account | undefined) => {
    if (!acct) return { isCustomer: false, isVendor: false, isFixedAsset: false }
    if (acct.isCustomerAccount || acct.isVendorAccount || acct.isFixedAsset)
      return { isCustomer: acct.isCustomerAccount, isVendor: acct.isVendorAccount, isFixedAsset: acct.isFixedAsset }
    const grp = groups.find(g => g.code === acct.groupCode)
    return { isCustomer: !!grp?.isCustomerAccount, isVendor: !!grp?.isVendorAccount, isFixedAsset: !!grp?.isFixedAsset }
  }

  const setAccount = (key: string, acct: Account) => {
    const flags = resolveFlags(acct)
    updateLine(key, {
      accountId: acct.id, accountCode: acct.code, accountName: acct.name,
      accountMeta: { isCustomer: flags.isCustomer, isVendor: flags.isVendor, isFixedAsset: flags.isFixedAsset },
      auxiliarId: '',
    })
  }

  const taxOptions = [
    { label: 'Sin impuesto', value: '' },
    ...taxes.filter(t => t.isActive).map(t => ({ label: `${t.name} (${Number(t.rate)}%)`, value: t.code })),
  ]
  const taxRateMap = Object.fromEntries(taxes.map(t => [t.code, Number(t.rate) / 100]))

  const recalcTax = (key: string, taxCode: string, debit: number | null, credit: number | null) => {
    const base = (debit ?? 0) || (credit ?? 0)
    const rate = taxRateMap[taxCode] ?? 0
    updateLine(key, { taxCode, taxAmount: rate > 0 ? Math.round(base * rate * 100) / 100 : null })
  }

  const addLine    = () => setLines(prev => [...prev, emptyLine()])
  const removeLine = (key: string) => { if (lines.length > 2) setLines(prev => prev.filter(l => l.key !== key)) }

  const handleSave = async () => {
    try { await form.validateFields() } catch { return }
    const valid = lines.filter(l => l.accountCode || l.accountId)
    if (valid.length < 1) { message.warning('Al menos una línea con cuenta'); return }
    if (Math.abs(diferencia) > 0.01) { message.warning(`No cuadra — diferencia: Q ${Math.abs(diferencia).toFixed(2)}`); return }

    const vals = form.getFieldsValue()
    const dto = {
      nombre: vals.nombre, descripcion: vals.descripcion || undefined,
      referencia: vals.referencia || undefined, frecuencia: vals.frecuencia,
      diaEjecucion: vals.diaEjecucion ?? 1,
      fechaInicio: vals.fechaInicio?.format('YYYY-MM-DD'),
      fechaFin: nuncaVence ? undefined : vals.fechaFin?.format('YYYY-MM-DD'),
      nuncaVence, autoPublicar: vals.autoPublicar === true,
      lineas: valid.map((l, i) => {
        const base: LineaPlantilla = {
          accountId: l.accountId || undefined, accountCode: l.accountCode,
          accountName: l.accountName, description: l.description || undefined,
          debit: l.debit ?? 0, credit: l.credit ?? 0,
          ...(l.centroCostoId    ? { centroCostoId:    l.centroCostoId }    : {}),
          ...(l.centroBeneficioId ? { centroBeneficioId: l.centroBeneficioId } : {}),
        } as any
        if (l.accountMeta.isCustomer)   (base as any).customerId   = l.auxiliarId || undefined
        if (l.accountMeta.isVendor)     (base as any).vendorId     = l.auxiliarId || undefined
        if (l.accountMeta.isFixedAsset) (base as any).fixedAssetId = l.auxiliarId || undefined
        return base
      }),
    }

    setSaving(true)
    try {
      if (isNew || desdeDiario) {
        await createAsientoRecurrente(dto)
        message.success('Plantilla recurrente creada')
        navigate('/contabilidad/diarios-recurrentes', { replace: true, state: null })
      } else {
        await updateAsientoRecurrente(id!, dto)
        message.success('Plantilla actualizada')
        loadPlantilla()
      }
    } catch (e: any) {
      message.error(getApiError(e, 'Error al guardar'))
    } finally { setSaving(false) }
  }

  const fmtCur = (n: number) =>
    `${currency === 'GTQ' ? 'Q' : currency} ${n.toLocaleString('es-GT', { minimumFractionDigits: 2 })}`

  const historialColumns = [
    {
      title: 'Período', dataIndex: 'periodo', width: 140,
      render: (v: string) => <span style={{ fontWeight: 500 }}>{formatPeriodo(v)}</span>,
    },
    {
      title: 'N.º Asiento', width: 165,
      render: (_: any, r: HistorialAsientoRecurrente) => {
        if (!r.asientoGeneradoId) return '—'
        const label = r.asientoGeneradoEntryNumber ?? 'Ver asiento'
        return (
          <Button type="link" size="small" style={{ padding: 0, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
            onClick={() => navigate(`/contabilidad/diarios-manuales/${r.asientoGeneradoId}`)}>
            {label}
          </Button>
        )
      },
    },
    {
      title: 'Estado asiento', dataIndex: 'asientoStatus', width: 120,
      render: (v: string | null) => {
        if (!v) return '—'
        const m: Record<string, { color: string; label: string }> = {
          draft:  { color: 'default', label: 'Borrador' },
          posted: { color: 'success', label: 'Publicado' },
          void:   { color: 'error',   label: 'Anulado' },
        }
        const s = m[v] ?? { color: 'default', label: v }
        return <Etiqueta color={s.color}>{s.label}</Etiqueta>
      },
    },
    {
      title: 'Total', dataIndex: 'totalDebit', width: 140, align: 'right' as const,
      render: (v: number | null) => v != null
        ? `Q ${Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
        : '—',
    },
    {
      title: 'Generado el', dataIndex: 'fechaGeneracion', width: 135,
      render: (v: string) => dayjs(v).format('DD/MM/YYYY HH:mm'),
    },
    {
      title: 'Estado gen.', dataIndex: 'estado', width: 100,
      render: (v: string) => (
        <Etiqueta color={v === 'generado' ? 'success' : 'error'}>
          {v === 'generado' ? 'OK' : 'Error'}
        </Etiqueta>
      ),
    },
  ]

  const lineColumns = [
    {
      title: 'Cuenta', width: 210,
      render: (_: any, r: LineState) => (
        <Select size="small" showSearch value={r.accountId || undefined}
          placeholder="Seleccione una cuenta" optionFilterProp="label" style={{ width: '100%' }}
          options={accounts.filter(a => !a.isHeader && a.isActive)
            .map(a => ({ label: `${a.code} - ${a.name}`, value: a.id }))}
          onChange={(v: string) => { const a = accounts.find(x => x.id === v); if (a) setAccount(r.key, a) }}
        />
      ),
    },
    {
      title: 'Descripción', width: 300,
      render: (_: any, r: LineState) => (
        <Input.TextArea size="small" value={r.description} placeholder="Descripción"
          rows={2} style={{ resize: 'none', height: 60 }}
          onChange={e => updateLine(r.key, { description: e.target.value })} />
      ),
    },
    {
      title: 'Auxiliar', width: 160,
      render: (_: any, r: LineState) => {
        const acct = accounts.find(a => a.id === r.accountId)
        const flags = resolveFlags(acct)
        const isCustomer   = r.accountMeta.isCustomer   || flags.isCustomer
        const isVendor     = r.accountMeta.isVendor     || flags.isVendor
        const isFixedAsset = r.accountMeta.isFixedAsset || flags.isFixedAsset
        if (isCustomer) return (
          <Select size="small" showSearch value={r.auxiliarId || undefined}
            placeholder="Cliente" optionFilterProp="label" style={{ width: '100%' }} allowClear
            options={customers.map((c: any) => ({ label: c.name ?? c.legalName, value: c.id }))}
            onChange={v => updateLine(r.key, { auxiliarId: v ?? '' })} />
        )
        if (isVendor) return (
          <Select size="small" showSearch value={r.auxiliarId || undefined}
            placeholder="Proveedor" optionFilterProp="label" style={{ width: '100%' }} allowClear
            options={vendors.map((v: any) => ({ label: v.name ?? v.legalName, value: v.id }))}
            onChange={v => updateLine(r.key, { auxiliarId: v ?? '' })} />
        )
        if (isFixedAsset) return (
          <Select size="small" showSearch value={r.auxiliarId || undefined}
            placeholder="Activo fijo" optionFilterProp="label" style={{ width: '100%' }} allowClear
            options={assets.map(a => ({ label: `${a.assetNumber} - ${a.name}`, value: a.id }))}
            onChange={v => updateLine(r.key, { auxiliarId: v ?? '' })} />
        )
        return <span style={{ color: colors.muted2, fontSize: 11, paddingLeft: 8 }}>—</span>
      },
    },
    {
      title: 'Impuesto', width: 180,
      render: (_: any, r: LineState) => (
        <Select size="small" value={r.taxCode || ''} style={{ width: '100%' }} options={taxOptions}
          onChange={v => recalcTax(r.key, v, r.debit, r.credit)} />
      ),
    },
    {
      title: 'Débitos', width: 130, align: 'right' as const,
      render: (_: any, r: LineState) => (
        <InputNumber size="small" style={{ width: '100%' }} min={0} max={99999999.99} precision={2}
          controls={false} value={r.debit} placeholder="0.00"
          formatter={v => v != null ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''}
          parser={v => v ? (v.replace(/,/g, '') as any) : ''}
          onChange={v => {
            updateLine(r.key, { debit: v, ...(v && v > 0 ? { credit: null } : {}) })
            if (r.taxCode) recalcTax(r.key, r.taxCode, v, null)
          }} />
      ),
    },
    {
      title: 'Créditos', width: 130, align: 'right' as const,
      render: (_: any, r: LineState) => (
        <InputNumber size="small" style={{ width: '100%' }} min={0} max={99999999.99} precision={2}
          controls={false} value={r.credit} placeholder="0.00"
          formatter={v => v != null ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''}
          parser={v => v ? (v.replace(/,/g, '') as any) : ''}
          onChange={v => {
            updateLine(r.key, { credit: v, ...(v && v > 0 ? { debit: null } : {}) })
            if (r.taxCode) recalcTax(r.key, r.taxCode, null, v)
          }} />
      ),
    },
    {
      title: '', width: 36,
      render: (_: any, r: LineState) => (
        <Button size="small" type="text" danger icon={<DeleteOutlined />}
          disabled={lines.length <= 2} onClick={() => removeLine(r.key)} />
      ),
    },
  ]

  const pageTitle = desdeDiario
    ? `Nuevo diario recurrente (desde ${desdeDiario.entryNumber})`
    : isNew ? 'Nuevo diario recurrente'
    : plantilla ? `Editar plantilla: ${plantilla.nombre}`
    : 'Cargando...'

  return (
    <div style={{ padding: 24, maxWidth: 1300 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/contabilidad/diarios-recurrentes')}>
          Volver
        </Button>
        <Title level={4} style={{ margin: 0, color: colors.ink }}>{pageTitle}</Title>
        {plantilla && <Etiqueta color={plantilla.activo ? 'success' : 'default'}>{plantilla.activo ? 'Activa' : 'Inactiva'}</Etiqueta>}
        <div style={{ flex: 1 }} />
        {!isNew && !desdeDiario && plantilla?.activo && (
          <Popconfirm
            title={`¿Generar borrador de "${plantilla?.nombre}" para el mes actual?`}
            okText="Generar" cancelText="Cancelar"
            onConfirm={handleGenerar}>
            <Button icon={<PlayCircleOutlined />} loading={generando}>
              Generar borrador ahora
            </Button>
          </Popconfirm>
        )}
      </div>

      <Form form={form} layout="vertical" size="small"
        initialValues={{ frecuencia: 'MENSUAL', diaEjecucion: 1, nuncaVence: true, autoPublicar: false, fechaInicio: dayjs(), currency: 'GTQ' }}>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 32px' }}>
          {/* Izquierda */}
          <div>
            <Form.Item label="Nombre del perfil" name="nombre" rules={[{ required: true }]}>
              <Input placeholder="Ej. Honorarios mensuales, Depreciación..." />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Form.Item label="Repetir todo (frecuencia)" name="frecuencia" rules={[{ required: true }]}>
                <Select options={[
                  { label: 'Semanal', value: 'SEMANAL' }, { label: 'Mensual', value: 'MENSUAL' },
                  { label: 'Bimestral', value: 'BIMESTRAL' }, { label: 'Trimestral', value: 'TRIMESTRAL' },
                  { label: 'Semestral', value: 'SEMESTRAL' }, { label: 'Anual', value: 'ANUAL' },
                ]} />
              </Form.Item>
              <Form.Item label="Día de ejecución" name="diaEjecucion">
                <InputNumber style={{ width: '100%' }} min={1} max={28} />
              </Form.Item>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Form.Item label="Comenzar el" name="fechaInicio">
                <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" />
              </Form.Item>
              <Form.Item label="Finaliza el" name="fechaFin">
                <DatePicker style={{ width: '100%' }} format="DD MMM YYYY" disabled={nuncaVence} />
              </Form.Item>
            </div>
            <Form.Item name="nuncaVence" valuePropName="checked" style={{ marginTop: -8 }}>
              <Checkbox onChange={e => setNuncaVence(e.target.checked)}>Nunca vence</Checkbox>
            </Form.Item>
          </div>

          {/* Derecha */}
          <div>
            <Form.Item label="N.º de referencia" name="referencia">
              <Input placeholder="Referencia para los asientos generados" />
            </Form.Item>
            <Form.Item label="Descripción / Concepto" name="descripcion">
              <Input.TextArea placeholder="Descripción del asiento recurrente" rows={2}
                style={{ resize: 'none' }} />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Form.Item label="Moneda" name="currency">
                <Select options={CURRENCIES} onChange={v => setCurrency(v)} />
              </Form.Item>
              {currency !== 'GTQ' ? (
                <Form.Item label="Tipo de cambio" name="exchangeRate"
                  extra={rateMeta ? `Tasa del ${dayjs(rateMeta.effectiveDate).format('DD/MM/YYYY')} · ${rateMeta.source}` : undefined}>
                  <InputNumber style={{ width: '100%' }} min={0} precision={6}
                    placeholder="0.000000"
                    addonAfter={
                      <Tooltip title="Recargar tasa desde configuración">
                        <ReloadOutlined spin={loadingRate} onClick={() => fetchRate(currency)}
                          style={{ cursor: 'pointer', color: colors.action }} />
                      </Tooltip>
                    } />
                </Form.Item>
              ) : (
                <Form.Item label="Método informes" name="reportingMethod">
                  <Select options={[
                    { label: 'Acumulación y efectivo', value: 'ACCRUAL_CASH' },
                    { label: 'Solo devengo', value: 'ACCRUAL' },
                    { label: 'Sólo efectivo', value: 'CASH' },
                  ]} defaultValue="ACCRUAL_CASH" />
                </Form.Item>
              )}
            </div>
            {currency !== 'GTQ' && (
              <Form.Item label="Método informes" name="reportingMethod">
                <Select options={[
                  { label: 'Acumulación y efectivo', value: 'ACCRUAL_CASH' },
                  { label: 'Solo devengo', value: 'ACCRUAL' },
                  { label: 'Sólo efectivo', value: 'CASH' },
                ]} defaultValue="ACCRUAL_CASH" />
              </Form.Item>
            )}
            <Form.Item name="autoPublicar" valuePropName="checked">
              <Checkbox>Publicar automáticamente (sin revisión manual)</Checkbox>
            </Form.Item>
          </div>
        </div>

        <Divider style={{ margin: '8px 0 16px' }} />

        <Table dataSource={lines} columns={lineColumns} rowKey="key"
          size="small" pagination={false} locale={{ emptyText: 'Sin líneas' }}
          expandable={{
            showExpandColumn: false,
            expandedRowKeys: lines.map(l => l.key),
            expandedRowRender: (r: LineState) => (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px 6px', background: colors.neutralSoft }}>
                <span style={{ fontSize: 11, color: colors.muted, whiteSpace: 'nowrap' }}>Dimensiones:</span>
                <SelectorDimensionesAnaliticas
                  layout="compact" size="small"
                  centrosCosto={centrosCosto} centrosBeneficio={centrosBeneficio}
                  value={{ centroCostoId: r.centroCostoId, centroBeneficioId: r.centroBeneficioId }}
                  onChange={v => updateLine(r.key, { centroCostoId: v.centroCostoId ?? null, centroBeneficioId: v.centroBeneficioId ?? null })}
                />
              </div>
            ),
          }} />
        <Button type="dashed" icon={<PlusOutlined />}
          style={{ marginTop: 8, width: '100%' }} onClick={addLine}>
          Añadir nueva fila
        </Button>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, minWidth: 420 }}>
            <tbody>
              <tr>
                <td style={{ padding: '4px 20px', color: colors.inkSoft }}>Subtotal</td>
                <td style={{ padding: '4px 20px', textAlign: 'right' }}>{fmtCur(totalDebit)}</td>
                <td style={{ padding: '4px 20px', textAlign: 'right' }}>{fmtCur(totalCredit)}</td>
              </tr>
              <tr style={{ fontWeight: 700, fontSize: 14 }}>
                <td style={{ padding: '4px 20px', borderTop: '1px solid rgba(10,10,10,0.08)' }}>Total ({currency})</td>
                <td style={{ padding: '4px 20px', textAlign: 'right', borderTop: '1px solid rgba(10,10,10,0.08)' }}>{fmtCur(totalDebit)}</td>
                <td style={{ padding: '4px 20px', textAlign: 'right', borderTop: '1px solid rgba(10,10,10,0.08)' }}>{fmtCur(totalCredit)}</td>
              </tr>
              <tr>
                <td style={{ padding: '4px 20px', color: diferencia !== 0 ? colors.danger : colors.success }}>Diferencia</td>
                <td colSpan={2} style={{ padding: '4px 20px', textAlign: 'right', color: diferencia !== 0 ? colors.danger : colors.success, fontWeight: 600 }}>{fmtCur(Math.abs(diferencia))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <Divider style={{ margin: '16px 0' }} />
        <Space>
          <Button type="primary" icon={<SaveOutlined />}
            loading={saving} disabled={Math.abs(diferencia) > 0.01} onClick={handleSave}>
            {isNew || desdeDiario ? 'Crear plantilla' : 'Guardar cambios'}
          </Button>
          <Button onClick={() => navigate('/contabilidad/diarios-recurrentes')}>Cancelar</Button>
        </Space>
      </Form>

      {!isNew && !desdeDiario && (
        <>
          <Divider style={{ margin: '24px 0 12px' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <HistoryOutlined style={{ color: colors.action }} />
            <span style={{ fontWeight: 600, color: colors.action }}>
              Historial de generaciones {historial.length > 0 ? `(${historial.length})` : ''}
            </span>
          </div>
          <Table
            dataSource={historial} columns={historialColumns} rowKey="id"
            size="small" pagination={false}
            locale={{ emptyText: 'Sin generaciones registradas aún' }}
          />
        </>
      )}
    </div>
  )
}
