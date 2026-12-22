import { create } from 'zustand'
import api from '../api/axios'
import { identificarUsuario, olvidarUsuario } from '../observabilidad/sentry'
import { tenantsApi } from '../api/tenants'

/** Los roles llegan como string[] (login/JWT) o como objetos {name, permissions} (/auth/me) */
export type UserRole = string | { id?: string; name: string; permissions?: Array<{ slug: string }> }

interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  fullName?: string
  roles?: UserRole[]
  tenantIds: string[]
  isSuperAdmin?: boolean
  /** Staff interno de GLL y sus caps del área Admin (ver src/auth/accesoAdmin.ts) */
  esStaff?: boolean
  capsAdmin?: string[]
  nivelAdmin?: 'full' | 'acceso' | null
  /** Clave inicial asignada por el admin: debe cambiarla antes de operar (estilo SAP) */
  mustChangePassword?: boolean
  /** /auth/me con X-Company-ID: la asignación a la empresa activa acota el perfil (rol por
   *  empresa y/o acceso por módulo). Presente aunque el rol global sea admin. */
  accesoEmpresa?: { companyId: string; rolPorEmpresa: boolean; moduleOverrides: Record<string, 'full' | 'read' | 'none' | undefined> }
}

/**
 * Organización (cliente) con la que arranca la sesión.
 *
 * Un mismo correo puede tener acceso a varias. Antes se tomaba siempre la primera
 * de la lista, también al recargar la página, así que cambiar de cliente no
 * duraba nada. Ahora manda, en este orden: la de esta pestaña, la última que usó
 * ese usuario y, si ninguna sirve, la primera.
 */
const CLAVE_ULTIMA_ORG = 'ultimaOrganizacion'

export const recordarOrganizacion = (userId: string | undefined, tenantId: string) => {
  if (userId) localStorage.setItem(`${CLAVE_ULTIMA_ORG}:${userId}`, tenantId)
}

export const organizacionDeEntrada = (user: any): string | undefined => {
  const permitidas: string[] = user?.tenantIds ?? []
  const sirve = (id?: string | null) => !!id && (permitidas.includes(id) || !!user?.isSuperAdmin)

  const deLaPestana = sessionStorage.getItem('tenantId')
  if (sirve(deLaPestana)) return deLaPestana!

  const ultima = user?.id ? localStorage.getItem(`${CLAVE_ULTIMA_ORG}:${user.id}`) : null
  if (sirve(ultima)) return ultima!

  return permitidas[0]
}

const ROLES_ACCESO_TOTAL = new Set(['superadmin', 'admin'])
const nombreRol = (r: UserRole): string => (typeof r === 'string' ? r : (r?.name ?? '')).toLowerCase()

/** Slugs de permiso (modulo:submodulo:accion) del usuario — solo /auth/me los trae anidados en roles */
const extraerPermisos = (user: User | null | undefined): Set<string> => {
  const slugs = new Set<string>()
  for (const r of user?.roles ?? []) {
    if (typeof r === 'string') continue
    for (const p of r?.permissions ?? []) if (p?.slug) slugs.add(p.slug)
  }
  return slugs
}
/** Administrador (rol admin/superadmin del tenant o Super Admin de plataforma) → todo permitido.
 *  Excepción: si la asignación a la empresa activa acota el perfil (accesoEmpresa), rigen los
 *  permisos que devolvió /auth/me — igual que el backend (PermissionsGuard). */
const esAdminTotal = (user: User | null | undefined): boolean =>
  !!user?.isSuperAdmin || (!user?.accesoEmpresa && (user?.roles ?? []).some(r => ROLES_ACCESO_TOTAL.has(nombreRol(r))))

export interface Company {
  id: string
  companyNumber: string
  legalName: string
  tradeName?: string
  taxId?: string
  taxIdLabel?: string
  countryCode: string
  currencyCode: string
  timezone: string
  isDefault: boolean
  status: string
  createdAt?: string
  isTemplate?: boolean
  templateDisplayName?: string
  templateDescription?: string
  templateIcon?: string
}

interface AuthState {
  user: User | null
  tenantId: string | null
  tenantGroupName: string | null
  isAuthenticated: boolean
  isLoading: boolean
  /** Permisos efectivos (slugs modulo:submodulo:accion) — vacío hasta que /auth/me los cargue */
  permissions: Set<string>
  /** ¿Tiene el permiso exacto? Admin/superadmin → siempre true */
  can: (slug: string) => boolean
  /** ¿Tiene algún permiso que empiece por el prefijo? (p. ej. 'inventario:' o 'reportes:balanza:') */
  canAny: (prefix: string) => boolean
  login: (email: string, password: string) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout: () => void
  setTenant: (tenantId: string) => void
  setTenantGroupName: (name: string | null) => void
  bootstrapAuth: () => Promise<void>
  /** Recarga usuario + permisos desde /auth/me (tras login el JWT solo trae nombres de rol) */
  loadPermissions: () => Promise<void>
}

interface RegisterData {
  email: string
  password: string
  firstName: string
  lastName: string
  companyName: string
}

/**
 * Leer la sesión guardada sin dar por hecho que sessionStorage esté ahí.
 *
 * Estas tres lecturas corren al CARGARSE el módulo, no dentro de una función:
 * una excepción aquí no se puede atrapar más arriba y deja la aplicación en
 * blanco antes de pintar nada. Y el acceso sí tira excepción cuando el
 * navegador bloquea el almacenamiento —modo privado de Safari, un iframe en
 * sandbox—. También pasaba en las pruebas, cuando el módulo se evaluaba
 * después de que vitest desmontó el entorno del navegador.
 */
const deLaSesion = (clave: string): string | null => {
  try { return sessionStorage.getItem(clave) } catch { return null }
}

// sessionStorage → aislado por pestaña
// Cada pestaña mantiene su propia sesión (usuario + empresa + tokens)
export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  tenantId: deLaSesion('tenantId'),
  tenantGroupName: deLaSesion('tenantGroupName'),
  isAuthenticated: !!deLaSesion('accessToken'),
  isLoading: false,
  permissions: new Set<string>(),

  can: (slug) => esAdminTotal(get().user) || get().permissions.has(slug),
  canAny: (prefix) => {
    if (esAdminTotal(get().user)) return true
    for (const s of get().permissions) if (s.startsWith(prefix)) return true
    return false
  },

  loadPermissions: async () => {
    const { data: raw } = await api.get('/auth/me')
    const user = raw?.data ?? raw
    if (user) {
      set({ user, permissions: extraerPermisos(user) })
      identificarUsuario({ id: user.id, email: user.email, tenantId: get().tenantId, empresaId: sessionStorage.getItem('activeCompanyId') })
    }
  },

  login: async (email, password) => {
    set({ isLoading: true })
    try {
      const { data: raw } = await api.post('/auth/login', { email, password })
      const payload = raw?.data ?? raw
      const accessToken  = payload?.accessToken
      const refreshToken = payload?.refreshToken
      const user         = payload?.user

      if (!accessToken) throw new Error('Token no recibido')

      sessionStorage.setItem('accessToken', accessToken)
      sessionStorage.setItem('refreshToken', refreshToken)
      const tenantId = organizacionDeEntrada(user)
      if (tenantId) {
        sessionStorage.setItem('tenantId', tenantId)
        set({ tenantId })
      }
      set({ user, permissions: extraerPermisos(user), isAuthenticated: true })
      // El JWT solo trae nombres de rol: cargar los permisos reales sin bloquear el login
      get().loadPermissions().catch(() => {})
    } finally {
      set({ isLoading: false })
    }
  },

  register: async (data) => {
    set({ isLoading: true })
    try {
      const { data: raw } = await api.post('/auth/register', data)
      const payload = raw?.data ?? raw
      const accessToken  = payload?.accessToken
      const refreshToken = payload?.refreshToken
      const user         = payload?.user

      if (!accessToken) throw new Error('Token no recibido')

      sessionStorage.setItem('accessToken', accessToken)
      sessionStorage.setItem('refreshToken', refreshToken)
      const tenantId = organizacionDeEntrada(user)
      if (tenantId) {
        sessionStorage.setItem('tenantId', tenantId)
        set({ tenantId })
      }
      set({ user, permissions: extraerPermisos(user), isAuthenticated: true })
      // El JWT solo trae nombres de rol: cargar los permisos reales sin bloquear el login
      get().loadPermissions().catch(() => {})
    } finally {
      set({ isLoading: false })
    }
  },

  logout: () => {
    olvidarUsuario()
    sessionStorage.clear()
    window.location.href = '/login'
  },

  setTenant: (tenantId) => {
    sessionStorage.setItem('tenantId', tenantId)
    recordarOrganizacion(get().user?.id, tenantId)
    set({ tenantId })
  },

  setTenantGroupName: (name) => {
    if (name) sessionStorage.setItem('tenantGroupName', name)
    else sessionStorage.removeItem('tenantGroupName')
    set({ tenantGroupName: name })
  },

  bootstrapAuth: async () => {
    if (!sessionStorage.getItem('accessToken')) return
    set({ isLoading: true })
    try {
      const { data: raw } = await api.get('/auth/me')
      const user = raw?.data ?? raw
      const tenantId = organizacionDeEntrada(user)
      if (tenantId) {
        sessionStorage.setItem('tenantId', tenantId)
        set({ tenantId })
      }
      set({ user, permissions: extraerPermisos(user) })

      const profile = await tenantsApi.getProfile().catch(() => null)
      const groupName = profile?.settings?.groupName ?? null
      if (groupName) sessionStorage.setItem('tenantGroupName', groupName)
      else sessionStorage.removeItem('tenantGroupName')
      set({ tenantGroupName: groupName })
    } catch {
      // Token inválido — el interceptor de 401 maneja el logout
    } finally {
      set({ isLoading: false })
    }
  },
}))
