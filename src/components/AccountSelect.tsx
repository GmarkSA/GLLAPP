import { useEffect, useState } from 'react'
import { Select, Tag, Space } from 'antd'
import { BookOutlined } from '@ant-design/icons'
import { getAccounts, type Account } from '../api/catalogo'
import { colors } from '../styles/theme'

export interface AccountFilter {
  groupCode?:             string
  balanceType?:           string
  /** Filtra por varios balanceType (ej: ['Costos','Gastos']) — se aplica en cliente */
  balanceTypes?:          string[]
  isCustomerAccount?:     boolean
  isVendorAccount?:       boolean
  bankLinking?:           boolean
  isFixedAsset?:          boolean
  requiresReconciliation?: boolean
  isInventoryAccount?:    boolean
  /** AccountType del backend: 'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'contra' */
  type?:                  string
  /** AccountSubType del backend, ej. 'cogs' */
  subType?:               string
  /** Filtra cuentas cuyo código empieza con este prefijo, ej. '5' para grupo de costos */
  codePrefix?:            string
}

interface AccountSelectProps {
  filter?:            AccountFilter
  placeholder?:       string
  value?:             string
  onChange?:          (value: string | undefined) => void
  onChangeAccount?:   (account: Account | undefined) => void
  disabled?:          boolean
  size?:              'small' | 'middle' | 'large'
}

const BALANCE_COLOR: Record<string, string> = {
  'Activo':          'blue',
  'Activo Fijo':     'geekblue',
  'Pasivo':          'red',
  'Capital':         'purple',
  'Ingresos':        'green',
  'Costos':          'orange',
  'Gastos':          'volcano',
  'Otros Ingresos':  'cyan',
  'Otros Gastos':    'magenta',
  'Cuentas de Orden':'default',
}

export default function AccountSelect({
  filter, placeholder = 'Selecciona una cuenta...', value, onChange, onChangeAccount, disabled, size,
}: AccountSelectProps) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading,  setLoading]  = useState(false)

  useEffect(() => {
    setLoading(true)
    // Build query params — only include defined boolean flags
    const params: Record<string, string> = {}
    if (filter?.groupCode)                              params.groupCode = filter.groupCode
    if (filter?.balanceType)                            params.balanceType = filter.balanceType
    if (filter?.isCustomerAccount     !== undefined)    params.isCustomerAccount = String(filter.isCustomerAccount)
    if (filter?.isVendorAccount       !== undefined)    params.isVendorAccount = String(filter.isVendorAccount)
    if (filter?.bankLinking           !== undefined)    params.bankLinking = String(filter.bankLinking)
    if (filter?.isFixedAsset          !== undefined)    params.isFixedAsset = String(filter.isFixedAsset)
    if (filter?.requiresReconciliation !== undefined)   params.requiresReconciliation = String(filter.requiresReconciliation)
    if (filter?.isInventoryAccount     !== undefined)   params.isInventoryAccount = String(filter.isInventoryAccount)
    if (filter?.type)                                   params.type = filter.type
    if (filter?.subType)                                params.subType = filter.subType
    if (filter?.codePrefix)                             params.codePrefix = filter.codePrefix

    getAccounts(params)
      .then(data => {
        let list = Array.isArray(data) ? data : []
        // Filtro cliente por varios balanceType (el backend solo soporta uno)
        if (filter?.balanceTypes?.length) {
          list = list.filter(a => filter.balanceTypes!.includes(a.balanceType ?? ''))
        }
        setAccounts(list)
      })
      .catch(() => setAccounts([]))
      .finally(() => setLoading(false))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Select
      showSearch
      allowClear
      loading={loading}
      disabled={disabled}
      size={size}
      value={value}
      onChange={(id, opt) => {
        onChange?.(id)
        if (onChangeAccount) {
          const acc = id ? (opt as any)?.account as Account : undefined
          onChangeAccount(acc)
        }
      }}
      placeholder={
        <Space>
          <BookOutlined style={{ color: colors.muted2 }} />
          {placeholder}
        </Space>
      }
      optionFilterProp="label"
      style={{ width: '100%' }}
      notFoundContent={loading ? 'Cargando...' : 'Sin cuentas disponibles — crea una en Contabilidad → Catálogo'}
      options={accounts.map(a => ({
        value: a.id,
        label: `${a.code} ${a.name}`,   // used for search
        account: a,
      }))}
      optionRender={opt => {
        const a = (opt.data as any).account as Account
        return (
          <Space size={6}>
            <Tag
              color={BALANCE_COLOR[a.balanceType ?? ''] ?? 'default'}
              style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, minWidth: 52, textAlign: 'center' }}
            >
              {a.code}
            </Tag>
            <span style={{ fontSize: 13 }}>{a.name}</span>
          </Space>
        )
      }}
      labelRender={opt => {
        const acct = accounts.find(a => a.id === opt.value)
        if (!acct) return <span>{opt.label}</span>
        return (
          <Space size={6}>
            <BookOutlined style={{ color: colors.action, fontSize: 12 }} />
            <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: colors.action }}>{acct.code}</span>
            <span style={{ fontSize: 13 }}>{acct.name}</span>
          </Space>
        )
      }}
    />
  )
}
