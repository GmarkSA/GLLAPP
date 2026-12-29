import { useEffect, useState } from 'react'
import { Card, Switch, Typography, message } from 'antd'
import { CustomerServiceOutlined } from '@ant-design/icons'
import { soporteGllApi, enSesionDeSoporte, type EstadoSoporte } from '../../../api/soporteGll'
import { colors } from '../../../styles/theme'
import { mensajeDeError } from '../../../components/ui'

const { Text } = Typography

/**
 * «Permitir soporte de GLL», en la cuenta del cliente.
 *
 * Encendido, el equipo de GLL puede entrar a la cuenta para revisar, configurar
 * o hacer pruebas, y cada cambio queda en el historial. Solo el plan Pro y el
 * plan máximo pueden apagarlo; en los demás planes se ve encendido y fijo.
 * GLL, dentro de la cuenta, lo ve pero no puede cambiarlo.
 */
export default function SoporteGllCard() {
  const [estado, setEstado]     = useState<EstadoSoporte | null>(null)
  const [guardando, setGuardando] = useState(false)
  const deGll = enSesionDeSoporte()

  useEffect(() => {
    let vivo = true
    soporteGllApi.estado().then(e => { if (vivo) setEstado(e) }).catch(() => { /* sin tarjeta si no responde */ })
    return () => { vivo = false }
  }, [])

  if (!estado) return null

  const cambiar = async (permitir: boolean) => {
    setGuardando(true)
    try {
      setEstado(await soporteGllApi.cambiar(permitir))
      message.success(permitir ? 'El soporte de GLL quedó encendido' : 'El soporte de GLL quedó apagado')
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo cambiar el soporte de GLL'))
    } finally {
      setGuardando(false)
    }
  }

  const nota = deGll
    ? 'Solo un administrador de la empresa puede cambiarlo.'
    : estado.puedeControlar
      ? 'Puedes apagarlo cuando quieras; mientras esté apagado, nadie de GLL entra a tu cuenta.'
      : 'Siempre está encendido en tu plan. Puedes apagarlo en el plan Pro o en el plan máximo.'

  return (
    <Card size="small" style={{ marginBottom: 16 }} data-testid="soporte-gll">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <CustomerServiceOutlined style={{ fontSize: 20, color: colors.ink, marginTop: 2 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>Permitir soporte de GLL</div>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Con esto encendido, el equipo de GLL puede entrar a tu cuenta para ayudarte, revisar o hacer pruebas. Cada cambio queda en el historial. {nota}
          </Text>
        </div>
        <Switch
          checked={estado.permitido}
          loading={guardando}
          disabled={deGll || !estado.puedeControlar}
          onChange={v => void cambiar(v)}
          aria-label="Permitir soporte de GLL"
        />
      </div>
    </Card>
  )
}
