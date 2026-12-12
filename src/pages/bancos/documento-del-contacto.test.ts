import { describe, it, expect } from 'vitest'
import { documentoDelContacto } from './documento-del-contacto'

/**
 * El número con el que el proveedor o el cliente conoce su factura.
 *
 * El papel que uno tiene en la mano trae la serie y el número del DTE, no el
 * correlativo de Lucía.
 */
describe('el documento del contacto', () => {
  describe('de dónde lo saca', () => {
    it('del DTE de una factura de venta (felNumero)', () => {
      const d = documentoDelContacto({
        invoiceNumber: 'FV-00016', felSerie: 'A4D12173', felNumero: '1117603952',
      })
      expect(d.serie).toBe('A4D12173')
      expect(d.numero).toBe('1117603952')
      expect(d.texto).toBe('A4D12173-1117603952')
      expect(d.hay).toBe(true)
    })

    /** Compras lo nombra distinto: felNumber, sin la «o». */
    it('del DTE de una factura de compra (felNumber)', () => {
      const d = documentoDelContacto({
        invoiceNumber: 'FP-00023', felSerie: '161C9DDF', felNumber: '2245806470',
      })
      expect(d.texto).toBe('161C9DDF-2245806470')
    })

    it('del número tecleado del proveedor cuando no hay DTE', () => {
      const d = documentoDelContacto({
        invoiceNumber: 'FP-00025', vendorInvoiceNumber: '4521',
      })
      expect(d.numero).toBe('4521')
      expect(d.serie).toBe('')
      expect(d.texto).toBe('4521')
      expect(d.hay).toBe(true)
    })

    it('el DTE manda sobre el número tecleado', () => {
      const d = documentoDelContacto({
        felSerie: 'A1B2', felNumber: '999', vendorInvoiceNumber: '4521',
      })
      expect(d.numero).toBe('999')
    })

    it('con serie pero sin número, muestra la serie', () => {
      expect(documentoDelContacto({ felSerie: 'A4D12173' }).texto).toBe('A4D12173')
    })
  })

  describe('cuando no hay nada, no inventa', () => {
    it('una factura sin DTE ni número de proveedor va vacía', () => {
      const d = documentoDelContacto({ invoiceNumber: 'FP-00026', vendorName: 'GMARK' })
      expect(d.hay).toBe(false)
      expect(d.texto).toBe('')
    })

    it('ni con nulos, vacíos o basura', () => {
      expect(documentoDelContacto(null).hay).toBe(false)
      expect(documentoDelContacto(undefined).hay).toBe(false)
      expect(documentoDelContacto({ felSerie: '', felNumero: '  ' }).hay).toBe(false)
      expect(documentoDelContacto({ felSerie: 'null', felNumero: 'undefined' }).hay).toBe(false)
    })
  })
})
