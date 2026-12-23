import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CustomerServiceOutlined, LoginOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { soporteGllApi, guardarSesionSoporte, type ClienteSoporte } from '../../api/soporteGll'
import { PageHeader, BarraFiltros, TablaDatos, EstadoPunto } from '../../components/ui'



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
        ? <EstadoPunto tono="bien">Permitido</EstadoPunto>
        : <EstadoPunto tono="neutro">Apagado por el cliente</EstadoPunto>,
    },
    {
      title: '', key: 'entrar', width: 120,
      render: (_, c) => (
        <Button
          size="small"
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
      <PageHeader
        icon={<CustomerServiceOutlined />}
        title="Soporte a clientes"
        subtitle="Entras con tu propio usuario y cada cambio queda en el historial del cliente."
        actions={<Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>}
      />

      <BarraFiltros busqueda={{ valor: buscar, onCambio: setBuscar, placeholder: 'Buscar cliente' }} />

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaDatos<ClienteSoporte>
        vacio={{ titulo: 'No hay clientes con esa búsqueda' }}
        rowKey="id"
        loading={cargando}
        dataSource={visibles}
        columns={columnas}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 560 }}
      />
    </div>
  )
}
