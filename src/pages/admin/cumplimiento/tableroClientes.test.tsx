import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Tablero de clientes en Admin: semáforo, lo que falta por empresa y el detalle.
 * Los datos son inventados.
 */
const PERSONAS = [
  { id: 'e', email: 'e@gll.test', firstName: 'Edwin', lastName: 'Martínez', enEquipo: true },
]

const docs = (cambios = {}) => ({ dtePendientes: 0, dteConError: 0, facturasSinPartida: 0, facturasBorrador: 0, ...cambios })

const ATRASADA = {
  tenantId: 't1', cliente: 'Cliente Uno', companyId: 'emp1', empresa: 'Empresa Uno, S.A.', nit: '123', responsableId: 'e',
  semaforo: 'rojo',
  pendientes: [
    { nivel: 'rojo', area: 'formularios', texto: 'SAT-1311 de noviembre 2026 venció el 15 dic (borrador)' },
    { nivel: 'amarillo', area: 'compras', texto: '12 DTE de compras sin contabilizar' },
  ],
  estado: {
    companyId: 'emp1', ultimoMesCerrado: '2026-10', asientosBorrador: 2,
    ventas: docs(), compras: docs({ dtePendientes: 12 }),
    bancos: { cuentasActivas: 1, conciliadasHasta: '2026-11', cuentasSinConciliar: 0 },
    folios: [{ tipo: 'libro-diario', anio: '2026', ultimoFolio: 245, ultimaGeneracion: '2026-12-01 10:00:00' }],
    librosAutorizados: [{
      tipo: 'libro-compras', nombre: 'Libro de Compras y Servicios', autorizadoHasta: 500, ultimoFolio: 480,
      restantes: 20, promedioPorMes: 12, alerta: { nivel: 'amarillo', mesesQueAlcanzan: 1 },
    }],
    noLeido: [],
  },
  formularios: [
    { id: 'p1', codigo: 'SAT-1311', periodo: '2026-11', etiquetaPeriodo: 'noviembre 2026', vence: '2026-12-15', estado: 'borrador', nombreEstado: 'Borrador', alerta: 'vencido', diasHabiles: -8 },
  ],
}

const AL_DIA = {
  ...ATRASADA, companyId: 'emp2', empresa: 'Empresa Dos, S.A.', responsableId: null, semaforo: 'verde', pendientes: [],
  estado: { ...ATRASADA.estado, companyId: 'emp2', ultimoMesCerrado: '2026-11', asientosBorrador: 0, compras: docs(), folios: [], noLeido: ['folios'] },
  formularios: [],
}

const ver = vi.hoisted(() => vi.fn())
const cierre = vi.hoisted(() => vi.fn())
const crearTodosDeCierre = vi.hoisted(() => vi.fn())

vi.mock('../../../api/opsEos', () => ({
  opsEosApi: { personas: vi.fn(async () => PERSONAS) },
}))

vi.mock('../../../api/tableroClientes', async (original) => {
  const real = await original<typeof import('../../../api/tableroClientes')>()
  return { ...real, tableroClientesApi: { ver, cierre, crearTodosDeCierre } }
})

import TableroClientesPage from './TableroClientesPage'
import { mesCorto, textoDocumentos } from './tablero'
import { nombreLibro } from '../../../api/tableroClientes'

const clic = async (el: Element | null | undefined) => {
  await act(async () => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('tablero de clientes', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    ver.mockReset()
    cierre.mockReset()
    crearTodosDeCierre.mockReset()
    cierre.mockResolvedValue({
      mes: '2026-11', cerrado: false, listoParaCerrar: false, empresa: 'Empresa Uno, S.A.', cliente: 'Cliente Uno',
      pasos: [
        { clave: 'compras', titulo: 'Compras contabilizadas', listo: false, antesDeCerrar: true, falta: ['3 DTE sin contabilizar'] },
        { clave: 'bancos', titulo: 'Bancos conciliados', listo: true, antesDeCerrar: true, falta: [] },
        { clave: 'cierre', titulo: 'Mes cerrado en Lucía', listo: false, antesDeCerrar: false, falta: ['Falta cerrar el mes'] },
        { clave: 'libros', titulo: 'Libros de compras y ventas impresos con folio', listo: false, antesDeCerrar: false, falta: ['Falta imprimir'] },
      ],
    })
    crearTodosDeCierre.mockResolvedValue({ mes: '2026-11', responsableId: 'e', fechaLimite: '2026-12-31', abiertos: 2, hechos: 0 })
    ver.mockResolvedValue({
      mes: '2026-12', hoy: '2026-12-29',
      resumen: { empresas: 2, rojo: 1, amarillo: 0, verde: 1 },
      empresas: [AL_DIA, ATRASADA],
    })
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
  })

  const dibujar = async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/admin/ops/tablero-clientes']}>
          <Routes><Route path="/admin/ops/tablero-clientes" element={<TableroClientesPage />} /></Routes>
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  it('textos de documentos y libros', () => {
    expect(textoDocumentos(docs())).toBe('Al día')
    expect(textoDocumentos(docs({ dtePendientes: 3, dteConError: 1, facturasSinPartida: 2 }))).toBe('3 DTE sin contabilizar · 1 con error · 2 sin partida')
    expect(nombreLibro('libro-diario')).toBe('Libro diario')
    expect(mesCorto('2026-10')).toBe('octubre 2026')
    expect(mesCorto(null)).toBeNull()
  })

  it('muestra el semáforo, lo primero que falta y pone las atrasadas arriba', async () => {
    await dibujar()
    const t = div.textContent ?? ''
    expect(t).toContain('Atrasadas')
    expect(t).toContain('Atrasado')
    expect(t).toContain('SAT-1311 de noviembre 2026 venció el 15 dic (borrador)')
    expect(t).toContain('12 DTE sin contabilizar')
    expect(t).toContain('Cerrado: octubre 2026')
    expect(t).toContain('Edwin Martínez')
    expect(t.indexOf('Empresa Uno, S.A.')).toBeLessThan(t.indexOf('Empresa Dos, S.A.'))
  })

  it('el detalle lista lo que falta, los folios y los formularios', async () => {
    await dibujar()
    const botones = [...div.querySelectorAll('button')].filter(b => b.textContent === 'Detalle')
    await clic(botones[0])
    const t = document.body.textContent ?? ''
    expect(t).toContain('Qué falta')
    expect(t).toContain('12 DTE de compras sin contabilizar')
    expect(t).toContain('Libro diario 2026: folio 245')
    expect(t).toContain('Venció hace 8 días hábiles')
  })

  it('el detalle muestra los folios autorizados y el cierre, y crea los to-dos de lo que falta', async () => {
    await dibujar()
    const botones = [...div.querySelectorAll('button')].filter(b => b.textContent === 'Detalle')
    await clic(botones[0])
    const t = document.body.textContent ?? ''
    expect(t).toContain('Libro de Compras y Servicios: quedan 20 de los autorizados hasta el 500')
    expect(t).toContain('Compras contabilizadas')
    expect(t).toContain('3 DTE sin contabilizar')
    expect(t).toContain('Mes cerrado en Lucía')
    // Los libros se imprimen después de cerrar: con el mes abierto no aparecen
    expect(t).not.toContain('Libros de compras y ventas impresos con folio')
    expect(cierre).toHaveBeenCalledWith('t1', 'emp1', expect.stringMatching(/^\d{4}-\d{2}$/))

    const crear = [...document.body.querySelectorAll('button')].find(b => b.textContent?.includes('Crear to-dos de lo que falta'))
    await clic(crear)
    expect(crearTodosDeCierre).toHaveBeenCalledWith('t1', 'emp1', expect.stringMatching(/^\d{4}-\d{2}$/))
    expect(cierre).toHaveBeenCalledTimes(2)
  })
})
