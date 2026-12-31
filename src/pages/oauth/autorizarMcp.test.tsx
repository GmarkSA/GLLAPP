import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Conectar el MCP de Lucía: la pantalla muestra quién pide acceso y, al
 * permitir o cancelar, vuelve a la aplicación con lo que respondió Lucía.
 */
const estado = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false, user: { email: 'cg@gll.test' } }))
const cliente = vi.hoisted(() => vi.fn())
const autorizar = vi.hoisted(() => vi.fn())

vi.mock('../../store/authStore', () => ({ useAuthStore: (f?: (s: any) => any) => (f ? f(estado) : estado) }))
vi.mock('../../api/mcpOauth', async (original) => {
  const real = await original<typeof import('../../api/mcpOauth')>()
  return { ...real, mcpOauthApi: { cliente, autorizar } }
})

import AutorizarMcpPage from './AutorizarMcpPage'
import { esVueltaPermitida, pedidoDeLaDireccion } from '../../api/mcpOauth'

const BUSQUEDA = '?response_type=code&client_id=lucia_abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback&state=xyz&code_challenge=' + 'a'.repeat(43) + '&code_challenge_method=S256'

const clic = async (el: Element | null | undefined) => {
  await act(async () => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('conectar el MCP de Lucía', () => {
  let div: HTMLDivElement
  let root: Root
  const assign = vi.fn()
  const locationOriginal = window.location

  beforeEach(() => {
    cliente.mockReset().mockResolvedValue({ nombre: 'Claude', destino: 'claude.ai' })
    autorizar.mockReset().mockResolvedValue({ redirect: 'https://claude.ai/api/mcp/auth_callback?code=c1&state=xyz' })
    assign.mockReset()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...locationOriginal, assign } })
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
  })

  const dibujar = async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/oauth/autorizar${BUSQUEDA}`]}>
          <Routes><Route path="/oauth/autorizar" element={<AutorizarMcpPage />} /></Routes>
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  it('lee el pedido de la dirección y solo deja volver a esta pantalla', () => {
    expect(pedidoDeLaDireccion(BUSQUEDA)).toMatchObject({ client_id: 'lucia_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', state: 'xyz', code_challenge_method: 'S256' })
    expect(pedidoDeLaDireccion('?client_id=x')).toBeNull()
    expect(esVueltaPermitida(`/oauth/autorizar${BUSQUEDA}`)).toBe(true)
    expect(esVueltaPermitida('https://otro.test')).toBe(false)
    expect(esVueltaPermitida('/dashboard')).toBe(false)
  })

  it('muestra quién pide acceso y al permitir vuelve con el código', async () => {
    await dibujar()
    const t = div.textContent ?? ''
    expect(t).toContain('Claude quiere leer datos de Lucía con tu usuario')
    expect(t).toContain('cg@gll.test')
    expect(cliente).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'lucia_abc' }))

    const permitir = [...div.querySelectorAll('button')].find(b => b.textContent?.includes('Permitir'))
    await clic(permitir)
    expect(autorizar).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'lucia_abc', aprobado: true, code_challenge_method: 'S256' }))
    expect(assign).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?code=c1&state=xyz')
  })

  it('al cancelar avisa a la aplicación que no se permitió', async () => {
    autorizar.mockResolvedValue({ redirect: 'https://claude.ai/api/mcp/auth_callback?error=access_denied&state=xyz' })
    await dibujar()
    const cancelar = [...div.querySelectorAll('button')].find(b => b.textContent?.includes('Cancelar'))
    await clic(cancelar)
    expect(autorizar).toHaveBeenCalledWith(expect.objectContaining({ aprobado: false }))
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('error=access_denied'))
  })
})
