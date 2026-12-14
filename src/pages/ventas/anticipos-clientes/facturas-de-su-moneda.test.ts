import { describe, it, expect } from 'vitest'
import { facturasDeSuMoneda } from './facturas-de-su-moneda'

describe('facturasDeSuMoneda', () => {
  const facturas = [
    { id: 'a', currency: 'USD' },
    { id: 'b', currency: 'GTQ' },
    { id: 'c', currency: null },
    { id: 'd', currency: 'usd' },
  ]

  it('un anticipo en dólares solo ve facturas en dólares', () => {
    const r = facturasDeSuMoneda({ currency: 'USD' }, facturas)
    expect(r.aplicables.map(f => f.id)).toEqual(['a', 'd'])
    expect(r.enOtraMoneda).toBe(2)
  })

  it('sin moneda cuenta como quetzales, en el anticipo y en la factura', () => {
    const r = facturasDeSuMoneda({}, facturas)
    expect(r.aplicables.map(f => f.id)).toEqual(['b', 'c'])
    expect(r.enOtraMoneda).toBe(2)
  })
})
