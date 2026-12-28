import { Button, Tooltip } from 'antd'
import { SafetyCertificateOutlined } from '@ant-design/icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { esRutaAdmin, nivelAdmin } from '../auth/accesoAdmin'
import { colors } from '../styles/theme'

/**
 * Botón de arriba a la derecha que lleva al área Admin interna de GLL.
 * Solo lo ven el Super Admin y el staff de GLL; un usuario de cliente, su
 * administrador incluido, no lo ve (ver accesoAdmin.ts).
 */
export default function BotonAdmin({ compacto = false }: { compacto?: boolean }) {
  const user = useAuthStore(s => s.user)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  if (!nivelAdmin(user)) return null
  const activo = esRutaAdmin(pathname)

  return (
    <Tooltip title="Área Admin de GLL">
      <Button
        type="text"
        data-testid="boton-admin"
        icon={<SafetyCertificateOutlined style={{ fontSize: 16, color: activo ? colors.actionText : colors.muted }} />}
        onClick={() => navigate('/admin')}
        style={{
          borderRadius: 10,
          fontWeight: 600,
          color: colors.ink,
          background: activo ? 'rgba(31,174,194,0.1)' : undefined,
        }}
      >
        {!compacto && 'Admin'}
      </Button>
    </Tooltip>
  )
}
