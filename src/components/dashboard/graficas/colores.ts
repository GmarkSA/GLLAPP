/**
 * Colores del dashboard de gráficas: los del tema de Lucía con el estilo «neutra»
 * (íconos grises, cian solo para lo que se toca y la serie principal, rojo solo
 * para lo que pide atención). Sin celestes pálidos ni lima.
 */
import { colors } from '../../../styles/theme'

export const C = {
  ink:     colors.ink,
  muted:   colors.muted,
  grid:    '#eceef0',
  line:    colors.border,
  fuerte:  colors.actionText,
  panel:   colors.neutralSoft,
  serie1:  colors.actionText,
  serie2:  colors.action,
  gris1:   '#b9c1c9',
  gris2:   '#9aa5b1',
  compara: colors.muted2,
  ok:      colors.success,
  aviso:   colors.accent,
  alerta:  colors.danger,
  /** Mapa de calor: seis tonos de gris a cian oscuro. */
  calor:   [colors.neutralSoft, '#dde2e7', '#b9c1c9', '#8a96a3', colors.action, colors.actionText],
} as const
