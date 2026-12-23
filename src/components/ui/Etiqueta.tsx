import type { CSSProperties, MouseEventHandler, ReactNode } from 'react'
import { colors, type Tono } from '../../styles/theme'
import { EstadoPunto, EtiquetaNeutra } from './EstadoPunto'

/**
 * Puente para migrar los <Tag color=…> de Ant Design al estilo «neutra» sin
 * reescribir cada mapa de estados: decide por el color que ya tenía la etiqueta.
 *
 *   verde (success, green)                  → punto verde, texto negro
 *   naranja (warning, orange, gold, …)      → punto naranja
 *   rojo (error, red, volcano, magenta)     → punto rojo
 *   cualquier otro (azul, cian, gris, …)    → etiqueta gris sin color
 *
 * En código nuevo es mejor usar <EstadoPunto tono=…> o <EtiquetaNeutra>.
 */
const TONO_DE_COLOR: Record<string, Tono> = {
  success: 'bien', green: 'bien', lime: 'bien', [colors.success]: 'bien',
  warning: 'atencion', orange: 'atencion', gold: 'atencion', yellow: 'atencion', processing: 'atencion', [colors.accent]: 'atencion',
  error: 'alerta', red: 'alerta', volcano: 'alerta', magenta: 'alerta', [colors.danger]: 'alerta',
}

export function tonoDeColor(color?: string): Tono | null {
  if (!color) return null
  return TONO_DE_COLOR[color] ?? TONO_DE_COLOR[color.toLowerCase()] ?? null
}

export function Etiqueta({ color, icon, onClick, style, children }: {
  color?: string
  icon?: ReactNode
  onClick?: MouseEventHandler<HTMLSpanElement>
  /** Solo se respetan el cursor y los márgenes; el color lo pone el estándar. */
  style?: CSSProperties
  children?: ReactNode
}) {
  const tono = tonoDeColor(color)
  const conservar: CSSProperties = {
    cursor: style?.cursor ?? (onClick ? 'pointer' : undefined),
    marginLeft: style?.marginLeft, marginRight: style?.marginRight, marginInlineEnd: style?.marginInlineEnd,
    maxWidth: style?.maxWidth, verticalAlign: style?.verticalAlign,
  }
  // El ícono (por ejemplo el <Spin /> de «Procesando») se conserva en gris en los dos casos.
  const icono = icon ? <span aria-hidden="true" style={{ color: colors.muted, display: 'inline-flex' }}>{icon}</span> : null
  if (tono) {
    return (
      <span onClick={onClick} style={{ display: 'inline-flex', ...conservar }}>
        <EstadoPunto tono={tono}>{icono}{children}</EstadoPunto>
      </span>
    )
  }
  return (
    <span onClick={onClick} style={{ display: 'inline-flex', ...conservar }}>
      <EtiquetaNeutra>
        {icono}
        {children}
      </EtiquetaNeutra>
    </span>
  )
}
