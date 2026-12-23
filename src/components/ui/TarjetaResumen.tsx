import type { ReactNode } from 'react'
import { Card } from 'antd'
import { colors, colorDeTono, type Tono } from '../../styles/theme'

interface TarjetaResumenProps {
  titulo: ReactNode
  valor: ReactNode
  /** Texto chico bajo la cifra (por ejemplo «3 vencidas»). */
  detalle?: ReactNode
  /** Punto de color junto al título, solo si la cifra pide atención. */
  tono?: Tono
  onClick?: () => void
}

/** Cifra de resumen: etiqueta gris arriba, número negro abajo. */
export function TarjetaResumen({ titulo, valor, detalle, tono, onClick }: TarjetaResumenProps) {
  return (
    <Card
      size="small"
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default', height: '100%' }}
      styles={{ body: { padding: 16 } }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: colors.muted }}>
        {tono && <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: colorDeTono[tono], flexShrink: 0 }} />}
        {titulo}
      </div>
      <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, color: colors.ink, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
        {valor}
      </div>
      {detalle && <div style={{ marginTop: 2, fontSize: 12, color: colors.muted }}>{detalle}</div>}
    </Card>
  )
}

/** Fila de tarjetas de resumen que se acomoda al ancho. */
export function FilaResumen({ children, min = 200 }: { children: ReactNode; min?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 16, marginBottom: 16 }}>
      {children}
    </div>
  )
}
