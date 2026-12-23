import { Card, Typography, Space } from 'antd'
import { useNavigate } from 'react-router-dom'
import { ControlOutlined, RocketOutlined } from '@ant-design/icons'
import { useAuthStore } from '../../store/authStore'
import { nivelAdmin, tieneCapAdmin } from '../../auth/accesoAdmin'
import { PageHeader, EtiquetaNeutra } from '../../components/ui'
import { colors } from '../../styles/theme'

const { Text } = Typography

/**
 * Inicio del área Admin interna para el staff de GLL. Aquí llega el botón Admin
 * de arriba a la derecha cuando quien entra no es Super Admin. Por ahora reúne
 * las partes de Admin que su acceso abre; el Ops System (EOS) llega después.
 */
export default function AdminInicioPage() {
  const user = useAuthStore(s => s.user)
  const navigate = useNavigate()
  const nivel = nivelAdmin(user)
  const nombre = user?.firstName || user?.email || ''

  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '8px 0 32px' }}>
      <PageHeader
        title="Admin GLL"
        extra={<EtiquetaNeutra>{nivel === 'full' ? 'Super Admin' : 'Staff'}</EtiquetaNeutra>}
        subtitle={`Hola ${nombre}. Esta área es solo para el equipo interno de GLL.`}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {nivel === 'full' && (
          <Card hoverable onClick={() => navigate('/admin/platform')}>
            <Space direction="vertical" size={4}>
              <ControlOutlined style={{ fontSize: 20, color: colors.muted }} aria-hidden="true" />
              <Text strong>Panel de plataforma</Text>
              <Text type="secondary" style={{ fontSize: 13 }}>Clientes, planes, facturación, soporte y equipo GLL.</Text>
            </Space>
          </Card>
        )}
        <Card>
          <Space direction="vertical" size={4}>
            <RocketOutlined style={{ fontSize: 20, color: colors.muted }} aria-hidden="true" />
            <Text strong>Ops System (EOS)</Text>
            <Text type="secondary" style={{ fontSize: 13 }}>
              {tieneCapAdmin(user, 'admin.operaciones')
                ? 'Próximamente: Rocks, Issues, Scorecard y la reunión semanal del equipo.'
                : 'Próximamente. Pide a un Super Admin que te dé acceso cuando esté listo.'}
            </Text>
          </Space>
        </Card>
      </div>
    </div>
  )
}
