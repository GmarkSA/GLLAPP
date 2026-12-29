import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Table, Button, Space, Popconfirm, message, Typography, Badge, Modal, Tooltip,
} from 'antd'
import {
  PlusOutlined, EditOutlined, StarOutlined, StarFilled, BankOutlined,
  DatabaseOutlined, DeleteOutlined, StopOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import { companiesApi } from '../../../api/companies'
import { getBillingState } from '../../../api/billing'
import type { Company } from '../../../store/authStore'
import { useCompanyStore } from '../../../store/companyStore'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

function formatOrgId(c: Company): string {
  return parseInt(c.id.replace(/-/g, '').slice(0, 8), 16).toString()
}

const { Title } = Typography

const STATUS_COLOR: Record<string, string> = {
  active:    'success',
  suspended: 'warning',
  liquidated:'default',
}
const STATUS_LABEL: Record<string, string> = {
  active:    'Activa',
  suspended: 'Suspendida',
  liquidated:'Liquidada',
}

export default function EmpresasPage() {
  const navigate         = useNavigate()
  const setActiveCompany = useCompanyStore(s => s.setActiveCompany)
  const activeCompanyId  = useCompanyStore(s => s.activeCompany?.id ?? null)
  const [companies, setCompanies]   = useState<Company[]>([])
  const [maxCompanies, setMaxCompanies] = useState<number>(Infinity)
  const [loading, setLoading]       = useState(false)
  const [migrating, setMigrating]   = useState<string | null>(null)
  const [toggling, setToggling]     = useState<string | null>(null)
  const [deleting, setDeleting]     = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const data = await companiesApi.getAll()
      setCompanies(data)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron cargar las empresas'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    getBillingState()
      .then(b => {
        const pc = b.plans.find(p => p.plan === b.tenant.plan)
        if (pc?.maxCompanies) setMaxCompanies(Number(pc.maxCompanies))
      })
      .catch(() => {})
  }, [])

  const handleSetDefault = async (id: string) => {
    try {
      await companiesApi.setDefault(id)
      message.success('Empresa principal actualizada — la suscripción de Lucía se factura a su nombre')
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo cambiar empresa predeterminada'))
    }
  }

  const handleSwitch = (company: Company) => {
    setActiveCompany(company)
    message.success(`Empresa activa: ${company.legalName}`)
  }

  const handleToggleStatus = async (company: Company) => {
    const newStatus = company.status === 'active' ? 'suspended' : 'active'
    setToggling(company.id)
    try {
      await companiesApi.update(company.id, { status: newStatus } as any)
      message.success(newStatus === 'suspended' ? 'Empresa bloqueada' : 'Empresa activada')
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo cambiar estado de la empresa'))
    } finally {
      setToggling(null)
    }
  }

  const handleDelete = async (company: Company) => {
    setDeleting(company.id)
    try {
      await companiesApi.remove(company.id)
      message.success(`Empresa "${company.legalName}" eliminada`)
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo eliminar la empresa'))
    } finally {
      setDeleting(null)
    }
  }

  const handleMigrate = (company: Company) => {
    Modal.confirm({
      title: 'Migrar datos históricos',
      icon: <DatabaseOutlined style={{ color: colors.muted }} />,
      content: (
        <div>
          <p>Esto asignará todos los registros sin empresa (cuentas contables, clientes, facturas, proveedores, etc.) a <b>{company.legalName}</b>.</p>
          <p style={{ color: colors.muted, fontSize: 12 }}>Operación de una sola vez — segura de ejecutar.</p>
        </div>
      ),
      okText: 'Migrar ahora',
      cancelText: 'Cancelar',
      onOk: async () => {
        setMigrating(company.id)
        try {
          const result: Record<string, number> = await companiesApi.migrateLegacy(company.id)
          const total = Object.values(result).filter(v => v > 0).reduce((a, b) => a + b, 0)
          const details = Object.entries(result)
            .filter(([, v]) => v > 0)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ')
          Modal.success({
            title: '¡Migración completada!',
            content: (
              <div>
                <p><b>{total}</b> registros migrados a {company.legalName}.</p>
                {details && <p style={{ fontSize: 12, color: colors.muted }}>{details}</p>}
                <p style={{ marginTop: 8 }}>Recarga la página para ver los datos.</p>
              </div>
            ),
            onOk: () => window.location.reload(),
          })
        } catch (e: any) {
          message.error(mensajeDeError(e, 'No se pudo completar la migración'))
        } finally {
          setMigrating(null)
        }
      },
    })
  }

  const columns: ColumnsType<Company> = [
    {
      title: '',
      width: 32,
      render: (_: any, r: Company) => r.isDefault
        ? <StarFilled style={{ color: colors.accent }} />
        : <StarOutlined style={{ color: colors.muted2 }} />,
    },
    {
      title: 'Empresa',
      dataIndex: 'legalName',
      render: (v: string, r: Company) => (
        <div>
          <Space>
            <BankOutlined style={{ color: colors.muted }} />
            <span style={{ fontWeight: 600 }}>{v}</span>
            {r.id === activeCompanyId && <Etiqueta color={colors.action} style={{ marginLeft: 4 }}>Activa</Etiqueta>}
          </Space>
          {r.tradeName && r.tradeName !== v && (
            <div style={{ color: colors.muted, fontSize: 11, marginLeft: 20 }}>{r.tradeName}</div>
          )}
        </div>
      ),
    },
    {
      title: 'ID Organización',
      width: 140,
      render: (_: any, r: Company) => (
        <Etiqueta
          color="cyan"
          style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 11, cursor: 'pointer' }}
          onClick={() => { navigator.clipboard.writeText(formatOrgId(r)); message.success('ID copiado') }}
        >
          {formatOrgId(r)}
        </Etiqueta>
      ),
    },
    {
      title: 'NIT / Tax ID',
      width: 130,
      render: (_: any, r: Company) => r.taxId
        ? <span><b style={{ color: colors.muted }}>{r.taxIdLabel || 'ID'}:</b> {r.taxId}</span>
        : <span style={{ color: colors.muted2 }}>—</span>,
    },
    {
      title: 'País',
      width: 70,
      render: (_: any, r: Company) => (
        <Space size={4}>
          <Etiqueta style={{ margin: 0, fontSize: 11 }}>{r.countryCode}</Etiqueta>
          <span style={{ color: colors.muted2, fontSize: 11 }}>{r.currencyCode}</span>
        </Space>
      ),
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      width: 110,
      render: (v: string) => <Badge status={STATUS_COLOR[v] as any} text={STATUS_LABEL[v] || v} />,
    },
    {
      title: 'Acciones',
      width: 240,
      render: (_: any, r: Company) => (
        <Space>
          <Button size="small" onClick={() => handleSwitch(r)}>Usar</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => navigate(`/configuracion/empresas/${r.id}`)}>Editar</Button>
          {!r.isDefault && (
            <Popconfirm title="¿Marcar como empresa principal?"
              description="La suscripción de Lucía se factura a nombre y NIT de la empresa principal."
              onConfirm={() => handleSetDefault(r.id)}>
              <Button size="small" icon={<StarOutlined />} />
            </Popconfirm>
          )}
          <Popconfirm
            title={r.status === 'active' ? '¿Bloquear esta empresa?' : '¿Activar esta empresa?'}
            description={r.status === 'active' ? 'Los usuarios no podrán operar con ella.' : 'Volverá a estar disponible para operar.'}
            onConfirm={() => handleToggleStatus(r)}
            okText="Sí"
            cancelText="No"
          >
            <Button
              size="small"
              icon={r.status === 'active' ? <StopOutlined /> : <CheckCircleOutlined />}
              loading={toggling === r.id}
              title={r.status === 'active' ? 'Bloquear empresa' : 'Activar empresa'}
            />
          </Popconfirm>
          {!r.isDefault && (
            <Popconfirm
              title="¿Eliminar esta empresa?"
              description="Se eliminarán todos sus datos. Esta acción no se puede deshacer."
              onConfirm={() => handleDelete(r)}
              okText="Eliminar"
              okButtonProps={{ danger: true }}
              cancelText="Cancelar"
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                loading={deleting === r.id}
                title="Eliminar empresa"
              />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  const handleDiagnose = async () => {
    try {
      const data = await companiesApi.diagnoseData()
      Modal.info({
        title: 'Diagnóstico de datos',
        width: 600,
        content: (
          <pre style={{ fontSize: 11, maxHeight: 400, overflow: 'auto', background: colors.neutralSoft, padding: 12, borderRadius: 4 }}>
            {JSON.stringify(data, null, 2)}
          </pre>
        ),
      })
    } catch (e: any) {
      const status  = e?.response?.status
      const detail  = e?.response?.data?.message ?? e?.message ?? String(e)
      Modal.error({
        title: `Error diagnóstico (HTTP ${status ?? 'sin respuesta'})`,
        content: <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>{detail}</pre>,
      })
    }
  }

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>Empresas</Title>
        <Space>
          <Button icon={<StarOutlined />} onClick={() => navigate('/onboarding/rapido')}>
            Onboarding rápido con plantilla
          </Button>
          <Tooltip title={companies.length >= maxCompanies ? `Tu plan permite ${maxCompanies} empresa${maxCompanies !== 1 ? 's' : ''}. Actualiza tu suscripción para agregar más.` : undefined}>
            <Button type="primary" icon={<PlusOutlined />}
              disabled={companies.length >= maxCompanies}
              style={{ background: companies.length >= maxCompanies ? undefined : colors.action }}
              onClick={() => navigate('/configuracion/empresas/nueva')}>
              Nueva Empresa
            </Button>
          </Tooltip>
        </Space>
      </div>
      <ResponsiveTable
        scroll={{ y: 'calc(100vh - 330px)' }}
        rowKey="id"
        columns={columns}
        dataSource={companies}
        loading={loading}
        size="small"
        pagination={false}
        rowClassName={(r) => r.id === activeCompanyId ? 'ant-table-row-selected' : ''}
        mobileEmptyText="Sin empresas registradas"
        renderMobileCard={(r: Company) => (
          <MobileCard
            chevron={false}
            title={
              <span>
                {r.isDefault && <StarFilled style={{ color: colors.accent, marginRight: 6 }} />}
                {r.legalName}
              </span>
            }
            subtitle={
              <span>
                {r.tradeName && r.tradeName !== r.legalName ? <>{r.tradeName}<br /></> : null}
                {/* El ID de organización es lo que se pide en soporte: a la vista. */}
                ID org <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatOrgId(r)}</span>
                <br />
                {r.taxId ? `${r.taxIdLabel || 'ID'}: ${r.taxId}` : 'sin NIT'}
                {' · '}
                {r.countryCode} {r.currencyCode}
              </span>
            }
            status={
              <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                {r.id === activeCompanyId && <Etiqueta color={colors.action} style={{ margin: 0 }}>Activa</Etiqueta>}
                <Badge status={STATUS_COLOR[r.status] as any} text={STATUS_LABEL[r.status] || r.status} />
              </span>
            }
            extra={
              <Space wrap size={4}>
                <Button size="small" onClick={() => handleSwitch(r)}>Usar</Button>
                <Button size="small" icon={<EditOutlined />}
                  onClick={() => navigate(`/configuracion/empresas/${r.id}`)}>Editar</Button>
                {!r.isDefault && (
                  <Popconfirm title="¿Marcar como empresa principal?"
                    description="La suscripción de Lucía se factura a nombre y NIT de la empresa principal."
                    onConfirm={() => handleSetDefault(r.id)}>
                    <Button size="small" icon={<StarOutlined />}>Principal</Button>
                  </Popconfirm>
                )}
                <Popconfirm
                  title={r.status === 'active' ? '¿Bloquear esta empresa?' : '¿Activar esta empresa?'}
                  description={r.status === 'active' ? 'Los usuarios no podrán operar con ella.' : 'Volverá a estar disponible para operar.'}
                  onConfirm={() => handleToggleStatus(r)}
                  okText="Sí" cancelText="No"
                >
                  <Button size="small" loading={toggling === r.id}
                    icon={r.status === 'active' ? <StopOutlined /> : <CheckCircleOutlined />}>
                    {r.status === 'active' ? 'Bloquear' : 'Activar'}
                  </Button>
                </Popconfirm>
                {!r.isDefault && (
                  <Popconfirm
                    title="¿Eliminar esta empresa?"
                    description="Se eliminarán todos sus datos. Esta acción no se puede deshacer."
                    onConfirm={() => handleDelete(r)}
                    okText="Eliminar" okButtonProps={{ danger: true }} cancelText="Cancelar"
                  >
                    <Button size="small" danger icon={<DeleteOutlined />} loading={deleting === r.id} />
                  </Popconfirm>
                )}
              </Space>
            }
          />
        )}
      />
    </div>
  )
}
