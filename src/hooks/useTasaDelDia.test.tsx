import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { createElement, act } from 'react'

const getExchangeRateForDate = vi.fn()
vi.mock('../api/monedas', async (original) => ({
  ...(await original<typeof import('../api/monedas')>()),
  getExchangeRateForDate: (m: string, f: string) => getExchangeRateForDate(m, f),
}))

import { useTasaDelDia, type TasaDelDia } from './useTasaDelDia'

/**
 * La tasa del día de un cobro o un pago.
 *
 * El caso: se elige el 10, carga 7.70; se cambia al 11 y Banguat no tiene
 * tasa. La pantalla se quedaba con 7.70 y el pago del 11 se guardaba con la
 * tasa del 10. Ahora la tasa se borra al cambiar la fecha.
 */
let div: HTMLDivElement
let root: Root
const visto: { actual: TasaDelDia | null } = { actual: null }
const Sonda = (p: { moneda: string; fecha: string; activa: boolean }) => {
  visto.actual = useTasaDelDia(p.moneda, p.fecha, p.activa)
  return null
}
const montar = async (p: { moneda: string; fecha: string; activa: boolean }) => {
  await act(async () => { root.render(createElement(Sonda, p)) })
}
const promesaPendiente = () => {
  let resolver!: (v: unknown) => void
  const promesa = new Promise(r => { resolver = r })
  return { promesa, resolver }
}

beforeEach(() => {
  getExchangeRateForDate.mockReset()
  div = document.createElement('div')
  document.body.appendChild(div)
  root = createRoot(div)
})
afterEach(() => {
  act(() => { root.unmount() })
  div.remove()
})

describe('la tasa del día de un pago', () => {
  it('en quetzales es 1 y ya cuenta como cargada', async () => {
    await montar({ moneda: 'GTQ', fecha: '2026-02-10', activa: false })
    expect(visto.actual!.tasa).toBe(1)
    expect(visto.actual!.cargada).toBe(true)
    expect(getExchangeRateForDate).not.toHaveBeenCalled()
  })

  it('en dólares toma la oficial de Banguat', async () => {
    getExchangeRateForDate.mockResolvedValue({ officialRate: 7.7, rate: 0.13, effectiveDate: '2026-02-10', source: 'BANGUAT' })
    await montar({ moneda: 'USD', fecha: '2026-02-10', activa: true })
    expect(visto.actual!.tasa).toBe(7.7)
    expect(visto.actual!.cargada).toBe(true)
    expect(visto.actual!.meta?.source).toBe('BANGUAT')
  })

  it('al cambiar la fecha borra la anterior y, si no hay tasa, no queda cargada', async () => {
    getExchangeRateForDate.mockResolvedValueOnce({ officialRate: 7.7, rate: 0.13, effectiveDate: '2026-02-10', source: 'BANGUAT' })
    await montar({ moneda: 'USD', fecha: '2026-02-10', activa: true })
    expect(visto.actual!.tasa).toBe(7.7)

    getExchangeRateForDate.mockRejectedValueOnce(new Error('sin tasa'))
    await montar({ moneda: 'USD', fecha: '2026-02-11', activa: true })
    expect(visto.actual!.tasa).toBe(0)
    expect(visto.actual!.cargada).toBe(false)
    expect(visto.actual!.meta).toBeNull()
  })

  it('una respuesta que llega tarde, de otra fecha, se ignora', async () => {
    const lenta = promesaPendiente()
    getExchangeRateForDate.mockReturnValueOnce(lenta.promesa)
    await montar({ moneda: 'USD', fecha: '2026-02-10', activa: true })

    getExchangeRateForDate.mockResolvedValueOnce({ officialRate: 7.8, rate: 0.128, effectiveDate: '2026-02-11', source: 'BANGUAT' })
    await montar({ moneda: 'USD', fecha: '2026-02-11', activa: true })
    expect(visto.actual!.tasa).toBe(7.8)

    await act(async () => { lenta.resolver({ officialRate: 7.7, rate: 0.13, effectiveDate: '2026-02-10', source: 'BANGUAT' }) })
    expect(visto.actual!.tasa).toBe(7.8)
    expect(visto.actual!.meta?.effectiveDate).toBe('2026-02-11')
  })

  it('escrita a mano cuenta como cargada', async () => {
    getExchangeRateForDate.mockRejectedValueOnce(new Error('sin tasa'))
    await montar({ moneda: 'USD', fecha: '2026-02-11', activa: true })
    expect(visto.actual!.cargada).toBe(false)
    await act(async () => { visto.actual!.setTasa(7.75) })
    expect(visto.actual!.tasa).toBe(7.75)
    expect(visto.actual!.cargada).toBe(true)
  })
})
