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
  // Mismos valores que actionText y neutralSoft del tema (PR de Cuentas bancarias):
  // cuando ese cambio llegue a master, conviene leerlos de `colors`.
  fuerte:  '#0b7f8e',
  panel:   '#f3f5f7',
  serie1:  '#0b7f8e',
  serie2:  colors.action,
  gris1:   '#b9c1c9',
  gris2:   '#9aa5b1',
  compara: '#9aa1ab',
  ok:      colors.success,
  aviso:   colors.accent,
  alerta:  colors.danger,
  /** Mapa de calor: seis tonos de gris a cian oscuro. */
  calor:   ['#f3f5f7', '#dde2e7', '#b9c1c9', '#8a96a3', colors.action, '#0b7f8e'],
} as const
