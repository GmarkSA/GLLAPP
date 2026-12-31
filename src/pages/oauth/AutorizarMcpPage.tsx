import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Space, Typography } from 'antd'
import { ApiOutlined } from '@ant-design/icons'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { CLAVE_VOLVER_A, mcpOauthApi, pedidoDeLaDireccion } from '../../api/mcpOauth'
import { EstadoCargando, mensajeDeError } from '../../components/ui'
import { colors } from '../../styles/theme'

const { Title, Text, Paragraph } = Typography

/**
 * Pantalla donde una persona del equipo GLL le da acceso de solo lectura al MCP
 * de Lucía a una aplicación como Claude. Si no ha iniciado sesión, va al login
 * y vuelve aquí. La aplicación nunca ve la contraseña.
 */
export default function AutorizarMcpPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, isLoading, user } = useAuthStore()
  const pedido = useMemo(() => pedidoDeLaDireccion(location.search), [location.search])
  const [cliente, setCliente] = useState<{ nombre: string; destino: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (isLoading || isAuthenticated) return
    sessionStorage.setItem(CLAVE_VOLVER_A, `${location.pathname}${location.search}`)
    navigate('/login', { replace: true })
  }, [isLoading, isAuthenticated, location.pathname, location.search, navigate])

  useEffect(() => {
    if (!isAuthenticated || !pedido) return
    mcpOauthApi.cliente(pedido)
      .then(setCliente)
      .catch(e => setError(mensajeDeError(e, 'No se pudo verificar la aplicación que pide acceso')))
  }, [isAuthenticated, pedido])

  const responder = async (aprobado: boolean) => {
    if (!pedido) return
    setEnviando(true)
    try {
      const { redirect } = await mcpOauthApi.autorizar({ ...pedido, aprobado })
      window.location.assign(redirect)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo completar la autorización'))
      setEnviando(false)
    }
  }

  if (isLoading || !isAuthenticated) return <EstadoCargando tarjeta />

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: colors.bg, padding: 16 }}>
      <Card style={{ maxWidth: 480, width: '100%' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          <Space align="center">
            <ApiOutlined style={{ fontSize: 24, color: colors.action }} />
            <Title level={4} style={{ margin: 0 }}>Conectar con Lucía</Title>
          </Space>

          {!pedido && <Alert type="error" showIcon message="Falta información de la aplicación que pide acceso. Vuelve a intentarlo desde la aplicación." />}
          {error && <Alert type="error" showIcon message={error} />}

          {pedido && !error && !cliente && <EstadoCargando filas={3} />}

          {cliente && !error && (
            <>
              <Paragraph style={{ margin: 0 }}>
                <b>{cliente.nombre}</b> quiere leer datos de Lucía con tu usuario
                {user?.email ? <> (<Text code>{user.email}</Text>)</> : null}.
              </Paragraph>
              <div>
                <Text type="secondary">Podrá ver, sin cambiar nada:</Text>
                <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
                  <li>El tablero de clientes y lo que falta en cada empresa</li>
                  <li>Formularios SAT, vencimientos y cierres de mes</li>
                  <li>DTE de compra pendientes y las cuentas usadas por proveedor</li>
                </ul>
              </div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Después de autorizar, volverás a {cliente.destino}. Puedes quitar el acceso cuando quieras.
              </Text>
              <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
                <Button onClick={() => void responder(false)} disabled={enviando}>Cancelar</Button>
                <Button type="primary" onClick={() => void responder(true)} loading={enviando}>Permitir</Button>
              </Space>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}
