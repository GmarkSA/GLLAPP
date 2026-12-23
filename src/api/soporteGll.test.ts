import { describe, it, expect, beforeEach } from 'vitest'
import { guardarSesionSoporte, cerrarSesionSoporte, enSesionDeSoporte } from './soporteGll'
import { useCompanyStore } from '../store/companyStore'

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
  it('al entrar y al salir descarta la empresa del cliente anterior para que se vuelva a cargar', () => {
    useCompanyStore.setState({ activeCompany: { id: 'emp-vieja' } as any, companies: [{ id: 'emp-vieja' } as any], lastLoaded: Date.now(), allowedModules: ['ventas'] })
    guardarSesionSoporte({ impersonationToken: 't', tenantId: 'c1', tenantName: 'Cliente' }, '/admin/soporte')
    let st = useCompanyStore.getState()
    expect(st.activeCompany).toBeNull()
    expect(st.companies).toEqual([])
    expect(st.lastLoaded).toBeNull()
    expect(st.allowedModules).toBeNull()

    useCompanyStore.setState({ activeCompany: { id: 'emp-cliente' } as any, lastLoaded: Date.now() })
    cerrarSesionSoporte()
    st = useCompanyStore.getState()
    expect(st.activeCompany).toBeNull()
    expect(st.lastLoaded).toBeNull()
  })
});
