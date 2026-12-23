import type { ReactNode } from 'react'
import { Button, Card } from 'antd'
import { colors } from '../../styles/theme'

/** Una sección de formulario: tarjeta con título y los campos en grilla. */
export function SeccionFormulario({ titulo, descripcion, columnas = 2, children }: {
  titulo?: ReactNode
  descripcion?: ReactNode
  /** Columnas de la grilla en escritorio (en pantallas chicas baja sola a una). */
  columnas?: 1 | 2 | 3
  children: ReactNode
}) {
  const min = columnas === 3 ? 200 : columnas === 2 ? 260 : 9999
  return (
    <Card
      size="small"
      style={{ marginBottom: 16 }}
      title={titulo ? <span style={{ fontSize: 16, fontWeight: 600, color: colors.ink }}>{titulo}</span> : undefined}
      styles={{ body: { padding: 20 } }}
    >
      {descripcion && <div style={{ color: colors.muted, fontSize: 13, marginTop: -4, marginBottom: 12 }}>{descripcion}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: columnas === 1 ? '1fr' : `repeat(auto-fit, minmax(${min}px, 1fr))`, columnGap: 16 }}>
        {children}
      </div>
    </Card>
  )
}

/** El pie de todo formulario: Cancelar y Guardar a la derecha; fijo abajo si el formulario es largo. */
export function PieFormulario({ onCancelar, guardando, textoGuardar = 'Guardar', fijo = false, extra, deshabilitado }: {
  onCancelar?: () => void
  guardando?: boolean
  textoGuardar?: ReactNode
  fijo?: boolean
  /** Algo a la izquierda (por ejemplo «Guardar como borrador»). */
  extra?: ReactNode
  deshabilitado?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        ...(fijo
          ? { position: 'sticky', bottom: 0, zIndex: 5, background: colors.surface, borderTop: `1px solid ${colors.border}`, padding: '12px 0', marginTop: 8 }
          : { marginTop: 8 }),
      }}
    >
      <div>{extra}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        {onCancelar && <Button onClick={onCancelar} disabled={guardando}>Cancelar</Button>}
        <Button type="primary" htmlType="submit" loading={guardando} disabled={deshabilitado}>{textoGuardar}</Button>
      </div>
    </div>
  )
}
