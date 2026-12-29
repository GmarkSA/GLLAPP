import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Cumplimiento de clientes en Admin: seguimiento de formularios, calendario
 * tributario y asignación de formularios por empresa. Los datos son inventados.
 */
const PERSONAS = [
  { id: 'c', email: 'cg@gll.test', firstName: 'César', lastName: 'Gómez', enEquipo: true },
  { id: 'e', email: 'e@gll.test', firstName: 'Edwin', lastName: 'Martínez', enEquipo: true },
]

const PRESENTACION = {
  id: 'p1', periodo: '2026-12', etiquetaPeriodo: 'diciembre 2026', vence: '2027-01-15', estado: 'borrador',
  nombreEstado: 'Borrador', monto: null, numeroFormulario: null, numeroAcceso: null, fechaPresentacion: null,
  responsableId: 'e', historial: [], todoId: null, obligacionId: 'o1', tenantId: 't1', companyId: 'emp1',
  clienteNombre: 'Cliente Uno', empresaNombre: 'Empresa Uno, S.A.', formularioId: 'f1311', codigo: 'SAT-1311',
  formularioNombre: 'ISR mensual, régimen opcional simplificado', declaracion: 'isr', declaracionEstado: 'borrador',
  declaracionId: 'd1', alerta: 'por_vencer', diasHabiles: 3, siguientePaso: 'Preparar',
}

const FILA_CAL = {
  formularioId: 'f1311', codigo: 'SAT-1311', nombre: 'ISR mensual, régimen opcional simplificado', periodo: '2026-12',
  etiqueta: 'diciembre 2026', calculada: '2027-01-15', fecha: '2027-01-15', corregida: false, confirmada: false,
  confirmadoPor: null, confirmadoAt: null, nota: null, reglaConfirmada: false,
}

const FORMULARIOS = [
  { id: 'f2237', codigo: 'SAT-2237', nombre: 'IVA mensual, régimen general', periodicidad: 'mensual', reglaTipo: 'fin_mes_siguiente', reglaValor: null, reglaMes: null, confirmada: false, activo: true, declaracion: 'iva', notas: null, orden: 10 },
  { id: 'f1311', codigo: 'SAT-1311', nombre: 'ISR mensual', periodicidad: 'mensual', reglaTipo: 'dias_habiles', reglaValor: 10, reglaMes: null, confirmada: true, activo: true, declaracion: 'isr', notas: null, orden: 30 },
]

const api = vi.hoisted(() => ({
  listar: vi.fn(),
  cambiar: vi.fn(async () => ({})),
  confirmar: vi.fn(),
  guardar: vi.fn(async () => []),
}))

vi.mock('../../../api/opsEos', () => ({
  opsEosApi: { personas: vi.fn(async () => PERSONAS) },
}))

vi.mock('../../../api/formulariosSat', async (original) => {
  const real = await original<typeof import('../../../api/formulariosSat')>()
  return {
    ...real,
    formulariosSatApi: {
      catalogo: { listar: vi.fn(async () => FORMULARIOS), crear: vi.fn(), editar: vi.fn() },
      empresas: vi.fn(async () => [{
        tenantId: 't1', cliente: 'Cliente Uno',
        empresas: [{ companyId: 'emp1', nombre: 'Empresa Uno, S.A.', nit: '123', regimen: 'Régimen Opcional Simplificado', sugeridos: ['SAT-2237', 'SAT-1311'] }],
      }]),
      obligaciones: { listar: vi.fn(async () => []), guardar: api.guardar, editar: vi.fn() },
      calendario: {
        ver: vi.fn(async () => ({ mes: '2027-01', filas: [FILA_CAL], confirmados: 0, total: 1, feriados: [] })),
        confirmar: api.confirmar,
        confirmarMes: vi.fn(),
      },
      presentaciones: { listar: api.listar, cambiar: api.cambiar },
      config: { ver: vi.fn(async () => ({ responsableCalendarioId: null })), cambiar: vi.fn() },
    },
  }
})

import FormulariosPage from './FormulariosPage'
import CalendarioTributarioPage from './CalendarioTributarioPage'
import ObligacionesPage from './ObligacionesPage'
import { textoPlazo } from './comunes'
import { textoRegla } from '../../../api/formulariosSat'

const clic = async (el: Element | null | undefined) => {
  await act(async () => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('cumplimiento de clientes', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    api.listar.mockReset()
    api.listar.mockResolvedValue({
      mes: '2027-01', hoy: '2027-01-12',
      resumen: { total: 1, porEstado: { borrador: 1, confirmado: 0 }, vencidas: 0, porVencer: 1, sinResponsable: 0 },
      presentaciones: [PRESENTACION],
    })
    api.cambiar.mockClear()
    api.confirmar.mockReset()
    api.confirmar.mockResolvedValue({ mes: '2027-01', filas: [{ ...FILA_CAL, confirmada: true, confirmadoPor: 'e' }], confirmados: 1, total: 1, feriados: [] })
    api.guardar.mockClear()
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

  it('textos de plazo y de regla', () => {
    expect(textoPlazo('por_vencer', 3)).toBe('En 3 días hábiles')
    expect(textoPlazo('a_tiempo', 1)).toBe('En 1 día hábil')
    expect(textoPlazo('vencido', -2)).toBe('Venció hace 2 días hábiles')
    expect(textoPlazo('por_vencer', 0)).toBe('Vence hoy')
    expect(textoPlazo('cerrado', -5)).toBe('Listo')
    expect(textoRegla({ reglaTipo: 'dias_habiles', reglaValor: 10, reglaMes: null })).toBe('10 días hábiles después del cierre')
    expect(textoRegla({ reglaTipo: 'fecha_anual', reglaValor: 31, reglaMes: 3 })).toBe('31 de marzo del año siguiente')
  })

  it('el seguimiento muestra el formulario, su plazo y la declaración que ya está en Lucía', async () => {
    await dibujar('/admin/ops/formularios', <FormulariosPage />)
    const t = div.textContent ?? ''
    expect(t).toContain('Empresa Uno, S.A.')
    expect(t).toContain('SAT-1311')
    expect(t).toContain('diciembre 2026')
    expect(t).toContain('En 3 días hábiles')
    expect(t).toContain('Declaración en borrador')
    expect(t).toContain('Por vencer')
  })

  it('el detalle pide número de formulario y de acceso para confirmar', async () => {
    await dibujar('/admin/ops/formularios', <FormulariosPage />)
    const boton = [...div.querySelectorAll('button')].find(b => b.textContent === 'Detalle')
    await clic(boton)
    const t = document.body.textContent ?? ''
    expect(t).toContain('Número de formulario')
    expect(t).toContain('Número de acceso')
    expect(t).toContain('Siguiente paso: preparar')
  })

  it('el calendario deja confirmar una fecha', async () => {
    await dibujar('/admin/ops/calendario-tributario', <CalendarioTributarioPage />)
    expect(div.textContent).toContain('1 de 1 fechas por confirmar')
    expect(div.textContent).toContain('La regla de este formulario todavía no está confirmada')
    expect(div.textContent).toContain('1 regla de vencimiento sin confirmar')
    const boton = [...div.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Confirmar')
    await clic(boton)
    expect(api.confirmar).toHaveBeenCalledWith({ formularioId: 'f1311', periodo: '2026-12', fecha: '2027-01-15', nota: undefined })
    expect(div.textContent).toContain('Confirmada por Edwin Martínez')
  })

  it('asignar formularios: usar los sugeridos y guardar', async () => {
    await dibujar('/admin/ops/obligaciones', <ObligacionesPage />)
    expect(div.textContent).toContain('Empresa Uno, S.A.')
    expect(div.textContent).toContain('Régimen Opcional Simplificado')
    await clic([...div.querySelectorAll('button')].find(b => b.textContent === 'Usar sugeridos'))
    await clic([...div.querySelectorAll('button')].find(b => b.textContent === 'Guardar'))
    expect(api.guardar).toHaveBeenCalledWith({ tenantId: 't1', companyId: 'emp1', formularioIds: ['f2237', 'f1311'], responsableId: null })
  })
})
