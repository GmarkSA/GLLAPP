import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import dayjs from 'dayjs'
import type { DashboardGraficasData } from '../../../api/reportes'

/**
 * La pestaña Gráficas del Dashboard, montada con datos de prueba: que dibuje las
 * tarjetas, que el rojo salga solo donde algo pide atención, que Ingresos y gastos
 * no traiga cifras fijas y que la tabla ordene al tocar el título.
 */
const opciones: Record<string, any> = {}
vi.mock('echarts-for-react', () => ({
  default: (p: { option: any }) => {
    const titulo = p.option?.series?.[0]?.name ?? 'chispa'
    opciones[titulo] = p.option
    return <div data-grafica={titulo} />
  },
}))

const HOY = dayjs().format('YYYY-MM-DD')
const dias = Array.from({ length: 900 }, (_, i) => {
  const fecha = dayjs(HOY).subtract(899 - i, 'day').format('YYYY-MM-DD')
  return { fecha, ventas: 1000, ingresos: 1000, gastos: i % 30 === 0 ? 40_000 : 700, cobros: 900, caja: 20_000 + i }
})
const DATOS: DashboardGraficasData = {
  periodo: { desde: `${HOY.slice(0, 4)}-01-01`, hasta: HOY }, comparacion: null, hoy: HOY, moneda: 'GTQ',
  dias,
  aging: { actual: { current: 30_000, days_1_30: 8_000, days_31_60: 2_000, days_61_90: 1_000, over_90: 5_000, total: 46_000 }, comparacion: 40_000 },
  gastosPorCuenta: [{ codigo: '6201', nombre: 'Sueldos', total: 120_000 }, { codigo: '6202', nombre: 'Alquiler', total: 60_000 }],
  clientes: [
    { clienteId: 'c1', nombre: 'Beta', facturado: 50_000, cobrado: 40_000, saldo: 10_000, vencido: 4_000, mas90: 0, diasCobro: 60, ultimoPago: HOY },
    { clienteId: 'c2', nombre: 'Alfa', facturado: 80_000, cobrado: 80_000, saldo: 0, vencido: 0, mas90: 0, diasCobro: 20, ultimoPago: HOY },
  ],
  embudo: { facturado: 100_000, cobrado: 80_000, depositado: 70_000 },
  presupuesto: { anio: Number(HOY.slice(0, 4)), nombre: null, meses: null, ingresosMes: Array(12).fill(30_000) },
}
const getDashboardGraficas = vi.fn(async (_p: unknown) => DATOS)
vi.mock('../../../api/reportes', () => ({ getDashboardGraficas: (p: unknown) => getDashboardGraficas(p) }))
vi.mock('../../../store/authStore', () => ({ useAuthStore: (f: (s: any) => any) => f({ user: { id: 'u1' } }) }))
vi.mock('../../../store/companyStore', () => ({ useCompanyStore: (f: (s: any) => any) => f({ activeCompany: { id: 'e1' } }) }))

const { default: GraficasDashboard } = await import('./GraficasDashboard')

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const montar = async () => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<GraficasDashboard />) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); for (const k of Object.keys(opciones)) delete opciones[k] })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('la pestaña Gráficas', () => {
  it('pide un solo rango para toda la página y dibuja indicadores y gráficas', async () => {
    await montar()
    expect(getDashboardGraficas).toHaveBeenCalledWith(expect.objectContaining({ fromDate: `${HOY.slice(0, 4)}-01-01`, toDate: HOY }))
    const texto = host.textContent ?? ''
    for (const t of ['Hoy', 'Ayer', 'Este mes', 'Mes pasado', 'Ventas', 'Por cobrar', 'Días promedio de cobro', 'Ingresos y gastos', 'Clientes con saldo']) {
      expect(texto).toContain(t)
    }
    expect(texto).toContain('Año a la fecha ·')
  })

  it('abre en Año a la fecha aunque antes se haya guardado otro rango', async () => {
    localStorage.setItem('lucia.dashboard-graficas.v1:u1:e1', JSON.stringify({ preset: 'd90' }))
    await montar()
    expect(getDashboardGraficas).toHaveBeenLastCalledWith(expect.objectContaining({ fromDate: `${HOY.slice(0, 4)}-01-01`, toDate: HOY }))
  })

  it('marca en rojo lo que pide atención', async () => {
    await montar()
    const texto = host.textContent ?? ''
    expect(texto).toContain('Más de 90 días: Q5.0K')
    expect(texto).toContain('Abajo de la meta del 15%')
    expect(texto).toContain('Gastos mayores que ingresos')
  })

  it('Ingresos y gastos no trae cifras fijas sobre las barras', async () => {
    await montar()
    const ig = opciones['Ingresos']
    expect(ig).toBeTruthy()
    for (const s of ig.series.filter((x: any) => x.type === 'bar')) expect(s.label?.show ?? false).toBe(false)
  })

  it('la tabla ordena al tocar el título y guarda la preferencia', async () => {
    await montar()
    const filas = () => [...host.querySelectorAll('tbody tr')].map(tr => tr.querySelector('td')?.textContent)
    expect(filas()).toEqual(['Alfa', 'Beta'])
    const th = [...host.querySelectorAll('th')].find(x => x.textContent?.startsWith('Cliente'))!
    await act(async () => { th.click() })
    expect(filas()).toEqual(['Alfa', 'Beta'])
    await act(async () => { th.click() })
    expect(filas()).toEqual(['Beta', 'Alfa'])
    expect(localStorage.getItem('lucia.dashboard-graficas.v1:u1:e1')).toContain('"nombre",-1')
  })
})
