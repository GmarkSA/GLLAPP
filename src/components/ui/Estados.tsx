import type { ReactNode } from 'react'
import { Button, Card, Empty, Skeleton } from 'antd'
import { ExclamationCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import { colors } from '../../styles/theme'

/** Nada que mostrar todavía: una frase y, si aplica, la acción para crear el primero. */
export function EstadoVacio({ titulo, descripcion, accion }: { titulo: ReactNode; descripcion?: ReactNode; accion?: ReactNode }) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      style={{ padding: '24px 0' }}
      description={
        <div>
          <div style={{ color: colors.ink, fontWeight: 500 }}>{titulo}</div>
          {descripcion && <div style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{descripcion}</div>}
        </div>
      }
    >
      {accion}
    </Empty>
  )
}

/** Cargando: esqueleto con la forma de lo que viene, no una rueda sola. */
export function EstadoCargando({ filas = 5, tarjeta = false }: { filas?: number; tarjeta?: boolean }) {
  const cuerpo = <Skeleton active title={false} paragraph={{ rows: filas }} />
  return tarjeta ? <Card>{cuerpo}</Card> : <div style={{ padding: '8px 0' }} role="status" aria-label="Cargando">{cuerpo}</div>
}

/** No se pudo cargar: el mensaje y un botón para intentar otra vez. */
export function EstadoError({ mensaje, onReintentar }: { mensaje: ReactNode; onReintentar?: () => void }) {
  return (
    <Card role="alert">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <ExclamationCircleOutlined style={{ fontSize: 20, color: colors.danger, marginTop: 2 }} aria-hidden="true" />
        <div style={{ flex: 1 }}>
          <div style={{ color: colors.ink, fontWeight: 500 }}>{mensaje}</div>
          {onReintentar && (
            <Button icon={<ReloadOutlined />} onClick={onReintentar} style={{ marginTop: 12 }}>
              Reintentar
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}
