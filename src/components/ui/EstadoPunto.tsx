import type { ReactNode } from 'react'
import { colors, colorDeTono, type Tono } from '../../styles/theme'

/**
 * Un estado: texto negro con un punto de color al lado. El color nunca va solo,
 * así que la palabra siempre se lee (también con daltonismo o impreso).
 */
export function EstadoPunto({ tono, color, children }: {
  tono: Tono
  /** Solo para categorías que no son estados (por ejemplo los tipos del calendario). */
  color?: string
  children: ReactNode
}) {
  return (
    <span
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: colors.ink, whiteSpace: 'nowrap' }}
      data-tono={tono}
    >
      <span
        aria-hidden="true"
        style={{ width: 8, height: 8, borderRadius: '50%', background: color ?? colorDeTono[tono], flexShrink: 0 }}
      />
      {children}
    </span>
  )
}

/** Etiqueta de tipo o categoría: gris claro y texto negro, sin color propio. */
export function EtiquetaNeutra({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4,
        background: colors.neutralSoft, color: colors.ink,
        borderRadius: 20, padding: '1px 10px', fontSize: 12, fontWeight: 500,
        whiteSpace: 'nowrap', lineHeight: '20px',
      }}
    >
      {children}
    </span>
  )
}
