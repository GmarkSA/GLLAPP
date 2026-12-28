import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button, Table, Space, Popconfirm, message, Typography, Empty, Card,
} from 'antd'
import {
  PlusOutlined, EyeOutlined, DeleteOutlined, FundProjectionScreenOutlined,
  CheckCircleOutlined, LockOutlined, RollbackOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import {
  getPresupuestos, deletePresupuesto, updatePresupuesto, type Budget, type BudgetStatus,
  STATUS_COLOR, STATUS_LABEL,
} from '../../../api/presupuesto'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title, Text } = Typography

export default function PresupuestosPage() {
  const navigate = useNavigate()
  const [data,    setData]    = useState<Budget[]>([])
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try { setData(await getPresupuestos()) }
    catch { setData([]) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const handleDelete = async (id: string) => {
    try { await deletePresupuesto(id); message.success('Presupuesto eliminado'); load() }
    catch (e: any) { message.error(mensajeDeError(e, 'No se pudo eliminar')) }
  }

  const handleStatus = async (id: string, status: BudgetStatus) => {
    try { await updatePresupuesto(id, { status }); load() }
    catch (e: any) { message.error(mensajeDeError(e, 'No se pudo cambiar el estado')) }
  }


  const columns = [
    {
      title: 'Nombre', dataIndex: 'nombre',
      render: (v: string, r: Budget) => (
        <a onClick={() => navigate(`/contabilidad/presupuesto/${r.id}`)} style={{ fontWeight: 600 }}>{v}</a>
      ),
    },
    { title: 'Año Fiscal', dataIndex: 'anioFiscal', width: 100, align: 'center' as const },
    {
      title: 'Período', dataIndex: 'periodo', width: 120,
      render: (v: string) => <Etiqueta>{v}</Etiqueta>,
    },
    {
      title: 'Estado', dataIndex: 'status', width: 110,
      render: (v: BudgetStatus) => <Etiqueta color={STATUS_COLOR[v]}>{STATUS_LABEL[v]}</Etiqueta>,
    },
    {
      title: 'Creado', dataIndex: 'createdAt', width: 120,
      render: (v: string) => dayjs(v).format('DD/MM/YYYY'),
    },
    {
      title: '', width: 260, align: 'right' as const,
      render: (_: any, r: Budget) => (
        <Space size={4}>
          <Button size="small" icon={<EyeOutlined />}
            onClick={() => navigate(`/contabilidad/presupuesto/${r.id}`)}>
            Editar
          </Button>
          <Button size="small" icon={<FundProjectionScreenOutlined />}
            onClick={() => navigate(`/contabilidad/presupuesto/${r.id}/vs-real`)}>
            Vs Real
          </Button>
          {r.status === 'BORRADOR' && (
            <Button size="small" icon={<CheckCircleOutlined />} style={{ color: colors.success, borderColor: colors.success }}
              onClick={() => handleStatus(r.id, 'ACTIVO')}>
              Activar
            </Button>
          )}
          {r.status === 'ACTIVO' && (
            <Button size="small" icon={<LockOutlined />}
              onClick={() => handleStatus(r.id, 'CERRADO')}>
              Cerrar
            </Button>
          )}
          {(r.status === 'CERRADO') && (
            <Button size="small" icon={<RollbackOutlined />}
              onClick={() => handleStatus(r.id, 'ACTIVO')}>
              Reabrir
            </Button>
          )}
          <Popconfirm title="¿Eliminar este presupuesto?" okText="Eliminar" okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <Title level={4} style={{ margin: 0, color: colors.ink }}>Presupuestos</Title>
        <Button type="primary" icon={<PlusOutlined />}
          onClick={() => navigate('/contabilidad/presupuesto/nuevo')}>
          Nuevo
        </Button>
      </div>

      {!loading && data.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '60px 0' }}>
          <Empty
            image={<FundProjectionScreenOutlined style={{ fontSize: 64, color: colors.muted2 }} />}
            imageStyle={{ height: 80 }}
            description={
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, color: colors.ink, marginBottom: 8 }}>
                  Presupueste las finanzas de su negocio. Esté al tanto de sus gastos.
                </div>
                <Text type="secondary">
                  Cree presupuestos para las diversas actividades de su negocio, compárelos con los reales y vea cómo está funcionando su empresa.
                </Text>
              </div>
            }
          >
            <Button type="primary" size="large" style={{ marginTop: 16 }}
              onClick={() => navigate('/contabilidad/presupuesto/nuevo')}>
              CREAR PRESUPUESTO
            </Button>
          </Empty>
        </Card>
      ) : (
        <ResponsiveTable
          scroll={{ y: 'calc(100vh - 330px)' }}
          dataSource={data} columns={columns} rowKey="id"
          loading={loading} size="small"
          pagination={{ pageSize: 20, showTotal: t => `${t} presupuestos` }}
          mobileEmptyText="Sin presupuestos"
          renderMobileCard={(r: Budget) => (
            <MobileCard
              chevron={false}
              title={r.nombre}
              subtitle={
                <span>
                  Año {r.anioFiscal} · {r.periodo}
                  <br />
                  Creado {dayjs(r.createdAt).format('DD/MM/YYYY')}
                </span>
              }
              status={<Etiqueta color={STATUS_COLOR[r.status]}>{STATUS_LABEL[r.status]}</Etiqueta>}
              extra={
                <Space size={4} wrap>
                  <Button size="small" icon={<EyeOutlined />}
                    onClick={() => navigate(`/contabilidad/presupuesto/${r.id}`)}>Editar</Button>
                  <Button size="small" icon={<FundProjectionScreenOutlined />}
                    onClick={() => navigate(`/contabilidad/presupuesto/${r.id}/vs-real`)}>Vs Real</Button>
                  {r.status === 'BORRADOR' && (
                    <Button size="small" icon={<CheckCircleOutlined />} style={{ color: colors.success, borderColor: colors.success }}
                      onClick={() => handleStatus(r.id, 'ACTIVO')}>Activar</Button>
                  )}
                  {r.status === 'ACTIVO' && (
                    <Button size="small" icon={<LockOutlined />}
                      onClick={() => handleStatus(r.id, 'CERRADO')}>Cerrar</Button>
                  )}
                  {r.status === 'CERRADO' && (
                    <Button size="small" icon={<RollbackOutlined />}
                      onClick={() => handleStatus(r.id, 'ACTIVO')}>Reabrir</Button>
                  )}
                  <Popconfirm title="¿Eliminar este presupuesto?" okText="Eliminar" okButtonProps={{ danger: true }}
                    onConfirm={() => handleDelete(r.id)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              }
            />
          )}
        />
      )}
    </div>
  )
}
