import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Pantallas del EOS en Admin: la portada explica qué es EOS y muestra cómo
 * vamos; Rocks deja cambiar el estado de un rock con un clic. Los datos son
 * inventados.
 */
const PERSONAS = [
  { id: 'c', email: 'cg@gll.test', firstName: 'César', lastName: 'Gómez', enEquipo: true },
  { id: 'l', email: 'lc@gll.test', firstName: 'Luis', lastName: 'Chajón', enEquipo: true },
]
const ROCK = {
  id: 'r1', titulo: 'Rock de ejemplo', descripcion: null, responsables: ['c', 'l'], posicion: 1, origenRef: null,
  creadoPor: 'c', createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z',
  trimestre: 'Q1-2027', fechaLimite: '2027-03-31', estado: 'en_camino', completadoAt: null,
}
const editar = vi.fn(async (_id: string, datos: any) => ({ ...ROCK, ...datos }))

vi.mock('../../../api/opsEos', () => ({
  opsEosApi: {
    resumen: vi.fn(async () => ({
      trimestre: 'Q1-2027', hoy: '2027-01-10', rocksTotal: 9, rocksEnCamino: 7, rocksFueraDeCamino: 1, rocksHechas: 1,
      rocksTrimestre: 8, issuesAbiertos: 14, issuesPrioridadAlta: 2, todosAbiertos: 24, todosVencidos: 3, elementos: 47,
    })),
    personas: vi.fn(async () => PERSONAS),
    importar: vi.fn(),
    rocks:  { listar: vi.fn(async () => [ROCK]), crear: vi.fn(), editar: (id: string, d: any) => editar(id, d), eliminar: vi.fn() },
    issues: { listar: vi.fn(async () => []), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
    todos:  { listar: vi.fn(async () => []), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
  },
}))

import OpsResumenPage from './OpsResumenPage'
import RocksPage from './RocksPage'

describe('pantallas del EOS', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    editar.mockClear()
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
  })

  const dibujar = async (ruta: string, pantalla: ReactNode) => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <Routes><Route path={ruta} element={pantalla} /></Routes>
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  it('la portada explica qué es EOS y sus piezas', async () => {
    await dibujar('/admin/ops', <OpsResumenPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('¿Qué es EOS?')
    for (const pieza of ['Rocks', 'Issues', 'To-Dos', 'Reunión semanal']) expect(t).toContain(pieza)
    expect(t).toContain('lo resolvemos entre todos')
  })

  it('la portada muestra cómo vamos', async () => {
    await dibujar('/admin/ops', <OpsResumenPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Rocks de Q1-2027')
    expect(t).toContain('7 en camino')
    expect(t).toContain('3 con la fecha pasada')
    expect(t).not.toContain('Todavía no hay nada cargado')
  })

  it('un rock de dos personas muestra a las dos, y su estado cambia con un clic', async () => {
    await dibujar('/admin/ops/rocks', <RocksPage />)
    expect(div.textContent).toContain('Rock de ejemplo')
    expect(div.textContent).toContain('CG')
    expect(div.textContent).toContain('LC')

    const opcion = [...div.querySelectorAll('.ant-segmented-item')].find(e => e.textContent === 'Fuera de camino') as HTMLElement
    await act(async () => { (opcion.querySelector('input') ?? opcion).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    expect(editar).toHaveBeenCalledWith('r1', { estado: 'fuera_de_camino' })
  })
})
