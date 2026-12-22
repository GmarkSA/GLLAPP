import { describe, it, expect } from 'vitest'
import { capsDe, esRutaAdmin, inicioAdmin, nivelAdmin, puedeAbrirRutaAdmin, tieneCapAdmin } from './accesoAdmin'

/**
 * Quién ve el área Admin interna de GLL.
 *
 * Misma regla que el backend: solo cuentan isSuperAdmin, esStaff y las caps.
 * Un rol del cliente no abre Admin, ni siquiera el que se llama «superadmin».
 */
describe('Acceso al área Admin', () => {
  const superAdmin    = { isSuperAdmin: true }
  const staff         = { esStaff: true, capsAdmin: ['admin.acceso'] }
  const staffOps      = { esStaff: true, capsAdmin: ['admin.acceso', 'admin.operaciones'] }
  const adminCliente  = { roles: [{ name: 'admin' }] } as any
  const rolSuperadmin = { roles: ['superadmin'] } as any

  it.each([
    ['Super Admin', superAdmin, 'full'],
    ['staff con acceso', staff, 'acceso'],
    ['staff sin caps', { esStaff: true, capsAdmin: [] }, null],
    ['caps sin ser staff', { esStaff: false, capsAdmin: ['admin.acceso'] }, null],
    ['admin de un cliente', adminCliente, null],
    ['rol «superadmin» de un cliente', rolSuperadmin, null],
    ['sin usuario', null, null],
  ])('%s → %s', (_n, u, esperado) => {
    expect(nivelAdmin(u as any)).toBe(esperado)
  })

  it('descarta caps desconocidas', () => {
    expect(capsDe({ capsAdmin: ['admin.acceso', 'admin.todo', 'admin.acceso'] })).toEqual(['admin.acceso'])
  })

  it('el staff solo tiene sus caps; el Super Admin, todas', () => {
    expect(tieneCapAdmin(staff, 'admin.operaciones')).toBe(false)
    expect(tieneCapAdmin(staffOps, 'admin.operaciones')).toBe(true)
    expect(tieneCapAdmin(superAdmin, 'admin.operaciones')).toBe(true)
  })

  describe('rutas', () => {
    it('reconoce las rutas de Admin', () => {
      expect(esRutaAdmin('/admin')).toBe(true)
      expect(esRutaAdmin('/admin/platform?tab=1')).toBe(true)
      expect(esRutaAdmin('/administracion')).toBe(false)
      expect(esRutaAdmin('/dashboard')).toBe(false)
    })

    it('un usuario de cliente no abre ninguna', () => {
      for (const ruta of ['/admin', '/admin/inicio', '/admin/platform', '/admin/ops']) {
        expect(puedeAbrirRutaAdmin(adminCliente, ruta)).toBe(false)
        expect(puedeAbrirRutaAdmin(rolSuperadmin, ruta)).toBe(false)
      }
    })

    it('el staff abre su inicio, pero no el panel de plataforma', () => {
      expect(puedeAbrirRutaAdmin(staff, '/admin')).toBe(true)
      expect(puedeAbrirRutaAdmin(staff, '/admin/inicio/')).toBe(true)
      expect(puedeAbrirRutaAdmin(staff, '/admin/platform')).toBe(false)
    })

    it('el módulo de operaciones pide su cap', () => {
      expect(puedeAbrirRutaAdmin(staff, '/admin/ops')).toBe(false)
      expect(puedeAbrirRutaAdmin(staffOps, '/admin/ops/rocks')).toBe(true)
      expect(puedeAbrirRutaAdmin(staffOps, '/admin/opsx')).toBe(false)
    })

    it('el Super Admin abre todo', () => {
      expect(puedeAbrirRutaAdmin(superAdmin, '/admin/platform')).toBe(true)
      expect(puedeAbrirRutaAdmin(superAdmin, '/admin/ops')).toBe(true)
    })

    it('el botón lleva al EOS a quien puede usarlo, y al inicio al resto del staff', () => {
      expect(inicioAdmin(superAdmin)).toBe('/admin/ops')
      expect(inicioAdmin(staffOps)).toBe('/admin/ops')
      expect(inicioAdmin(staff)).toBe('/admin/inicio')
      expect(inicioAdmin(adminCliente)).toBeNull()
    })
  })
})
