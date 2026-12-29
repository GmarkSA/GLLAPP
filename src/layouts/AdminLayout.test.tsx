import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import AdminLayout, { menuAdmin } from './AdminLayout'

/**
 * El área Admin es un espacio aparte del de los clientes.
 *
 * Al entrar, el panel izquierdo deja de ser el de un cliente (su marca y sus
 * módulos) y pasa a ser el del Ops System (EOS). Se ve claro que se está en
 * Admin y siempre hay un enlace para volver a clientes.
 */
describe('Espacio Admin', () => {
  const superAdmin = { id: 's', email: 's@gll', firstName: 'Luis', lastName: 'C', roles: [], tenantIds: ['g'], isSuperAdmin: true }
  const staffOps   = { id: 'e', email: 'e@gll', firstName: 'Edwin', lastName: 'M', roles: [], tenantIds: ['g'], esStaff: true, capsAdmin: ['admin.acceso', 'admin.operaciones'] }
  const staff      = { id: 'd', email: 'd@gll', firstName: 'Dulce', lastName: 'M', roles: [], tenantIds: ['g'], esStaff: true, capsAdmin: ['admin.acceso'] }

  const claves = (u: any) => {
    const out: string[] = []
    const recorrer = (items: any[] = []) => items.forEach(i => { if (i?.key) out.push(String(i.key)); if (i?.children) recorrer(i.children) })
    recorrer(menuAdmin(u) as any[])
    return out
  }

  describe('el menú', () => {
    it('el Super Admin ve el EOS completo y el panel de plataforma', () => {
      const k = claves(superAdmin)
      expect(k).toEqual(expect.arrayContaining(['/admin/ops', '/admin/ops/rocks', '/admin/ops/issues', '/admin/ops/vision', '/admin/platform']))
    })

    it('el staff con operaciones ve el EOS, pero no el panel de plataforma', () => {
      const k = claves(staffOps)
      expect(k).toContain('/admin/ops/todos')
      expect(k).toContain('/admin/ops/scorecard')
      expect(k).toContain('/admin/ops/reuniones')
      expect(k).toContain('/admin/ops/tendencias')
      expect(k).toEqual(expect.arrayContaining(['/admin/ops/tablero-clientes', '/admin/ops/formularios', '/admin/ops/calendario-tributario', '/admin/ops/obligaciones']))
      // Lo que todavía no existe no sale en el menú: no lleva a una página vacía.
      expect(k).not.toContain('/admin/ops/headlines')
      expect(k).not.toContain('/admin/platform')
    })

    it('el staff sin operaciones solo ve el inicio', () => {
      const k = claves(staff)
      expect(k).toContain('/admin/inicio')
      expect(k.some(c => c.startsWith('/admin/ops'))).toBe(false)
      expect(k).not.toContain('/admin/platform')
    })

    it('un usuario de cliente no tiene menú de Admin', () => {
      expect(claves({ roles: [{ name: 'admin' }] })).toEqual([])
    })
  })

  describe('la pantalla', () => {
    let div: HTMLDivElement
    let root: Root

    beforeEach(() => {
      div = document.createElement('div')
      document.body.appendChild(div)
      root = createRoot(div)
      useAuthStore.setState({ user: superAdmin, isAuthenticated: true, isLoading: false } as any)
    })

    afterEach(() => {
      act(() => { root.unmount() })
      div.remove()
      useAuthStore.setState({ user: null, isAuthenticated: false } as any)
    })

    const dibujar = async (ruta: string) => {
      await act(async () => {
        root.render(
          <MemoryRouter key={ruta} initialEntries={[ruta]}>
            <Routes>
              <Route path="/dashboard" element={<div>espacio-clientes</div>} />
              <Route path="/admin" element={<AdminLayout />}>
                <Route path="ops" element={<div>contenido-ops</div>} />
              </Route>
            </Routes>
          </MemoryRouter>,
        )
      })
    }
    const texto = () => div.textContent ?? ''

    it('dice que se está en Admin y muestra el EOS, no el menú de un cliente', async () => {
      await dibujar('/admin/ops')
      expect(texto()).toContain('Admin GLL')
      expect(texto()).toContain('contenido-ops')
      expect(texto()).toContain('Rocks')
      expect(texto()).toContain('Panel de plataforma')
      for (const modulo of ['Ventas', 'Compras', 'Bancos', 'Contabilidad', 'Inventario']) {
        expect(texto()).not.toContain(modulo)
      }
    })

    it('usa el mismo estilo que los clientes: menú claro y la etiqueta ADMIN en gris', async () => {
      await dibujar('/admin/ops')
      expect(div.querySelector('.ant-menu-light')).not.toBeNull()
      expect(div.querySelector('.ant-menu-dark')).toBeNull()
      expect(texto()).toContain('ADMIN')
      expect(document.body.dataset.espacio).toBeUndefined()
    })

    it('el enlace para volver lleva al espacio de clientes', async () => {
      await dibujar('/admin/ops')
      const boton = div.querySelector('[data-testid="volver-clientes"]') as HTMLButtonElement
      expect(boton).not.toBeNull()
      await act(async () => { boton.click() })
      expect(texto()).toBe('espacio-clientes')
    })

    it('quien tiene clave temporal debe cambiarla antes de usar Admin', async () => {
      useAuthStore.setState({ user: { ...superAdmin, mustChangePassword: true } } as any)
      await dibujar('/admin/ops')
      expect(document.body.textContent ?? '').toContain('Define tu contraseña')
    })

    it('el panel izquierdo también tiene el enlace para volver', async () => {
      await dibujar('/admin/ops')
      expect(div.querySelector('[data-testid="volver-clientes-menu"]')).not.toBeNull()
    })
  })
})
