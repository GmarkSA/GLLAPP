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
const issue = (id: string, titulo: string, posicion: number, prioridad: 1 | 2 | 3) => ({
  id, titulo, descripcion: null, responsables: ['c'], posicion, origenRef: null, creadoPor: 'c',
  createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z', plazo: 'corto', prioridad,
  fechaLimite: '2027-01-29', clienteTenantId: null, clienteNombre: null, estado: 'abierto', solucion: null, resueltoAt: null,
})
// El equipo puso primero un issue de prioridad media: manda el orden del equipo.
const ISSUES: any[] = [issue('i2', 'Precio de Lucía', 2, 1), issue('i1', 'Contratar contador', 1, 2)]
const editarIssue = vi.fn(async (id: string, d: any) => ({ ...ISSUES.find(i => i.id === id), ...d }))
const ISSUE_EMPRESA = { ...issue('i3', 'Socio nuevo', 3, 1), empresa: true }
const listarIssues = vi.fn(async (): Promise<any[]> => ISSUES)
const PUESTOS = [
  { id: 'p1', nombre: 'Integrador', responsabilidades: ['Dirigir al equipo'], personas: ['l'], padreId: null, posicion: 1 },
  { id: 'p2', nombre: 'Contabilidades', responsabilidades: [], personas: [], padreId: 'p1', posicion: 2 },
]

const MEDIBLE = {
  id: 'm1', titulo: 'Empresas nuevas en Lucía', descripcion: null, responsable: 'c', unidad: 'numero', regla: 'mayor_igual',
  meta: 2, posicion: 1, activo: true, valores: { '2026-12-21': 3, '2026-12-28': 1 },
}
const AGENDA = [
  { clave: 'noticias', titulo: 'Buenas noticias', minutos: 5, activa: true },
  { clave: 'issues', titulo: 'Issues (IDS)', minutos: 60, activa: true },
  { clave: 'cierre', titulo: 'Cierre', minutos: 5, activa: true },
]
const REUNION = {
  id: 'reu1', fecha: '2026-12-28', estado: 'en_curso', inicioAt: '2026-12-28T15:00:00Z', finAt: null, agenda: AGENDA,
  seccionActual: 0, seccionInicioAt: '2026-12-28T15:00:00Z', buenasNoticias: [{ personaId: 'l', texto: 'Cerramos el año' }],
  avisos: [], calificaciones: {}, notas: null, resumen: null,
}
const editarReunion = vi.fn(async (_id: string, d: any) => {
  const { agregarNota, ...resto } = d
  const r: any = { ...REUNION, ...resto }
  if (agregarNota) r[agregarNota.lista] = [...r[agregarNota.lista], { id: 'n9', ...agregarNota.nota }]
  return r
})
const verReunion = vi.fn(async (_id: string): Promise<any> => REUNION)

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
    issues: { listar: () => listarIssues(), crear: vi.fn(), editar: (id: string, d: any) => editarIssue(id, d), eliminar: vi.fn() },
    estadosRocks: vi.fn(async () => [
      { rockId: 'r1', semana: '2026-12-14', estado: 'en_camino' },
      { rockId: 'r1', semana: '2026-12-21', estado: 'fuera_de_camino' },
    ]),
    tendencias: vi.fn(async () => ({
      hoy: '2026-12-29', semanas: ['2026-12-21', '2026-12-28'],
      rocks: [{ trimestre: 'Q4-2026', total: 4, hechas: 3, enCamino: 0, fueraDeCamino: 1 }],
      issues: [{ semana: '2026-12-21', creados: 2, resueltos: 3 }, { semana: '2026-12-28', creados: 1, resueltos: 2 }],
      todos: [{ semana: '2026-12-21', total: 10, hechos: 9, aTiempo: 8 }, { semana: '2026-12-28', total: 0, hechos: 0, aTiempo: 0 }],
      scorecard: [{ semana: '2026-12-21', medidos: 2, enMeta: 1 }, { semana: '2026-12-28', medidos: 0, enMeta: 0 }],
      reuniones: [{ id: 'x', fecha: '2026-12-21', promedio: 8.5, minutos: 80 }],
    })),
    todos:  { listar: vi.fn(async () => [TODO]), crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn() },
    hitos:  {
      listar: vi.fn(async () => [
        { id: 'h1', rockId: 'r1', titulo: 'Primer paso', fechaLimite: null, hecho: true, hechoAt: null, posicion: 1 },
        { id: 'h2', rockId: 'r1', titulo: 'Segundo paso', fechaLimite: null, hecho: false, hechoAt: null, posicion: 2 },
      ]),
      crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn(),
    },
    scorecard: vi.fn(async () => ({ semanaActual: '2026-12-28', semanas: ['2026-12-21', '2026-12-28'], medibles: [MEDIBLE] })),
    medibles: { crear: vi.fn(), editar: vi.fn(), eliminar: vi.fn(), valor: vi.fn() },
    agenda: { ver: vi.fn(async () => AGENDA), guardar: vi.fn() },
    reuniones: {
      listar: vi.fn(async () => []), ver: (id: string) => verReunion(id), empezar: vi.fn(async () => REUNION),
      editar: (id: string, d: any) => editarReunion(id, d), terminar: vi.fn(), cancelar: vi.fn(),
    },
  },
}))

import OpsResumenPage from './OpsResumenPage'
import RocksPage from './RocksPage'
import TodosPage from './TodosPage'
import IssuesPage from './IssuesPage'
import { useAuthStore } from '../../../store/authStore'
import CalendarioPage from './CalendarioPage'
import OrganigramaPage, { arbol } from './OrganigramaPage'
import ScorecardPage from './ScorecardPage'
import ReunionPage from './ReunionPage'
import ReunionesPage from './ReunionesPage'
import TendenciasPage from './TendenciasPage'

describe('pantallas del EOS', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    editar.mockClear()
    localStorage.clear()
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
  })

  const dibujar = async (ruta: string, pantalla: ReactNode, patron = ruta) => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <Routes><Route path={patron} element={pantalla} /></Routes>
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
    expect(t).toContain('sus prioridades: to-dos, issues, formularios y clientes por atender')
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

  it('los issues abiertos van numerados en el orden del equipo, no por prioridad', async () => {
    await dibujar('/admin/ops/issues', <IssuesPage />)
    const filas = [...div.querySelectorAll('tbody tr.ant-table-row')].map(f => f.textContent ?? '')
    expect(filas[0]).toContain('1')
    expect(filas[0]).toContain('Contratar contador')
    expect(filas[1]).toContain('2')
    expect(filas[1]).toContain('Precio de Lucía')
  })

  it('al resolver un issue se puede dejar el to-do que sigue', async () => {
    await dibujar('/admin/ops/issues', <IssuesPage />)
    const boton = [...div.querySelectorAll('button')].find(b => b.textContent === 'Resolver') as HTMLElement
    await act(async () => { boton.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    const panel = document.querySelector('.ant-drawer') as HTMLElement
    expect(panel.textContent).toContain('Resolver issue')
    expect(panel.textContent).toContain('Siguiente paso')
  })

  it('los filtros se quedan como la persona los dejó y se ven como chips', async () => {
    localStorage.setItem('lucia.eos.anonimo.issues.persona', JSON.stringify('l'))
    await dibujar('/admin/ops/issues', <IssuesPage />)
    expect(div.textContent).toContain('Responsable: Luis Chajón')
    expect(div.textContent).toContain('No hay issues con estos filtros')
    expect(div.textContent).toContain('Quitar filtros')
  })

  it('la portada abre con la semana de quien entra', async () => {
    useAuthStore.setState({ user: { id: 'c' } } as never)
    try {
      await dibujar('/admin/ops', <OpsResumenPage />)
      const t = div.textContent ?? ''
      expect(t).toContain('Mi semana')
      expect(t).toContain('Mis rocks de Q1-2027')
      expect(t).toContain('Rock de ejemplo')
      expect(t).toContain('Mis issues abiertos (2)')
    } finally {
      useAuthStore.setState({ user: null } as never)
    }
  })

  it('los rocks muestran cuántos hitos llevan', async () => {
    await dibujar('/admin/ops/rocks', <RocksPage />)
    expect(div.textContent).toContain('1 de 2 hitos')
  })

  it('el Scorecard marca lo que está fuera de meta esta semana', async () => {
    await dibujar('/admin/ops/scorecard', <ScorecardPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Empresas nuevas en Lucía')
    expect(t).toContain('1 fuera de meta esta semana')
  })

  it('las reuniones dejan empezar una y muestran la agenda', async () => {
    await dibujar('/admin/ops/reuniones', <ReunionesPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Empezar la reunión')
    expect(t).toContain('Issues (IDS)')
  })

  it('la reunión en curso va sección por sección y todos pasan a la siguiente', async () => {
    editarReunion.mockClear()
    await dibujar('/admin/ops/reuniones/reu1', <ReunionPage />, '/admin/ops/reuniones/:id')
    const t = div.textContent ?? ''
    expect(t).toContain('Buenas noticias')
    expect(t).toContain('Cerramos el año')
    const siguiente = [...div.querySelectorAll('button')].find(b => b.textContent?.includes('Siguiente')) as HTMLElement
    expect(siguiente.textContent).toContain('Issues (IDS)')
    await act(async () => { siguiente.click() })
    expect(editarReunion).toHaveBeenCalledWith('reu1', { seccionActual: 1 })
  })

  it('una buena noticia nueva se agrega sola, sin mandar la lista entera', async () => {
    editarReunion.mockClear()
    await dibujar('/admin/ops/reuniones/reu1', <ReunionPage />, '/admin/ops/reuniones/:id')
    const input = div.querySelector('input[placeholder="Una buena noticia"]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Firmamos con Luum')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const agregar = [...div.querySelectorAll('button')].find(b => b.textContent?.includes('Agregar')) as HTMLElement
    await act(async () => { agregar.click() })
    expect(editarReunion).toHaveBeenCalledWith('reu1', { agregarNota: { lista: 'buenasNoticias', nota: { personaId: null, texto: 'Firmamos con Luum' } } })
    expect(div.textContent).toContain('Firmamos con Luum')
  })

  it('una reunión terminada muestra su resumen', async () => {
    verReunion.mockResolvedValueOnce({
      ...REUNION, estado: 'terminada', finAt: '2026-12-28T16:20:00Z', calificaciones: { c: 9, l: 8 },
      resumen: { minutos: 80, promedio: 8.5, issuesResueltos: [{ id: 'i1', titulo: 'Contratar contador', solucion: 'Publicar la plaza' }], todosCreados: [], buenasNoticias: 1 },
    })
    await dibujar('/admin/ops/reuniones/reu1', <ReunionPage />, '/admin/ops/reuniones/:id')
    const t = div.textContent ?? ''
    expect(t).toContain('calificación 8.5')
    expect(t).toContain('Contratar contador')
    expect(t).toContain('Publicar la plaza')
  })

  it('los rocks muestran su estado de las últimas semanas al abrirlos', async () => {
    await dibujar('/admin/ops/rocks', <RocksPage />)
    const avance = [...div.querySelectorAll('button, a, span')].find(e => e.textContent === '1 de 2 hitos') as HTMLElement
    await act(async () => { avance.click() })
    expect(div.textContent).toContain('Últimas semanas')
    expect(div.querySelector('[aria-label="Semana del 21/12: Fuera de camino"]')).not.toBeNull()
  })

  it('la prioridad de un issue se cambia en la misma tabla', async () => {
    editarIssue.mockClear()
    await dibujar('/admin/ops/issues', <IssuesPage />)
    const boton = div.querySelector('[aria-label="Cambiar la prioridad"]') as HTMLElement
    expect(boton).not.toBeNull()
    await act(async () => { boton.click() })
    expect(div.querySelector('[aria-label="Prioridad"]')).not.toBeNull()
  })

  it('un super admin ve lo de empresa marcado y puede filtrarlo; el staff no ve el filtro', async () => {
    listarIssues.mockResolvedValue([...ISSUES, ISSUE_EMPRESA])
    useAuthStore.setState({ user: { id: 'c', isSuperAdmin: true } } as never)
    try {
      await dibujar('/admin/ops/issues', <IssuesPage />)
      expect(div.textContent).toContain('Socio nuevo')
      expect(div.textContent).toContain('Empresa')
      expect(div.querySelector('[aria-label="Empresa o equipo"]')).not.toBeNull()
    } finally {
      useAuthStore.setState({ user: null } as never)
      listarIssues.mockResolvedValue(ISSUES)
    }
    await dibujar('/admin/ops/issues', <IssuesPage />)
    expect(div.querySelector('[aria-label="Empresa o equipo"]')).toBeNull()
  })

  it('las tendencias resumen rocks, to-dos a tiempo, issues y reuniones', async () => {
    await dibujar('/admin/ops/tendencias', <TendenciasPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Rocks hechos en Q4-2026')
    expect(t).toContain('3 de 4')
    expect(t).toContain('80%')
    expect(t).toContain('8.5')
  })
})
