import axios from 'axios'
import { mensajeDeError } from '../components/ui/mensajeDeError'
import { anotarFalloDeServidor } from '../observabilidad/sentry'

const getAuthStore = () => import('../store/authStore').then(m => m.useAuthStore)

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

// Rutas que el servidor atiende sin sesión: aquí no se puede exigir cliente.
// Deben coincidir con las marcadas @Public() en el backend; faltaba /auth/plans,
// que es lo primero que pide la pantalla de registro, de modo que a un visitante
// sin sesión se le cerraba la sesión y se le mandaba a iniciar sesión.
const PUBLIC_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/public/',
  '/auth/plans', '/auth/accept-invitation', '/auth/forgot-password', '/auth/reset-password']

// sessionStorage → cada pestaña tiene sus propios tokens (usuario y empresa aislados por tab)
api.interceptors.request.use((config) => {
  // Si hay una sesión de impersonación activa, usamos su token y tenantId
  const impersonationToken    = sessionStorage.getItem('impersonationToken')
  const impersonationTenantId = sessionStorage.getItem('impersonationTenantId')

  const token           = impersonationToken    ?? sessionStorage.getItem('accessToken')
  const tenantId        = impersonationTenantId ?? sessionStorage.getItem('tenantId')
  const activeCompanyId = sessionStorage.getItem('activeCompanyId')

  if (token)           config.headers.Authorization   = `Bearer ${token}`
  if (activeCompanyId) config.headers['X-Company-ID'] = activeCompanyId

  const isPublicPath = PUBLIC_PATHS.some(p => config.url?.includes(p))
  if (!isPublicPath && !tenantId) {
    console.error('[Axios] Request bloqueado: X-Tenant-ID ausente —', config.url)
    getAuthStore().then(store => store.getState().logout())
    return Promise.reject(new axios.CanceledError('X-Tenant-ID ausente'))
  }

  if (tenantId) config.headers['X-Tenant-ID'] = tenantId
  return config
})

// Singleton refresh promise — evita que múltiples 401 simultáneos
// lancen varios refresh en paralelo, lo que rota el token y deja
// el segundo intento con un refresh token ya revocado → logout falso.
let refreshingPromise: Promise<string> | null = null

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    if (axios.isCancel(error)) return Promise.reject(error)

    // Un 5xx del servidor deja rastro con su identificador: con él se encuentra la
    // línea exacta en el registro del backend y en su panel de errores.
    if (error?.response?.status >= 500) {
      anotarFalloDeServidor({
        metodo:     error?.config?.method?.toUpperCase(),
        url:        error?.config?.url,
        estado:     error.response.status,
        peticionId: error?.response?.headers?.['x-request-id'],
      })
    }

    const original = error.config

    const isAuthEndpoint = original.url?.includes('/auth/login') || original.url?.includes('/auth/refresh')
    if (error.response?.status === 401 && !original._retry && !isAuthEndpoint) {
      original._retry = true

      try {
        if (!refreshingPromise) {
          const refreshToken = sessionStorage.getItem('refreshToken')
          // Con el refreshToken va la organización en la que está la sesión: sin
          // ella el backend devolvía al usuario a la primera de su lista.
          refreshingPromise = axios
            .post<any>(`${BASE_URL}/auth/refresh`, {
              refreshToken,
              tenantId: sessionStorage.getItem('tenantId') ?? undefined,
            })
            .then((r) => {
              const payload = r.data?.data ?? r.data
              sessionStorage.setItem('accessToken',  payload.accessToken)
              sessionStorage.setItem('refreshToken', payload.refreshToken)
              return payload.accessToken
            })
            .finally(() => { refreshingPromise = null })
        }

        const newToken = await refreshingPromise
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original)
      } catch {
        // Refresh falló → cerrar sesión de forma limpia
        refreshingPromise = null
        sessionStorage.clear()
        getAuthStore().then(store => store.getState().logout())
        return Promise.reject(error)
      }
    }

    // 403 (sin permiso por la matriz de roles): antes fallaba en silencio — tablas vacías o
    // botones que "no hacían nada". Un aviso global, sin duplicar en ráfaga.
    if (error.response?.status === 403) {
      const ahora = Date.now()
      if (ahora - ultimoAviso403 > 1500) {
        ultimoAviso403 = ahora
        import('antd').then(({ message }) =>
          message.warning(getApiError(error, 'No tenés permiso para esta acción')),
        ).catch(() => {})
      }
    }

    return Promise.reject(error)
  },
)
let ultimoAviso403 = 0

export default api

/** Cuerpo del error tal como lo redacta el backend.
 *  El HttpExceptionFilter lo anida: { success: false, statusCode, error: { ... } }.
 *  Leerlo un nivel más arriba deja el mensaje —y cualquier código de la respuesta—
 *  en undefined, y la pantalla termina mostrando su texto genérico.
 */
export const getApiErrorBody = (e: any): any =>
  e?.response?.data?.error ?? e?.response?.data

/** Extrae el mensaje de error del formato del HttpExceptionFilter del backend.
 *  Es el mismo que mensajeDeError() de components/ui: une las listas de
 *  validación y cambia los textos genéricos de HTTP por el respaldo. */
export const getApiError = (e: any, fallback = 'Error inesperado'): string =>
  mensajeDeError(e, fallback)
