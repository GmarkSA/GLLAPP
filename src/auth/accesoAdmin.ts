/**
 * Acceso al área Admin interna de GLL — una sola regla para la ruta, el botón
 * de arriba a la derecha, el menú y las páginas de Admin.
 *
 * Es la misma del backend (src/common/auth/acceso-admin.ts):
 *   · 'full'   → Super Admin de plataforma (isSuperAdmin): todo Admin.
 *   · 'acceso' → staff de GLL (esStaff) con la cap 'admin.acceso': solo lo que
 *                sus caps abren; el panel de plataforma sigue siendo del Super Admin.
 *   · null     → cualquier usuario de un cliente, su administrador incluido.
 *
 * Los roles del cliente no cuentan nunca, ni el que se llama «superadmin». El
 * backend responde 403 de todos modos; esto decide qué se muestra, y tiene que
 * coincidir con él.
 */
export const CAPS_ADMIN = ['admin.acceso', 'admin.operaciones', 'admin.soporte'] as const
export type CapAdmin = typeof CAPS_ADMIN[number]
export type NivelAdmin = 'full' | 'acceso' | null

export interface IdentidadAdmin {
  isSuperAdmin?: boolean | null
  esStaff?: boolean | null
  capsAdmin?: unknown
}

export const CAP_LABEL: Record<CapAdmin, string> = {
  'admin.acceso':      'Entrar al área Admin',
  'admin.operaciones': 'Ops System (EOS)',
  'admin.soporte':     'Soporte a clientes',
}

const esCap = (v: unknown): v is CapAdmin =>
  typeof v === 'string' && (CAPS_ADMIN as readonly string[]).includes(v)

export function capsDe(u: IdentidadAdmin | null | undefined): CapAdmin[] {
  const crudas = Array.isArray(u?.capsAdmin) ? (u?.capsAdmin as unknown[]) : []
  return [...new Set(crudas.filter(esCap))]
}

export function nivelAdmin(u: IdentidadAdmin | null | undefined): NivelAdmin {
  if (!u) return null
  if (u.isSuperAdmin === true) return 'full'
  if (u.esStaff === true && capsDe(u).includes('admin.acceso')) return 'acceso'
  return null
}

export function tieneCapAdmin(u: IdentidadAdmin | null | undefined, cap: CapAdmin): boolean {
  const nivel = nivelAdmin(u)
  if (nivel === 'full') return true
  if (nivel !== 'acceso') return false
  return capsDe(u).includes(cap)
}

/** Rutas de Admin que abre cualquiera con nivel. */
const RUTAS_SIEMPRE = ['/admin', '/admin/inicio']
/** Rutas que abre el staff con esa cap. Lo que no está aquí es solo del Super Admin. */
const RUTAS_POR_CAP: Array<[prefijo: string, cap: CapAdmin]> = [
  ['/admin/ops', 'admin.operaciones'],
  ['/admin/soporte', 'admin.soporte'],
]

const limpia = (path: string) => (path.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/'

export function esRutaAdmin(path: string): boolean {
  const p = limpia(path)
  return p === '/admin' || p.startsWith('/admin/')
}

const bajo = (p: string, prefijo: string) => p === prefijo || p.startsWith(`${prefijo}/`)

export function puedeAbrirRutaAdmin(u: IdentidadAdmin | null | undefined, path: string): boolean {
  const nivel = nivelAdmin(u)
  if (nivel === 'full') return true
  if (nivel !== 'acceso') return false
  const p = limpia(path)
  if (RUTAS_SIEMPRE.includes(p)) return true
  return RUTAS_POR_CAP.some(([prefijo, cap]) => bajo(p, prefijo) && capsDe(u).includes(cap))
}

/**
 * A dónde lleva el botón Admin. El Ops System (EOS) va primero para quien puede
 * usarlo (el Super Admin siempre); el staff sin esa cap llega al inicio de Admin.
 */
export function inicioAdmin(u: IdentidadAdmin | null | undefined): string | null {
  const nivel = nivelAdmin(u)
  if (!nivel) return null
  if (tieneCapAdmin(u, 'admin.operaciones')) return '/admin/ops'
  return '/admin/inicio'
}

/**
 * Secciones del Ops System (EOS), en el orden del menú de Admin. Las que
 * todavía no están construidas (`listo: false`) no salen en el menú, para no
 * llevar a una página vacía; su ruta sigue abriendo la portada «Próximamente».
 */
export const SECCIONES_EOS: Array<{ clave: string; titulo: string; grupo: 'semana' | 'planeacion'; listo: boolean }> = [
  { clave: 'resumen',      titulo: 'Resumen',      grupo: 'semana',     listo: true },
  { clave: 'scorecard',    titulo: 'Scorecard',    grupo: 'semana',     listo: true },
  { clave: 'rocks',        titulo: 'Rocks',        grupo: 'semana',     listo: true },
  { clave: 'todos',        titulo: 'To-Dos',       grupo: 'semana',     listo: true },
  { clave: 'issues',       titulo: 'Issues',       grupo: 'semana',     listo: true },
  { clave: 'calendario',   titulo: 'Calendario',   grupo: 'semana',     listo: true },
  { clave: 'reuniones',    titulo: 'Reunión semanal', grupo: 'semana',   listo: true },
  { clave: 'tendencias',   titulo: 'Tendencias',   grupo: 'semana',     listo: true },
  { clave: 'headlines',    titulo: 'Headlines',    grupo: 'semana',     listo: false },
  { clave: 'vision',       titulo: 'Visión (V/TO)', grupo: 'planeacion', listo: true },
  { clave: 'organigrama',  titulo: 'Organigrama',  grupo: 'planeacion', listo: true },
]
