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
const TODO = {
  id: 't1', titulo: 'Cierre de diciembre', descripcion: null, responsables: ['c'], posicion: 1, origenRef: null,
  creadoPor: 'c', createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z',
  prioridad: 1, fechaLimite: '2027-01-29', clienteTenantId: 'luum', clienteNombre: 'Luum, S.A.',
  estado: 'abierto', hechoAt: null, rockId: null, issueId: null,
}
const PUESTOS = [
  { id: 'p1', nombre: 'Integrador', responsabilidades: ['Dirigir al equipo'], personas: ['l'], padreId: null, posicion: 1 },
  { id: 'p2', nombre: 'Contabilidades', responsabilidades: [], personas: [], padreId: 'p1', posicion: 2 },
]

vi.mock('../../../api/opsEos', () => ({
  opsEosApi: {
    resumen: vi.fn(async () => ({
      trimestre: 'Q1-2027', hoy: '2027-01-10', rocksTotal: 9, rocksEnCamino: 7, rocksFueraDeCamino: 1, rocksHechas: 1,
        rocksTrimestre: 8, issuesAbiertos: 14, issuesPrioridadAlta: 2, todosAbiertos: 24, todosVencidos: 3, issuesVencidos: 0, elementos: 47,
    })),
    clientes: vi.fn(async () => ({ lucia: [{ id: 'luum', nombre: 'Luum, S.A.' }], otros: [] })),
    recordatorios: {
      estado: vi.fn(async () => ({ activo: false, hora: '07:00', correoConfigurado: true, destinatarios: [] })),
      cambiar: vi.fn(), prueba: vi.fn(),
    },
    calendario: {
      listar: vi.fn(async () => ({
        desde: '2027-03-01', hasta: '2027-03-31',
        eventos: [{ id: 'e1', tipo: 'vacaciones', titulo: null, notas: null, personaId: 'l', desde: '2027-03-22', hasta: '2027-03-24' }],
        feriados: [{ fecha: '2027-03-25', nombre: 'Jueves Santo', medioDia: false, soloCapital: false }],
      })),
      crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn(),
    },
    organigrama: { listar: vi.fn(async () => PUESTOS), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
    personas: vi.fn(async () => PERSONAS),
    importar: vi.fn(),
    rocks:  { listar: vi.fn(async () => [ROCK]), crear: vi.fn(), editar: (id: string, d: any) => editar(id, d), eliminar: vi.fn() },
    issues: { listar: vi.fn(async () => []), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
    todos:  { listar: vi.fn(async () => [TODO]), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
  },
}))

import OpsResumenPage from './OpsResumenPage'
import RocksPage from './RocksPage'
import TodosPage from './TodosPage'
import CalendarioPage from './CalendarioPage'
import OrganigramaPage, { arbol } from './OrganigramaPage'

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

  it('la portada trae los recordatorios por correo, apagados hasta encenderlos', async () => {
    await dibujar('/admin/ops', <OpsResumenPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Recordatorios por correo')
    expect(t).toContain('Apagados')
    expect(t).toContain('Mandarme una prueba')
    for (const pieza of ['Calendario', 'Organigrama']) expect(t).toContain(pieza)
  })

  it('los to-dos muestran prioridad, cliente y fecha de vencimiento, con filtro por cliente', async () => {
    await dibujar('/admin/ops/todos', <TodosPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Cierre de diciembre')
    expect(t).toContain('Alta')
    expect(t).toContain('Luum, S.A.')
    expect(t).toContain('29/01/2027')
    expect(t).toContain('Todos los clientes')
    expect(t).toContain('Próximos 7 días')
  })

  it('el calendario muestra feriados de Guatemala y vacaciones del equipo', async () => {
    await dibujar('/admin/ops/calendario', <CalendarioPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Calendario del equipo')
    expect(t).toContain('Feriado de Guatemala')
    expect(t).toContain('Vacaciones')
  })

  it('el organigrama dibuja cada puesto bajo su superior y marca los vacantes', async () => {
    await dibujar('/admin/ops/organigrama', <OrganigramaPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Integrador')
    expect(t).toContain('Luis Chajón')
    expect(t).toContain('Contabilidades')
    expect(t).toContain('Vacante')
    const { raices, hijos } = arbol(PUESTOS)
    expect(raices.map(p => p.id)).toEqual(['p1'])
    expect(hijos.get('p1')?.map(p => p.id)).toEqual(['p2'])
  })
})
