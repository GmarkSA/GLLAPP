import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

/**
 * El Tablero del dueño se desmonta al cambiar de pestaña: al volver debe conservar el
 * período y el año que el usuario había elegido.
 */
const getExecutiveDashboard = vi.fn(async (_p: unknown) => null)
vi.mock('../../api/reportes', () => ({ getExecutiveDashboard: (p: unknown) => getExecutiveDashboard(p) }))
vi.mock('../../store/companyStore', () => ({ useCompanyStore: (f: (s: any) => any) => f({ activeCompany: null }) }))

import TableroDueno from './TableroDueno'

const montar = async () => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(<TableroDueno />) })
  return { el, root }
}

describe('TableroDueno', () => {
  beforeEach(() => { sessionStorage.clear(); getExecutiveDashboard.mockClear() })
  const ultimaConsulta = () => getExecutiveDashboard.mock.calls.at(-1)?.[0] as { fromDate: string, toDate: string }

  it('al volver a montarse usa el período y el año guardados en la sesión', async () => {
    sessionStorage.setItem('dashboard.dueno.periodo', 'Q2')
    sessionStorage.setItem('dashboard.dueno.anio', '2024')
    const a = await montar()
    expect(ultimaConsulta()).toMatchObject({ fromDate: '2024-01-01', toDate: '2024-06-30' })
    await act(async () => { a.root.unmount() })
  })

  it('ignora un período guardado que no es válido', async () => {
    sessionStorage.setItem('dashboard.dueno.periodo', 'Q9')
    sessionStorage.setItem('dashboard.dueno.anio', 'x')
    const a = await montar()
    expect(ultimaConsulta().fromDate.slice(0, 4)).toBe(String(new Date().getFullYear()))
    await act(async () => { a.root.unmount() })
  })
})
