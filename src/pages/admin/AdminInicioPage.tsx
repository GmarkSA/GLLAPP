import { Card, Typography, Tag, Space } from 'antd'
import { useNavigate } from 'react-router-dom'
import { ControlOutlined, RocketOutlined } from '@ant-design/icons'
import { useAuthStore } from '../../store/authStore'
import { nivelAdmin, tieneCapAdmin } from '../../auth/accesoAdmin'

const { Title, Text, Paragraph } = Typography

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
      <Space align="center" style={{ marginBottom: 4 }}>
        <Title level={3} style={{ margin: 0 }}>Admin GLL</Title>
        <Tag color={nivel === 'full' ? 'gold' : 'cyan'}>{nivel === 'full' ? 'Super Admin' : 'Staff'}</Tag>
      </Space>
      <Paragraph type="secondary">Hola {nombre}. Esta área es solo para el equipo interno de GLL.</Paragraph>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {nivel === 'full' && (
          <Card hoverable onClick={() => navigate('/admin/platform')}>
            <Space direction="vertical" size={4}>
              <ControlOutlined style={{ fontSize: 22, color: '#1B3A6B' }} />
              <Text strong>Panel de plataforma</Text>
              <Text type="secondary" style={{ fontSize: 13 }}>Clientes, planes, facturación, soporte y equipo GLL.</Text>
            </Space>
          </Card>
        )}
        <Card>
          <Space direction="vertical" size={4}>
            <RocketOutlined style={{ fontSize: 22, color: '#1faec2' }} />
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
