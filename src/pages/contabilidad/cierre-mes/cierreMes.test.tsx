import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * Contabilidad › Cierre de mes: lo que falta, cerrar el mes cuando todo está
 * listo, libros del mes y folios autorizados. Los datos son inventados.
 */
const ver = vi.hoisted(() => vi.fn())
const listar = vi.hoisted(() => vi.fn())
const bloquear = vi.hoisted(() => vi.fn())

vi.mock('../../../api/cierreMes', async (original) => {
  const real = await original<typeof import('../../../api/cierreMes')>()
  return {
    ...real,
    cierreMesApi: { ver },
    librosApi: { listar, agregar: vi.fn(), editar: vi.fn(), quitar: vi.fn(), folioDelMes: vi.fn(), registrarImpresion: vi.fn() },
  }
})
vi.mock('../../../api/bloqueo-contable', () => ({ bloquear }))
vi.mock('../../../components/ui', async (original) => {
  const real = await original<typeof import('../../../components/ui')>()
  return { ...real, confirmarAccion: vi.fn(async () => true) }
})

import CierreMesPage from './CierreMesPage'
import { mesAnterior, mesLargo, textoAlertaFolios } from './cierre'
import { avisoDeFolios } from '../../reportes/useFoliosDelLibro'

const paso = (clave: string, titulo: string, falta: string[], antesDeCerrar = true) =>
  ({ clave, titulo, listo: falta.length === 0, antesDeCerrar, falta })

const libros = (impreso = false) => [
  { tipo: 'libro-compras', nombre: 'Libro de Compras y Servicios', folioDesde: impreso ? 13 : null, folioHasta: impreso ? 22 : null, paginas: impreso ? 10 : null, generadoEn: null },
  { tipo: 'libro-ventas', nombre: 'Libro de Ventas y Servicios', folioDesde: null, folioHasta: null, paginas: null, generadoEn: null },
]

const PENDIENTE = {
  mes: '2026-11', inicio: '2026-11-01', fin: '2026-11-30', cerrado: false, listoParaCerrar: false,
  pasos: [
    paso('compras', 'Compras contabilizadas', ['3 DTE sin contabilizar']),
    paso('ventas', 'Ventas contabilizadas', []),
    paso('partidas', 'Partidas registradas', []),
    paso('bancos', 'Bancos conciliados', ['Ahorro G&T sin conciliar']),
    paso('cierre', 'Mes cerrado en Lucía', ['Falta cerrar el mes'], false),
    paso('libros', 'Libros de compras y ventas impresos con folio', ['Falta imprimir'], false),
  ],
  libros: libros(),
}

const LISTO = {
  ...PENDIENTE,
  listoParaCerrar: true,
  pasos: PENDIENTE.pasos.map(p => (p.antesDeCerrar ? { ...p, listo: true, falta: [] } : p)),
}

const clic = async (el: Element | null | undefined) => {
  await act(async () => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('cierre de mes', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ver.mockReset()
    listar.mockReset()
    bloquear.mockReset()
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
        <MemoryRouter initialEntries={['/contabilidad/cierre-mes']}>
          <Routes><Route path="/contabilidad/cierre-mes" element={<CierreMesPage />} /></Routes>
        </MemoryRouter>,
      )
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }

  const boton = (texto: string) => [...div.querySelectorAll('button')].find(b => b.textContent?.trim() === texto) as HTMLButtonElement | undefined

  it('textos de meses y avisos', () => {
    expect(mesLargo('2026-11')).toBe('noviembre 2026')
    expect(mesAnterior('2027-01')).toBe('2026-12')
    expect(textoAlertaFolios({ restantes: 0, alerta: { nivel: 'rojo', mesesQueAlcanzan: 0 } })).toContain('Ya no quedan folios')
    expect(textoAlertaFolios({ restantes: 20, alerta: { nivel: 'amarillo', mesesQueAlcanzan: 1 } })).toBe('Quedan 20 folios, alcanzan para un mes más.')
    expect(textoAlertaFolios({ restantes: 200, alerta: { nivel: null, mesesQueAlcanzan: 16 } })).toBeNull()
    expect(avisoDeFolios({ folioDesde: 1, folioHasta: 12, yaGenerado: true, alcanza: true, conflicto: null, nombre: 'x' })?.texto)
      .toBe('Este mes ya se imprimió en los folios 1 al 12: se reimprime con los mismos.')
    expect(avisoDeFolios({ folioDesde: 23, folioHasta: 31, yaGenerado: false, alcanza: false, conflicto: null, nombre: 'x' })?.tipo).toBe('error')
  })

  it('muestra lo que falta y no deja cerrar hasta que todo esté listo', async () => {
    ver.mockResolvedValue(PENDIENTE)
    await dibujar()
    const t = div.textContent ?? ''
    expect(t).toContain('Antes de cerrar noviembre 2026')
    expect(t).toContain('3 DTE sin contabilizar')
    expect(t).toContain('Ahorro G&T sin conciliar')
    expect(t).toContain('Se puede cerrar cuando todo lo de arriba esté listo.')
    expect(boton('Cerrar el mes')?.disabled).toBe(true)
    expect(ver).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}$/))
  })

  it('cierra el mes con el bloqueo de todos los módulos', async () => {
    ver.mockResolvedValue(LISTO)
    bloquear.mockResolvedValue({})
    await dibujar()
    const cerrar = boton('Cerrar el mes')
    expect(cerrar?.disabled).toBe(false)
    ver.mockResolvedValue({ ...LISTO, cerrado: true, pasos: LISTO.pasos.map(p => (p.clave === 'cierre' ? { ...p, listo: true, falta: [] } : p)), libros: libros(true) })
    await clic(cerrar)
    expect(bloquear).toHaveBeenCalledWith({ modulo: 'TODOS', periodoInicio: '2026-11-01', periodoFin: '2026-11-30', motivo: 'Cierre de noviembre 2026' })
    const t = div.textContent ?? ''
    expect(t).toContain('noviembre 2026 ya está cerrado')
    expect(t).toContain('Impreso en los folios 13 al 22')
  })

  it('los libros autorizados muestran cuántos folios quedan', async () => {
    ver.mockResolvedValue(PENDIENTE)
    listar.mockResolvedValue({
      libros: [{
        tipo: 'libro-compras', nombre: 'Libro de Compras y Servicios',
        rangos: [{ id: 1, folioDesde: 1, folioHasta: 500, fechaHabilitacion: '2026-01-15' }],
        ultimoFolio: 480, siguienteFolio: 481, restantes: 20, promedioPorMes: 12,
        alerta: { nivel: 'amarillo', mesesQueAlcanzan: 1 }, ultimoMesImpreso: '2026-11', meses: [],
      }],
    })
    await dibujar()
    const pestana = [...div.querySelectorAll('[role="tab"]')].find(x => x.textContent === 'Libros autorizados')
    await clic(pestana)
    const t = div.textContent ?? ''
    expect(t).toContain('Siguiente folio481')
    expect(t).toContain('Quedan 20 folios, alcanzan para un mes más.')
    expect(t).toContain('15/01/2026')
  })
})
