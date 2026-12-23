import { useCallback, useEffect, useState } from 'react'
import { Button, Input, Checkbox, Space, Typography, Popconfirm, message, Alert } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ReloadOutlined, UserAddOutlined } from '@ant-design/icons'
import { staffGllApi, type MiembroStaff } from '../../api/staffGll'
import { CAP_LABEL, type CapAdmin } from '../../auth/accesoAdmin'
import { EtiquetaNeutra, TablaDatos } from '../../components/ui'

const { Text } = Typography

/** Lo que se marca por persona; 'admin.acceso' va implícito al ser staff. */
export const CAPS_EDITABLES: CapAdmin[] = ['admin.operaciones', 'admin.soporte']

/**
 * Equipo interno de GLL: Super Admins y staff. Solo lo ve el Super Admin.
 * Aquí se marca a alguien como staff (por correo) y se elige qué partes de
 * Admin puede abrir. Los Super Admin se siguen administrando como siempre.
 */
export default function EquipoGllPanel() {
  const [equipo, setEquipo]   = useState<MiembroStaff[]>([])
  const [cargando, setCargando] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [email, setEmail]     = useState('')
  const [conOps, setConOps]   = useState(false)
  const [conSoporte, setConSoporte] = useState(false)
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setEquipo(await staffGllApi.listar())
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'No se pudo cargar el equipo')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const guardar = async (correo: string, esStaff: boolean, caps: CapAdmin[]) => {
    setGuardando(true)
    try {
      await staffGllApi.guardar({ email: correo, esStaff, capsAdmin: caps })
      message.success(esStaff ? `${correo} quedó como staff de GLL` : `${correo} ya no es staff`)
      await cargar()
      return true
    } catch (e: any) {
      message.error(e?.response?.data?.message ?? 'No se pudo guardar')
      return false
    } finally {
      setGuardando(false)
    }
  }

  const agregar = async () => {
    const correo = email.trim().toLowerCase()
    if (!correo) return
    const caps: CapAdmin[] = ['admin.acceso']
    if (conOps) caps.push('admin.operaciones')
    if (conSoporte) caps.push('admin.soporte')
    const ok = await guardar(correo, true, caps)
    if (ok) { setEmail(''); setConOps(false); setConSoporte(false) }
  }

  const columnas: ColumnsType<MiembroStaff> = [
    {
      title: 'Persona',
      key: 'persona',
      render: (_, m) => (
        <div>
          <div style={{ fontWeight: 600 }}>{`${m.firstName ?? ''} ${m.lastName ?? ''}`.trim() || m.email}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>{m.email}</Text>
        </div>
      ),
    },
    {
      title: 'Nivel',
      key: 'nivel',
      width: 140,
      render: (_, m) => m.isSuperAdmin
        ? <EtiquetaNeutra>Super Admin</EtiquetaNeutra>
        : <EtiquetaNeutra>Staff</EtiquetaNeutra>,
    },
    {
      title: 'Puede abrir',
      key: 'caps',
      render: (_, m) => m.isSuperAdmin
        ? <Text type="secondary">Todo Admin</Text>
        : (
          <Space direction="vertical" size={2}>
            {CAPS_EDITABLES.map(cap => (
              <Checkbox
                key={cap}
                checked={m.capsAdmin.includes(cap)}
                disabled={guardando}
                onChange={e => {
                  const caps = e.target.checked
                    ? [...new Set([...m.capsAdmin, cap])]
                    : m.capsAdmin.filter(c => c !== cap)
                  void guardar(m.email, true, caps)
                }}
              >
                {CAP_LABEL[cap]}
              </Checkbox>
            ))}
          </Space>
        ),
    },
    {
      title: '',
      key: 'acciones',
      width: 120,
      render: (_, m) => m.isSuperAdmin ? null : (
        <Popconfirm
          title={`¿Quitar a ${m.email} del staff?`}
          description="Deja de ver el botón Admin y pierde sus accesos."
          okText="Quitar"
          cancelText="Cancelar"
          onConfirm={() => guardar(m.email, false, [])}
        >
          <Button size="small" danger disabled={guardando}>Quitar</Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Alert
        type="info"
        showIcon
        message="El staff entra al área Admin desde el botón de arriba a la derecha, pero no a este panel de plataforma."
      />

      <Space wrap>
        <Input
          placeholder="Correo del usuario en Lucía"
          value={email}
          onChange={e => setEmail(e.target.value)}
          onPressEnter={agregar}
          style={{ width: 280 }}
        />
        <Checkbox checked={conOps} onChange={e => setConOps(e.target.checked)}>{CAP_LABEL['admin.operaciones']}</Checkbox>
        <Checkbox checked={conSoporte} onChange={e => setConSoporte(e.target.checked)}>{CAP_LABEL['admin.soporte']}</Checkbox>
        <Button type="primary" icon={<UserAddOutlined />} loading={guardando} onClick={agregar} disabled={!email.trim()}>
          Agregar al staff
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
      </Space>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaDatos<MiembroStaff>
        vacio={{ titulo: 'Todavía no hay nadie en el staff' }}
        rowKey="id"
        loading={cargando}
        dataSource={equipo}
        columns={columnas}
        pagination={false}
      />
    </div>
  )
}
