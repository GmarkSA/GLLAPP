import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Visión (V/TO) del EOS: se lee en una hoja con Visión a la izquierda y
 * Tracción a la derecha; los rocks e issues salen de sus pantallas; solo un
 * Super Admin la edita, y el contenido del plan llega del backend al editor
 * sin guardarse solo. Los datos son inventados.
 */
const VACIA = {
  valores: [], enfoque: { proposito: '', nicho: '' }, meta10: { fecha: null, texto: '' },
  marketing: { mercado: '', diferenciadores: [], proceso: '', garantia: '' },
  tresAnios: { fecha: null, ingresos: '', ganancia: '', medibles: [], comoSeVe: [] },
  unAnio: { fecha: null, ingresos: '', ganancia: '', medibles: [], metas: [] },
}
const LLENA = {
  ...VACIA,
  valores: [{ nombre: 'Valor de ejemplo', descripcion: 'Así se ve' }],
  tresAnios: { fecha: '2029-12-31', ingresos: 'Q1', ganancia: '', medibles: ['Medible a 3 años'], comoSeVe: ['Así se ve en 3 años'] },
  unAnio: { fecha: '2027-12-31', ingresos: 'Q2', ganancia: '', medibles: [], metas: ['Meta del año de ejemplo'] },
}
const ROCK = (id: string, trimestre: string, estado: string) => ({
  id, titulo: `Rock ${id}`, descripcion: null, responsables: [], posicion: 1, origenRef: null, creadoPor: null,
  createdAt: '', updatedAt: '', trimestre, fechaLimite: null, estado, completadoAt: null,
})

const rocksListar = vi.fn()
const ver = vi.fn()
const guardar = vi.fn()
const plantillas = vi.fn(async () => [{ clave: 'p', titulo: 'Plan de prueba', vision: LLENA }])

vi.mock('../../../api/opsEos', () => ({
  opsEosApi: {
    vision: { ver: () => ver(), guardar: (v: unknown) => guardar(v), plantillas: () => plantillas() },
    rocks: { listar: () => rocksListar() },
    issues: { listar: vi.fn(async () => [{ id: 'i', titulo: 'Issue corto', plazo: 'corto', estado: 'abierto' }]) },
  },
}))

import { useAuthStore } from '../../../store/authStore'
import VisionPage, { aFormulario, deFormulario, rocksAbiertos } from './VisionPage'

describe('Visión (V/TO)', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ver.mockReset(); guardar.mockReset(); plantillas.mockClear()
    rocksListar.mockReset()
    rocksListar.mockResolvedValue([ROCK('b', 'Q2-2027', 'en_camino'), ROCK('a', 'Q1-2027', 'fuera_de_camino'), ROCK('c', 'Q1-2027', 'hecha')])
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    useAuthStore.setState({ user: null } as any)
  })

  const esperar = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })
  const dibujar = async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/admin/ops/vision']}>
          <Routes><Route path="/admin/ops/vision" element={<VisionPage />} /></Routes>
        </MemoryRouter>,
      )
    })
    await esperar()
  }
  const boton = (texto: string) =>
    [...document.body.querySelectorAll('button')].find(b => b.textContent?.includes(texto)) as HTMLButtonElement | undefined

  it('formulario y visión van y vuelven sin perder nada', () => {
    expect(deFormulario(aFormulario(LLENA as any))).toEqual(LLENA)
    expect(deFormulario({ tresMedibles: ' uno \n\n dos ', valores: [{ nombre: ' ', descripcion: '' }] }).tresAnios.medibles).toEqual(['uno', 'dos'])
  })

  it('los rocks abiertos van del trimestre más cercano al más lejano, sin los cerrados', () => {
    expect(rocksAbiertos([ROCK('b', 'Q2-2027', 'en_camino'), ROCK('a', 'Q1-2027', 'en_camino'), ROCK('c', 'Q1-2027', 'hecha')] as any).map(r => r.id))
      .toEqual(['a', 'b'])
  })

  it('se lee como hoja V/TO, con los rocks e issues de sus pantallas', async () => {
    ver.mockResolvedValue({ vision: LLENA, vacia: false, actualizadoAt: '2026-12-23T06:00:00Z', actualizadoPor: 'César Gómez' })
    await dibujar()
    const t = div.textContent ?? ''
    for (const s of ['Valores centrales', 'Enfoque central', 'Meta a 10 años', 'Estrategia de marketing', 'Imagen a 3 años', 'Plan a 1 año', 'Rocks abiertos', 'Issues de largo plazo']) {
      expect(t).toContain(s)
    }
    expect(t).toContain('Valor de ejemplo')
    expect(t).toContain('Meta del año de ejemplo')
    expect(t).toContain('Rock a')
    expect(t).not.toContain('Rock c')
    expect(t).toContain('Hay 1 abiertos en Issues')
    expect(t).toContain('por César Gómez')
    expect(boton('Editar')).toBeUndefined()
  })

  it('vacía, el staff ve que la escribe un Super Admin y no puede editar', async () => {
    ver.mockResolvedValue({ vision: VACIA, vacia: true, actualizadoAt: null, actualizadoPor: null })
    await dibujar()
    expect(div.textContent).toContain('Un Super Admin la puede escribir')
    expect(boton('Llenar con el Plan 2027')).toBeUndefined()
  })

  it('el Super Admin la llena con el plan, la revisa y solo se guarda al presionar Guardar', async () => {
    useAuthStore.setState({ user: { id: 'c', isSuperAdmin: true } } as any)
    ver.mockResolvedValue({ vision: VACIA, vacia: true, actualizadoAt: null, actualizadoPor: null })
    guardar.mockImplementation(async (v: unknown) => ({ vision: v, vacia: false, actualizadoAt: null, actualizadoPor: null }))
    await dibujar()

    await act(async () => { boton('Llenar con el Plan 2027')!.click() })
    await esperar()
    expect(div.textContent).toContain('Lleno con «Plan de prueba»')
    expect(guardar).not.toHaveBeenCalled()

    await act(async () => { boton('Guardar')!.click() })
    await esperar()
    expect(guardar).toHaveBeenCalledWith(LLENA)
    expect(div.textContent).toContain('Meta del año de ejemplo')
  })

  it('si los rocks no cargan, lo dice en vez de decir que no hay', async () => {
    rocksListar.mockRejectedValue(new Error('red'))
    ver.mockResolvedValue({ vision: LLENA, vacia: false, actualizadoAt: null, actualizadoPor: null })
    await dibujar()
    expect(div.textContent).toContain('No se pudieron cargar los rocks')
    expect(div.textContent).not.toContain('No hay rocks abiertos')
  })

  it('una sección con solo la fecha o la ganancia se muestra, no queda como vacía', async () => {
    ver.mockResolvedValue({
      vision: { ...VACIA, valores: [{ nombre: 'x', descripcion: '' }], unAnio: { ...VACIA.unAnio, ganancia: 'Q99 de ganancia' } },
      vacia: false, actualizadoAt: null, actualizadoPor: null,
    })
    await dibujar()
    expect(div.textContent).toContain('Q99 de ganancia')
  })

  it('llenar con el plan sobre una visión que se está editando reemplaza lo del editor', async () => {
    useAuthStore.setState({ user: { id: 'c', isSuperAdmin: true } } as any)
    const OTRA = { ...VACIA, valores: [{ nombre: 'Valor viejo', descripcion: '' }] }
    ver.mockResolvedValue({ vision: OTRA, vacia: false, actualizadoAt: null, actualizadoPor: null })
    guardar.mockImplementation(async (v: unknown) => ({ vision: v, vacia: false, actualizadoAt: null, actualizadoPor: null }))
    await dibujar()

    await act(async () => { boton('Editar')!.click() })
    await esperar()
    await act(async () => { boton('Llenar con el Plan 2027')!.click() })
    await esperar()
    await act(async () => { boton('Poner en el editor')!.click() })
    await esperar()
    await act(async () => { boton('Guardar')!.click() })
    await esperar()
    expect(guardar).toHaveBeenCalledWith(LLENA)
  })
})
