import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tooltip,
  Typography,
  message,
  Drawer,
  InputNumber,
  Divider,
  Badge,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import MobileCard from '../../components/responsive/MobileCard'
import {
  CheckCircleOutlined,
  EditOutlined,
  FileSearchOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  StopOutlined,
  SwapOutlined,
  FilterOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { useCompanyStore } from '../../store/companyStore'
import {
  ACCOUNT_TYPE_CONFIG,
  activateBankAccount,
  deactivateBankAccount,
  getBankAccounts,
  refreshBankBalance,
  type BankAccount,
  type BankAccountType,
} from '../../api/bancos'
import { accountTypeIcon, moneyFmt, pageHeaderStyle, panelStyle } from './bancosShared'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Title, Text } = Typography

/**
 * Estilo «neutra»: el texto de un estado va en negro y el color queda solo en
 * un punto, así el verde, el rojo y el naranja no compiten con el cian.
 */
function Punto({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: colors.ink, whiteSpace: 'nowrap' }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
      {children}
    </span>
  )
}

/** Etiqueta neutra: fondo gris claro y texto negro, sin color por tipo. */
const etiquetaNeutra = { background: colors.neutralSoft, color: colors.ink, border: 'none', margin: 0 } as const

/** Tarjeta de resumen: etiqueta gris, cifra en negro. */
function Resumen({ titulo, valor, punto }: { titulo: string; valor: ReactNode; punto?: string }) {
  return (
    <Card size="small" style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.muted }}>
        {punto && <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: punto }} />}
        {titulo}
      </div>
      <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>{valor}</div>
    </Card>
  )
}

// ── Filtros avanzados ─────────────────────────────────────────────────────────
interface CbAdFilters {
  filterBankName?: string
  filterCurrency?: string[]
  filterBalanceMin?: number | null
  filterBalanceMax?: number | null
}

const CB_EMPTY: CbAdFilters = {}

function applyCbFilters(data: BankAccount[], f: CbAdFilters): BankAccount[] {
  return data.filter(r => {
    if (f.filterBankName && !r.bankName?.toLowerCase().includes(f.filterBankName.toLowerCase())) return false
    if (f.filterCurrency?.length && !f.filterCurrency.includes(r.currency ?? '')) return false
    if (f.filterBalanceMin != null && Number(r.currentBalance ?? 0) < f.filterBalanceMin) return false
    if (f.filterBalanceMax != null && Number(r.currentBalance ?? 0) > f.filterBalanceMax) return false
    return true
  })
}

export default function CuentasBancariasPage() {
  const navigate = useNavigate()
  const activeCompany = useCompanyStore(s => s.activeCompany)
  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [type, setType] = useState<BankAccountType | undefined>()
  const [status, setStatus] = useState<string>('active')

  // Filtros avanzados
  const [cbFilters,    setCbFilters]    = useState<CbAdFilters>(CB_EMPTY)
  const [cbDraft,      setCbDraft]      = useState<CbAdFilters>(CB_EMPTY)
  const [cbFilterOpen, setCbFilterOpen] = useState(false)

  const cbActiveCount = useMemo(() =>
    Object.entries(cbFilters).filter(([, v]) =>
      v != null && (Array.isArray(v) ? v.length > 0 : v !== '')
    ).length
  , [cbFilters])

  const filteredAccounts = useMemo(() => applyCbFilters(accounts, cbFilters), [accounts, cbFilters])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getBankAccounts({
        companyId: activeCompany?.id,
        search: search || undefined,
        type,
        status: status || undefined,
      })
      setAccounts(Array.isArray(data) ? data : [])
    } catch (e) {
      setAccounts([])
      message.error(mensajeDeError(e, 'No se pudieron cargar las cuentas bancarias'))
    } finally {
      setLoading(false)
    }
  }, [activeCompany?.id, search, status, type])

  useEffect(() => { load() }, [load])

  const totals = useMemo(() => {
    const active = accounts.filter(a => a.status === 'active')
    return {
      balance: active.reduce((sum, a) => sum + Number(a.currentBalance || 0), 0),
      active: active.length,
      cards: accounts.filter(a => a.type === 'credit_card').length,
      pending: accounts.reduce((sum, a) => sum + Number(a.uncategorizedCount || 0), 0),
    }
  }, [accounts])

  const handleRefreshBalance = async (account: BankAccount) => {
    try {
      const res = await refreshBankBalance(account.id)
      message.success(`Saldo actualizado: ${moneyFmt(res.balance, account.currency)}`)
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo actualizar el saldo'))
    }
  }

  const handleToggleStatus = async (account: BankAccount) => {
    try {
      if (account.status === 'active') {
        await deactivateBankAccount(account.id)
        message.success('Cuenta desactivada')
      } else {
        await activateBankAccount(account.id)
        message.success('Cuenta activada')
      }
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo actualizar el estado'))
    }
  }

  const openCbFilters = () => { setCbDraft(cbFilters); setCbFilterOpen(true) }
  const applyCbFiltersHandler = () => { setCbFilters(cbDraft); setCbFilterOpen(false) }
  const clearCbFilters = () => { setCbDraft(CB_EMPTY); setCbFilters(CB_EMPTY) }

  const columns: ColumnsType<BankAccount> = [
    {
      title: 'Cuenta',
      dataIndex: 'name',
      width: 300,
      fixed: 'left',
      sorter: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
      render: (_, row) => {
        return (
          <Space align="start">
            <div style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              display: 'grid',
              placeItems: 'center',
              background: colors.neutralSoft,
            }}>
              {accountTypeIcon(row.type, colors.muted)}
            </div>
            <div>
              <Button type="link" style={{ padding: 0, height: 'auto', color: colors.actionText, fontWeight: 600 }}
                onClick={() => navigate(`/bancos/${row.id}`)}>
                {row.name}
              </Button>
              <div style={{ fontSize: 12, color: colors.muted }}>
                {row.bankName || 'Banco no indicado'}
                {row.accountNumber ? ` - ****${row.accountNumber.slice(-4)}` : ''}
              </div>
            </div>
          </Space>
        )
      },
    },
    {
      title: 'Tipo',
      dataIndex: 'type',
      width: 160,
      sorter: (a, b) => (a.type ?? '').localeCompare(b.type ?? ''),
      render: (v: BankAccountType) => {
        return <Etiqueta style={etiquetaNeutra}>{ACCOUNT_TYPE_CONFIG[v]?.label ?? v}</Etiqueta>
      },
    },
    {
      title: 'Moneda',
      dataIndex: 'currency',
      width: 90,
      sorter: (a, b) => (a.currency ?? '').localeCompare(b.currency ?? ''),
      render: v => <Text>{v}</Text>,
    },
    {
      title: 'Saldo sistema',
      dataIndex: 'currentBalance',
      width: 160,
      align: 'right',
      sorter: (a, b) => Number(a.currentBalance ?? 0) - Number(b.currentBalance ?? 0),
      render: (v, row) => <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: colors.ink }}>{moneyFmt(Number(v), row.currency)}</Text>,
    },
    {
      title: 'Saldo banco',
      dataIndex: 'bankBalance',
      width: 160,
      align: 'right',
      render: (v, row) => v == null ? <Text type="secondary">Pendiente</Text> : <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{moneyFmt(Number(v), row.currency)}</Text>,
    },
    {
      title: 'Diferencia',
      key: 'difference',
      width: 140,
      align: 'right',
      render: (_, row) => {
        if (row.bankBalance == null) return <Text type="secondary">-</Text>
        const diff = Number(row.bankBalance) - Number(row.currentBalance)
        // En centavos redondeados: un centavo de diferencia ya no cuadra.
        const cuadra = Math.round(diff * 100) === 0
        return (
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            <Punto color={cuadra ? colors.success : colors.danger}>{cuadra ? 'Cuadra' : moneyFmt(diff, row.currency)}</Punto>
          </span>
        )
      },
    },
    {
      title: 'Cuenta contable',
      dataIndex: 'glAccountCode',
      width: 130,
      render: (_, row) => row.glAccountCode
        ? <Tooltip title={row.glAccountName}><Etiqueta style={etiquetaNeutra}>{row.glAccountCode}</Etiqueta></Tooltip>
        : <Punto color={colors.accent}>Sin vincular</Punto>,
    },
    {
      title: 'Pendientes',
      dataIndex: 'uncategorizedCount',
      width: 110,
      align: 'center',
      render: v => Number(v || 0) > 0
        ? <Punto color={colors.accent}>{Number(v)}</Punto>
        : <Text type="secondary">0</Text>,
    },
    {
      title: 'Último estado',
      dataIndex: 'lastStatementDate',
      width: 130,
      render: v => {
        if (!v) return <Text type="secondary">Sin importar</Text>
        const d = dayjs(v)
        if (!d.isValid() || d.year() < 2000 || d.year() > 2100) return <Text type="secondary">Sin importar</Text>
        return d.format('DD/MM/YYYY')
      },
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      width: 100,
      render: v => <Punto color={v === 'active' ? colors.success : colors.muted2}>{v === 'active' ? 'Activa' : 'Inactiva'}</Punto>,
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 160,
      fixed: 'right',
      render: (_, row) => (
        <Space size={2}>
          <Tooltip title="Ver movimientos">
            <Button size="small" type="text" aria-label={`Ver movimientos de ${row.name}`} icon={<FileSearchOutlined />} onClick={() => navigate(`/bancos/${row.id}`)} />
          </Tooltip>
          <Tooltip title="Editar">
            <Button size="small" type="text" aria-label={`Editar ${row.name}`} icon={<EditOutlined />} onClick={() => navigate(`/bancos/${row.id}/editar`)} />
          </Tooltip>
          <Tooltip title="Conciliación">
            <Button size="small" type="text" aria-label={`Conciliación de ${row.name}`} icon={<CheckCircleOutlined />} onClick={() => navigate(`/bancos/${row.id}/conciliacion`)} />
          </Tooltip>
          <Tooltip title="Actualizar saldo">
            <Button size="small" type="text" aria-label={`Actualizar saldo de ${row.name}`} icon={<ReloadOutlined />} onClick={() => handleRefreshBalance(row)} />
          </Tooltip>
          <Tooltip title={row.status === 'active' ? 'Desactivar' : 'Activar'}>
            <Button
              size="small" type="text"
              aria-label={`${row.status === 'active' ? 'Desactivar' : 'Activar'} ${row.name}`}
              icon={row.status === 'active' ? <StopOutlined /> : <CheckCircleOutlined />}
              danger={row.status === 'active'}
              onClick={() => handleToggleStatus(row)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={pageHeaderStyle}>
        <div>
          <div style={{ fontSize: 13, color: colors.muted, marginBottom: 4 }}>Bancos y tesorería</div>
          <Title level={4} style={{ margin: 0, color: colors.ink }}>Cuentas bancarias</Title>
          <Text type="secondary">
            Saldos de cuentas y tarjetas
            {activeCompany ? ` de ${activeCompany.tradeName || activeCompany.legalName}` : ''}
          </Text>
        </div>
        <Space wrap>
          <Button icon={<SwapOutlined style={{ color: colors.muted }} />} onClick={() => navigate('/bancos/transferencias/nueva')}>Agregar transacción</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/bancos/nuevo')}>
            <span data-tour="bancos-cuenta-nueva">Nueva cuenta</span>
          </Button>
        </Space>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
        <Resumen titulo="Saldo activo" valor={moneyFmt(totals.balance)} />
        <Resumen titulo="Cuentas activas" valor={totals.active} />
        <Resumen titulo="Tarjetas" valor={totals.cards} />
        <Resumen titulo="Sin categorizar" valor={totals.pending} punto={totals.pending ? colors.accent : undefined} />
      </div>

      <Card size="small" style={{ ...panelStyle, marginBottom: 12 }}>
        <Space wrap>
          <Input
            allowClear
            size="small"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onPressEnter={load}
            placeholder="Buscar cuenta, banco o número"
            prefix={<SearchOutlined />}
            style={{ width: 280 }}
          />
          <Select
            allowClear
            size="small"
            placeholder="Tipo"
            value={type}
            onChange={setType}
            style={{ width: 190 }}
            options={Object.entries(ACCOUNT_TYPE_CONFIG).map(([value, cfg]) => ({ value, label: cfg.label }))}
          />
          <Select
            size="small"
            value={status}
            onChange={setStatus}
            style={{ width: 130 }}
            options={[
              { value: 'active', label: 'Activas' },
              { value: 'inactive', label: 'Inactivas' },
              { value: 'all', label: 'Todas' },
            ]}
          />
          <Badge count={cbActiveCount} size="small">
            <Button
              size="small"
              icon={<FilterOutlined />}
              onClick={openCbFilters}
              style={cbActiveCount > 0 ? { borderColor: colors.action, color: colors.actionText } : undefined}
            >
              Filtros
            </Button>
          </Badge>
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Actualizar</Button>
        </Space>
      </Card>

      <Card size="small" style={panelStyle} bodyStyle={{ padding: 0 }}>
        <ResponsiveTable<BankAccount>
          columns={columns}
          dataSource={filteredAccounts}
          rowKey="id"
          size="small"
          loading={loading}
          showSorterTooltip={false}
          scroll={{ x: 'max-content', y: 'calc(100vh - 352px)' }}
          pagination={{ pageSize: 50, showTotal: t => `${t} registros` }}
          locale={{ emptyText: <Empty description="Sin cuentas bancarias" /> }}
          mobileEmptyText="Sin cuentas bancarias"
          renderMobileCard={row => (
            <MobileCard
              onClick={() => navigate(`/bancos/${row.id}`)}
              title={row.name}
              subtitle={
                <span>
                  {row.bankName || 'Banco no indicado'}
                  {row.accountNumber ? ` · ****${row.accountNumber.slice(-4)}` : ''}
                  <br />
                  {ACCOUNT_TYPE_CONFIG[row.type]?.label ?? row.type} · {row.currency}
                </span>
              }
              amount={moneyFmt(Number(row.currentBalance ?? 0), row.currency)}
              amountSub={
                row.bankBalance == null
                  ? 'Saldo banco pendiente'
                  : `Banco ${moneyFmt(Number(row.bankBalance), row.currency)}`
              }
              status={row.status !== 'active' ? <Etiqueta color="default">Inactiva</Etiqueta> : null}
            />
          )}
        />
      </Card>

      {/* Drawer filtros avanzados */}
      <Drawer
        title="Filtros avanzados"
        placement="right"
        width={340}
        open={cbFilterOpen}
        onClose={() => setCbFilterOpen(false)}
        footer={
          <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
            <Button onClick={clearCbFilters}>Limpiar todo</Button>
            <Button type="primary" onClick={applyCbFiltersHandler}>Aplicar</Button>
          </Space>
        }
      >
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Banco</Text>
        <div style={{ display: 'grid', gap: 10, marginTop: 8, marginBottom: 16 }}>
          <Input placeholder="Nombre del banco" size="small" value={cbDraft.filterBankName ?? ''} onChange={e => setCbDraft(d => ({ ...d, filterBankName: e.target.value || undefined }))} allowClear />
        </div>
        <Divider style={{ margin: '0 0 16px' }} />
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Moneda</Text>
        <div style={{ marginTop: 8, marginBottom: 16 }}>
          <Select
            mode="multiple" size="small" placeholder="Moneda"
            value={cbDraft.filterCurrency ?? []}
            onChange={v => setCbDraft(d => ({ ...d, filterCurrency: v.length ? v : undefined }))}
            allowClear style={{ width: '100%' }}
            options={[{ value: 'GTQ', label: 'GTQ' }, { value: 'USD', label: 'USD' }]}
          />
        </div>
        <Divider style={{ margin: '0 0 16px' }} />
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Saldo sistema</Text>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
          <InputNumber placeholder="Mín" size="small" style={{ width: '100%' }} value={cbDraft.filterBalanceMin ?? null} onChange={v => setCbDraft(d => ({ ...d, filterBalanceMin: v ?? null }))} prefix="Q" />
          <InputNumber placeholder="Máx" size="small" style={{ width: '100%' }} value={cbDraft.filterBalanceMax ?? null} onChange={v => setCbDraft(d => ({ ...d, filterBalanceMax: v ?? null }))} prefix="Q" />
        </div>
      </Drawer>
    </div>
  )
}
