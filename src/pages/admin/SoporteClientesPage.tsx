import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Input, Table, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CustomerServiceOutlined, LoginOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { soporteGllApi, guardarSesionSoporte, type ClienteSoporte } from '../../api/soporteGll'

const { Title, Text } = Typography

const PLAN_LABEL: Record<string, string> = {
  basic: 'Básico', professional: 'Pro', enterprise: 'Máximo', contador: 'Contador',
}

/**
 * Admin › Soporte a clientes. Desde aquí el equipo de GLL entra a la cuenta de
 * un cliente con su propio usuario. Si el cliente apagó el soporte no se puede
 * entrar; todo lo que se cambie dentro queda en el historial del cliente.
 */
export default function SoporteClientesPage() {
  const navigate = useNavigate()
  const [clientes, setClientes] = useState<ClienteSoporte[]>([])
  const [cargando, setCargando] = useState(false)
  const [error, setError]       = useState<string | null>(null)
  const [buscar, setBuscar]     = useState('')
  const [entrando, setEntrando] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setClientes(await soporteGllApi.clientes())
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'No se pudo cargar la lista de clientes')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const visibles = useMemo(() => {
    const q = buscar.trim().toLowerCase()
    return q ? clientes.filter(c => c.name.toLowerCase().includes(q)) : clientes
  }, [clientes, buscar])

  const entrar = async (c: ClienteSoporte) => {
    setEntrando(c.id)
    try {
      guardarSesionSoporte(await soporteGllApi.entrar(c.id), '/admin/soporte')
      navigate('/dashboard')
    } catch (e: any) {
      message.error(e?.response?.data?.message ?? 'No se pudo entrar al cliente')
      void cargar()
    } finally {
      setEntrando(null)
    }
  }

  const columnas: ColumnsType<ClienteSoporte> = [
    { title: 'Cliente', dataIndex: 'name', key: 'name', render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span> },
    { title: 'Plan', dataIndex: 'plan', key: 'plan', width: 120, render: (p: string) => PLAN_LABEL[p] ?? p },
    {
      title: 'Soporte', key: 'permitido', width: 140,
      render: (_, c) => c.permitido
        ? <Tag color="green">Permitido</Tag>
        : <Tag color="default">Apagado por el cliente</Tag>,
    },
    {
      title: '', key: 'entrar', width: 120,
      render: (_, c) => (
        <Button
          size="small"
          type="primary"
          icon={<LoginOutlined />}
          disabled={!c.permitido}
          loading={entrando === c.id}
          onClick={() => void entrar(c)}
          data-testid={`entrar-${c.id}`}
        >
          Entrar
        </Button>
      ),
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <CustomerServiceOutlined style={{ fontSize: 22, color: '#1B3A6B' }} />
        <div>
          <Title level={4} style={{ margin: 0 }}>Soporte a clientes</Title>
          <Text type="secondary">Entras con tu propio usuario y cada cambio queda en el historial del cliente.</Text>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Buscar cliente"
          value={buscar}
          onChange={e => setBuscar(e.target.value)}
          style={{ width: 280 }}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
      </div>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <Table<ClienteSoporte>
        rowKey="id"
        size="small"
        loading={cargando}
        dataSource={visibles}
        columns={columnas}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 560 }}
      />
    </div>
  )
}
