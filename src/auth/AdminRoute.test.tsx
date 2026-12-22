import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { AdminRoute, AdminIndex } from './AdminRoute'
import BotonAdmin from '../components/BotonAdmin'

/**
 * La puerta del área Admin y el botón de arriba a la derecha.
 *
 * Un usuario de un cliente —su administrador incluido— no ve el botón y, si
 * escribe la ruta a mano, termina en su tablero. El staff de GLL entra a su
 * inicio pero no al panel de plataforma.
 */
describe('Puerta del área Admin', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false } as any)
  })

  const entrar = (user: any) =>
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: false } as any)

  const ir = async (ruta: string) => {
    await act(async () => {
      root.render(
        <MemoryRouter key={ruta} initialEntries={[ruta]}>
          <Routes>
            <Route path="/dashboard" element={<div>tablero</div>} />
            <Route path="/admin" element={<AdminRoute><AdminIndex /></AdminRoute>} />
            <Route path="/admin/inicio" element={<AdminRoute><div>inicio-admin</div></AdminRoute>} />
            <Route path="/admin/platform" element={<AdminRoute><div>panel-plataforma</div></AdminRoute>} />
            <Route path="/admin/ops" element={<AdminRoute><div>ops</div></AdminRoute>} />
            <Route path="/boton" element={<BotonAdmin />} />
          </Routes>
        </MemoryRouter>,
      )
    })
  }
  const texto = () => div.textContent ?? ''
  const hayBoton = () => div.querySelector('[data-testid="boton-admin"]') !== null

  const adminCliente  = { id: 'a', email: 'a@cliente', roles: [{ name: 'admin' }], tenantIds: ['t'] }
  const rolSuperadmin = { id: 'r', email: 'r@cliente', roles: [{ name: 'superadmin' }], tenantIds: ['t'] }
  const staff         = { id: 'e', email: 'e@gll', roles: [], tenantIds: ['g'], esStaff: true, capsAdmin: ['admin.acceso'] }
  const superAdmin    = { id: 's', email: 's@gll', roles: [], tenantIds: ['g'], isSuperAdmin: true }

  describe('un usuario de cliente', () => {
    it.each([['admin del cliente', adminCliente], ['rol «superadmin» del cliente', rolSuperadmin]])(
      '%s no ve el botón y vuelve al tablero desde cualquier ruta de Admin',
      async (_n, u) => {
        entrar(u)
        await ir('/boton')
        expect(hayBoton()).toBe(false)
        for (const ruta of ['/admin', '/admin/inicio', '/admin/platform', '/admin/ops']) {
          await ir(ruta)
          expect(texto()).toBe('tablero')
        }
      },
    )
  })

  describe('el staff de GLL', () => {
    beforeEach(() => entrar(staff))

    it('ve el botón', async () => {
      await ir('/boton')
      expect(hayBoton()).toBe(true)
    })

    it('/admin lo lleva a su inicio', async () => {
      await ir('/admin')
      expect(texto()).toBe('inicio-admin')
    })

    it('el panel de plataforma lo devuelve a su inicio', async () => {
      await ir('/admin/platform')
      expect(texto()).toBe('inicio-admin')
    })

    it('sin la cap de operaciones no entra a ops', async () => {
      await ir('/admin/ops')
      expect(texto()).toBe('inicio-admin')
    })
  })

  describe('el Super Admin', () => {
    beforeEach(() => entrar(superAdmin))

    it('ve el botón y /admin lo lleva al Ops System', async () => {
      await ir('/boton')
      expect(hayBoton()).toBe(true)
      await ir('/admin')
      expect(texto()).toBe('ops')
    })

    it('sigue entrando al panel de plataforma', async () => {
      await ir('/admin/platform')
      expect(texto()).toBe('panel-plataforma')
    })
  })
})
