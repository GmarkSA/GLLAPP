import api from './axios'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Autorizar al MCP de Lucía (por ejemplo, Claude) a leer los datos del área
 * Admin con el usuario de quien inicia sesión. Vive en /mcp/oauth/* y exige
 * «Ops System» (admin.operaciones).
 */
export interface PedidoOAuth {
  client_id:             string
  redirect_uri:          string
  response_type?:        string
  state?:                string
  code_challenge?:       string
  code_challenge_method?: string
  scope?:                string
}

export const mcpOauthApi = {
  cliente: (p: Pick<PedidoOAuth, 'client_id' | 'redirect_uri'>) =>
    api.post('/mcp/oauth/cliente', p).then(unwrap) as Promise<{ nombre: string; destino: string }>,
  autorizar: (p: PedidoOAuth & { aprobado: boolean }) =>
    api.post('/mcp/oauth/autorizar', p).then(unwrap) as Promise<{ redirect: string }>,
}

/** Lo que pide la aplicación, leído de la dirección. Null si falta lo básico. */
export function pedidoDeLaDireccion(busqueda: string): PedidoOAuth | null {
  const q = new URLSearchParams(busqueda)
  const client_id = q.get('client_id')
  const redirect_uri = q.get('redirect_uri')
  if (!client_id || !redirect_uri) return null
  const opcional = (k: string) => q.get(k) ?? undefined
  return {
    client_id, redirect_uri,
    response_type: opcional('response_type'),
    state: opcional('state'),
    code_challenge: opcional('code_challenge'),
    code_challenge_method: opcional('code_challenge_method'),
    scope: opcional('scope'),
  }
}

/** Al volver del inicio de sesión, solo se regresa a esta pantalla. */
export const CLAVE_VOLVER_A = 'lucia.volverA'
export const esVueltaPermitida = (ruta: string | null): ruta is string => !!ruta && ruta.startsWith('/oauth/autorizar?')
