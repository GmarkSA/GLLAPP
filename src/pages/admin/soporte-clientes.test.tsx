import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { menuAdmin } from '../../layouts/AdminLayout'
import { puedeAbrirRutaAdmin } from '../../auth/accesoAdmin'

/**
 * Admin › Soporte a clientes.
 *
 * El Super Admin y el staff con la casilla de soporte ven la lista de clientes
 * y entran con su propio usuario. A un cliente que apagó el soporte no se entra.
 */
const CLIENTES = [
  { id: 'c1', name: 'Cliente Uno', plan: 'professional', status: 'active', permitido: true },
  { id: 'c2', name: 'Cliente Dos', plan: 'enterprise', status: 'active', permitido: false },
]
const entrar = vi.fn(async (id: string) => ({ impersonationToken: 'tok', tenantId: id, tenantName: 'Cliente Uno' }))

vi.mock('../../api/soporteGll', async (importOriginal) => {
  const real = await importOriginal<any>()
  return {
    ...real,
    soporteGllApi: { ...real.soporteGllApi, clientes: vi.fn(async () => CLIENTES), entrar: (id: string) => entrar(id) },
  }
})

import SoporteClientesPage from './SoporteClientesPage'

const staffSoporte = { id: 'e', esStaff: true, capsAdmin: ['admin.acceso', 'admin.soporte'] }
const staffSinSoporte = { id: 'd', esStaff: true, capsAdmin: ['admin.acceso'] }
const superAdmin = { id: 's', isSuperAdmin: true }

const claves = (u: any) => {
  const out: string[] = []
  const recorrer = (items: any[] = []) => items.forEach(i => { if (i?.key) out.push(String(i.key)); if (i?.children) recorrer(i.children) })
  recorrer(menuAdmin(u) as any[])
  return out
}

describe('quién ve Soporte a clientes', () => {
  it('el staff con la casilla y el Super Admin', () => {
    expect(claves(staffSoporte)).toContain('/admin/soporte')
    expect(claves(superAdmin)).toContain('/admin/soporte')
    expect(puedeAbrirRutaAdmin(staffSoporte, '/admin/soporte')).toBe(true)
  })

  it('no el staff sin la casilla', () => {
    expect(claves(staffSinSoporte)).not.toContain('/admin/soporte')
    expect(puedeAbrirRutaAdmin(staffSinSoporte, '/admin/soporte')).toBe(false)
  })
})

describe('la lista de clientes', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    sessionStorage.clear()
    entrar.mockClear()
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
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/admin/soporte']}>
          <Routes>
            <Route path="/admin/soporte" element={<SoporteClientesPage />} />
            <Route path="/dashboard" element={<div>tablero-del-cliente</div>} />
          </Routes>
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  const boton = (id: string) => div.querySelector(`[data-testid="entrar-${id}"]`) as HTMLButtonElement

  it('muestra quién permite soporte y no deja entrar al que lo apagó', async () => {
    await dibujar()
    expect(div.textContent).toContain('Cliente Uno')
    expect(div.textContent).toContain('Apagado por el cliente')
    expect(boton('c1').disabled).toBe(false)
    expect(boton('c2').disabled).toBe(true)
  })

  it('al entrar guarda la sesión de soporte, recuerda volver aquí y abre la cuenta del cliente', async () => {
    await dibujar()
    await act(async () => { boton('c1').click() })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    expect(entrar).toHaveBeenCalledWith('c1')
    expect(sessionStorage.getItem('impersonationToken')).toBe('tok')
    expect(sessionStorage.getItem('impersonationTenantId')).toBe('c1')
    expect(sessionStorage.getItem('impersonationVolverA')).toBe('/admin/soporte')
    expect(div.textContent).toContain('tablero-del-cliente')
  })
})
