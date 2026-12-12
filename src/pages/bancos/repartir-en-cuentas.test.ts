import { describe, it, expect } from 'vitest'
import {
  estadoDelReparto, repartoEnQuetzales, importeDelMovimiento,
} from './repartir-en-cuentas'

/**
 * Repartir un movimiento del banco entre varias cuentas de mayor.
 *
 * La regla que manda: NO PUEDE PASARSE DEL MOVIMIENTO. Y para que la póliza
 * cierre, tampoco puede quedarse corto.
 *
 * El movimiento del caso: egreso de Q2,380.77, «PAGOS DE IMPUESTOS».
 */
const MOVIMIENTO = -2380.77

const parte = (accountId: string | null, monto: number | string) => ({ accountId, monto })

describe('repartir un movimiento entre cuentas', () => {
  it('el importe del movimiento no lleva signo', () => {
    expect(importeDelMovimiento(MOVIMIENTO)).toBe(2380.77)
    expect(importeDelMovimiento(2380.77)).toBe(2380.77)
  })

  describe('cuándo se puede guardar', () => {
    it('cuando las cuentas suman exactamente el movimiento', () => {
      const e = estadoDelReparto(
        [parte('a-1', 800), parte('a-2', 500), parte('a-3', 1080.77)], MOVIMIENTO)
      expect(e.asignado).toBeCloseTo(2380.77, 2)
      expect(e.pendiente).toBe(0)
      expect(e.completo).toBe(true)
      expect(e.motivo).toBeNull()
    })

    it('una sola cuenta por el total también vale', () => {
      expect(estadoDelReparto([parte('a-1', 2380.77)], MOVIMIENTO).completo).toBe(true)
    })
  })

  describe('LO QUE NO SE PERMITE', () => {
    /** La regla que pidió: no pasarse del débito del banco. */
    it('no se puede pasar del movimiento', () => {
      const e = estadoDelReparto([parte('a-1', 2000), parte('a-2', 500)], MOVIMIENTO)
      expect(e.sePaso).toBe(true)
      expect(e.completo).toBe(false)
      expect(e.pendiente).toBeCloseTo(-119.23, 2)
      expect(e.motivo).toContain('119.23')
    })

    it('ni por un centavo', () => {
      const e = estadoDelReparto([parte('a-1', 2380.78)], MOVIMIENTO)
      expect(e.sePaso).toBe(true)
      expect(e.completo).toBe(false)
    })

    /** Y quedarse corto tampoco: la póliza no cerraría. */
    it('tampoco se puede quedar corto', () => {
      const e = estadoDelReparto([parte('a-1', 800), parte('a-2', 500)], MOVIMIENTO)
      expect(e.completo).toBe(false)
      expect(e.pendiente).toBeCloseTo(1080.77, 2)
      expect(e.motivo).toContain('1080.77')
    })

    it('una línea con importe y sin cuenta detiene el guardado', () => {
      const e = estadoDelReparto([parte('a-1', 1300), parte(null, 1080.77)], MOVIMIENTO)
      expect(e.completo).toBe(false)
      expect(e.motivo).toContain('cuenta')
    })

    it('dos líneas a la misma cuenta, no', () => {
      const e = estadoDelReparto([parte('a-1', 1300), parte('a-1', 1080.77)], MOVIMIENTO)
      expect(e.completo).toBe(false)
      expect(e.motivo).toContain('misma cuenta')
    })

    it('un importe negativo, tampoco', () => {
      const e = estadoDelReparto([parte('a-1', 2500), parte('a-2', -119.23)], MOVIMIENTO)
      expect(e.completo).toBe(false)
      expect(e.motivo).toContain('negativo')
    })

    it('sin repartir nada, no se puede guardar', () => {
      expect(estadoDelReparto([], MOVIMIENTO).completo).toBe(false)
      expect(estadoDelReparto([parte('a-1', 0)], MOVIMIENTO).completo).toBe(false)
    })
  })

  describe('las líneas que van a la póliza', () => {
    it('en quetzales, un movimiento en quetzales no se convierte', () => {
      const ls = repartoEnQuetzales(
        [parte('a-1', 800), parte('a-2', 1580.77)], MOVIMIENTO, 1)
      expect(ls.map(l => l.montoGTQ)).toEqual([800, 1580.77])
    })

    it('las líneas vacías o sin cuenta no entran', () => {
      const ls = repartoEnQuetzales(
        [parte('a-1', 2380.77), parte(null, 0), parte('a-2', 0)], MOVIMIENTO, 1)
      expect(ls).toHaveLength(1)
    })

    /**
     * EL CENTAVO: convertir parte por parte puede sumar un centavo de más.
     * La última parte lo absorbe, para que las cuentas sumen exactamente lo
     * que el banco movió y la póliza no nazca descuadrada.
     */
    it('las partes en divisa suman exactamente el movimiento', () => {
      const TC = 7.66039
      const partes = [parte('a-1', 33.33), parte('a-2', 33.33), parte('a-3', 33.34)]
      const totalGTQ = Math.round(100 * TC * 100) / 100

      const ls = repartoEnQuetzales(partes, -100, TC)
      const suma = Math.round(ls.reduce((s, l) => s + l.montoGTQ, 0) * 100) / 100

      expect(suma).toBe(totalGTQ)
    })

    it('y el ajuste cae en la última, no reparte el error', () => {
      const TC = 7.66039
      const ls = repartoEnQuetzales(
        [parte('a-1', 33.33), parte('a-2', 33.33), parte('a-3', 33.34)], -100, TC)

      expect(ls[0].montoGTQ).toBeCloseTo(Math.round(33.33 * TC * 100) / 100, 2)
      expect(ls[1].montoGTQ).toBeCloseTo(Math.round(33.33 * TC * 100) / 100, 2)
    })

    it('guarda también el importe en la moneda del movimiento', () => {
      const ls = repartoEnQuetzales([parte('a-1', 100)], -100, 7.66039)
      expect(ls[0].monto).toBe(100)
      expect(ls[0].montoGTQ).toBeCloseTo(766.04, 2)
    })
  })
})
