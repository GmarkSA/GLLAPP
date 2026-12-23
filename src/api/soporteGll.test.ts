import { describe, it, expect, beforeEach } from 'vitest'
import { guardarSesionSoporte, cerrarSesionSoporte, enSesionDeSoporte } from './soporteGll'

/** La sesión de soporte vive en sessionStorage, con las mismas claves de siempre. */
describe('sesión de soporte de GLL', () => {
  beforeEach(() => sessionStorage.clear())

  it('se guarda, se reconoce y al cerrarla vuelve a donde se entró', () => {
    sessionStorage.setItem('activeCompanyId', 'empresa-vieja')
    guardarSesionSoporte({ impersonationToken: 't', tenantId: 'c1', tenantName: 'Cliente' }, '/admin/soporte')
    expect(enSesionDeSoporte()).toBe(true)
    expect(sessionStorage.getItem('activeCompanyId')).toBeNull()
    expect(cerrarSesionSoporte()).toBe('/admin/soporte')
    expect(enSesionDeSoporte()).toBe(false)
    expect(sessionStorage.getItem('impersonationTenantId')).toBeNull()
    expect(sessionStorage.getItem('impersonationVolverA')).toBeNull()
  })

  it('si se entró desde el panel de plataforma, vuelve al panel', () => {
    sessionStorage.setItem('impersonationToken', 't')
    expect(cerrarSesionSoporte()).toBe('/admin/platform')
  })
})
