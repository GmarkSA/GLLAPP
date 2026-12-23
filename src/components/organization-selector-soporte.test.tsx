import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { useAuthStore } from '../store/authStore'

/**
 * En soporte de GLL, el selector de organización muestra el cliente al que se
 * entró desde Admin, no la última organización que eligió la persona.
 */
const getMisOrganizaciones = vi.fn(async () => [
  { id: 'araceli', name: 'Araceli Us' },
  { id: 'proarte', name: 'Asociación Proarte' },
])

vi.mock('../api/tenants', async (importOriginal) => {
  const real = await importOriginal<any>()
  return { ...real, getMisOrganizaciones: () => getMisOrganizaciones() }
})

import OrganizationSelector from './OrganizationSelector'

describe('selector de organización en soporte de GLL', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    sessionStorage.clear()
    getMisOrganizaciones.mockClear()
    useAuthStore.setState({ tenantId: 'araceli', user: { id: 'cesar', isSuperAdmin: true } } as any)
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    sessionStorage.clear()
  })

  const dibujar = async () => {
    await act(async () => { root.render(<OrganizationSelector />) })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  it('muestra el cliente del soporte y no la última organización elegida', async () => {
    sessionStorage.setItem('impersonationToken', 't')
    sessionStorage.setItem('impersonationTenantId', 'proarte')
    sessionStorage.setItem('impersonationTenantName', 'Asociación Proarte')
    await dibujar()
    expect(div.querySelector('[data-testid="organizacion-soporte"]')?.textContent).toContain('Asociación Proarte')
    expect(div.textContent).not.toContain('Araceli Us')
    expect(getMisOrganizaciones).not.toHaveBeenCalled()
  })

  it('fuera del soporte sigue mostrando la organización elegida', async () => {
    await dibujar()
    expect(div.querySelector('[data-testid="organizacion-soporte"]')).toBeNull()
    expect(div.textContent).toContain('Araceli Us')
  })
})
