import api from './axios'
import { useCompanyStore } from '../store/companyStore'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Acceso de soporte de GLL a las cuentas de los clientes.
 *
 * Una sola regla, la del backend (common/auth/soporte-gll.ts): con el
 * interruptor «Permitir soporte de GLL» encendido, GLL entra y puede hacer lo
 * mismo que el administrador del cliente; apagado, no entra. Solo el plan Pro y
 * el plan máximo pueden apagarlo. Todo lo que GLL cambia queda en el historial
 * del cliente.
 */

/** Un cliente en la lista de soporte de Admin. */
export interface ClienteSoporte {
  id:        string
  name:      string
  plan:      string
  status:    string
  permitido: boolean
}

/** El interruptor, visto desde la cuenta del cliente. */
export interface EstadoSoporte {
  plan:           string
  puedeControlar: boolean
  permitido:      boolean
}

interface Entrada { impersonationToken: string; tenantId: string; tenantName: string }

/** Claves de sessionStorage de la sesión de soporte (las mismas de siempre). */
export const CLAVES_SOPORTE = {
  token:   'impersonationToken',
  tenant:  'impersonationTenantId',
  nombre:  'impersonationTenantName',
  volverA: 'impersonationVolverA',
} as const

export const soporteGllApi = {
  /** Clientes a los que se puede entrar (Super Admin y staff con soporte). */
  clientes: () => api.get('/admin/soporte/clientes').then(unwrap) as Promise<ClienteSoporte[]>,

  /** Pide el acceso al cliente. El backend revisa el interruptor y anota la entrada. */
  entrar: (tenantId: string) =>
    api.post(`/admin/tenants/${tenantId}/impersonate`).then(unwrap) as Promise<Entrada>,

  /** Estado del interruptor de la empresa actual. */
  estado: () => api.get('/tenants/profile/soporte').then(unwrap) as Promise<EstadoSoporte>,

  /** Solo el administrador del cliente, en el plan Pro o en el plan máximo. */
  cambiar: (permitir: boolean) =>
    api.patch('/tenants/profile/soporte', { permitir }).then(unwrap) as Promise<EstadoSoporte>,
}

/**
 * Guarda la sesión de soporte y recuerda a dónde volver al salir. A partir de
 * aquí axios usa el token de soporte y la organización del cliente.
 */
export function guardarSesionSoporte(entrada: Entrada, volverA: string): void {
  sessionStorage.setItem(CLAVES_SOPORTE.token,   entrada.impersonationToken)
  sessionStorage.setItem(CLAVES_SOPORTE.tenant,  entrada.tenantId)
  sessionStorage.setItem(CLAVES_SOPORTE.nombre,  entrada.tenantName)
  sessionStorage.setItem(CLAVES_SOPORTE.volverA, volverA)
  olvidarEmpresaAnterior()
}

/**
 * Al cambiar de cliente, lo cargado del anterior (empresa activa, lista de
 * empresas, módulos) no sirve: se descarta para que se vuelva a cargar del
 * cliente nuevo y no se mezclen.
 */
function olvidarEmpresaAnterior(): void {
  sessionStorage.removeItem('activeCompanyId')
  sessionStorage.removeItem('activeCompany')
  useCompanyStore.getState().clearCompany()
  useCompanyStore.setState({ enabledModules: null, allowedModules: null })
}

/** Cierra la sesión de soporte y devuelve a dónde volver. */
export function cerrarSesionSoporte(): string {
  const volverA = sessionStorage.getItem(CLAVES_SOPORTE.volverA) || '/admin/platform'
  for (const clave of Object.values(CLAVES_SOPORTE)) sessionStorage.removeItem(clave)
  olvidarEmpresaAnterior()
  return volverA
}

export const enSesionDeSoporte = () => !!sessionStorage.getItem(CLAVES_SOPORTE.token)
