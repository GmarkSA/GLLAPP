/* GLL Design Tokens — fuente de verdad JS (espejo de los CSS custom props en index.css) */

export const colors = {
  /* Acción principal */
  action:       '#1faec2',
  actionHover:  '#1a97a8',
  actionSoft:   '#e6fafd',
  /* Cian para texto y enlaces sobre blanco: el cian de acción da 2.7:1, este 4.7:1 */
  actionText:   '#0b7f8e',
  actionTextHover: '#096b78',

  /* Acento — un CTA naranja por pantalla */
  accent:       '#ff7f00',
  accentHover:  '#e06f00',
  accentSoft:   '#fff2e5',

  /* Identidad / momentos de marca — solo loaders, spinners, barra de carga */
  brandVibe:    '#24cae2',

  /* Textos */
  ink:          '#0a0a0a',
  muted:        '#6b7280',
  muted2:       '#9aa1ab',

  /* Fondos */
  bg:           '#fbfcfe',
  surface:      '#ffffff',
  /* Fondo neutro para íconos y etiquetas (estilo «neutra») */
  neutralSoft:  '#f3f5f7',

  /* Bordes */
  border:       'rgba(10,10,10,0.08)',
  borderStrong: 'rgba(10,10,10,0.14)',

  /* Hover de fila — muy sutil */
  rowHover:     'rgba(31,174,194,0.055)',

  /* Semánticos financieros */
  success:      '#2ea172',
  successSoft:  '#e8f5ef',
  danger:       '#e5484d',
  dangerSoft:   '#fdecec',

  /* Texto de encabezado de tabla y etiquetas de campo, un paso más claro que ink */
  inkSoft:      '#374151',

  /* Solo Admin GLL: su color propio. Nunca en el espacio del cliente. */
  admin:        '#1b3a6b',
  adminSoft:    '#eef2f8',
  /* Ícono claro sobre el panel navy de Admin */
  adminAccent:  '#7dd3fc',
} as const

/**
 * Tonos de estado del estilo «neutra»: el texto va en negro y el color queda
 * solo en un punto. Cuatro tonos, los mismos en toda la app.
 *   bien      → pagado, activo, conciliado, emitido
 *   atencion  → pendiente, parcial, por vencer
 *   alerta    → vencido, anulado, rechazado, con error
 *   neutro    → borrador, inactivo
 */
export type Tono = 'bien' | 'atencion' | 'alerta' | 'neutro'

export const colorDeTono: Record<Tono, string> = {
  bien:     colors.success,
  atencion: colors.accent,
  alerta:   colors.danger,
  neutro:   colors.muted2,
}

/** Escala de espacios: todo margen y separación sale de aquí. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const

export const radius = {
  sm: 8,
  md: 10,
  lg: 12,
} as const

export const shadow = {
  rest:  '0 1px 2px rgba(10,10,10,0.04), 0 1px 3px rgba(10,10,10,0.03)',
  hover: '0 4px 12px rgba(10,10,10,0.08), 0 2px 4px rgba(10,10,10,0.04)',
} as const

export const transition = {
  ease: 'cubic-bezier(0.22,0.61,0.36,1)',
  dur:  '180ms',
} as const

export const fmt = (n: number) =>
  `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
