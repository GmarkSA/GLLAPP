import { describe, it, expect } from 'vitest'
// Las pantallas en crudo: `vite/client` ya declara las importaciones `?raw`.
import VENTAS  from './FacturaDetallePage.tsx?raw'
import COMPRAS from '../../compras/facturas/FacturaProveedorDetallePage.tsx?raw'
import API     from '../../../api/facturas.ts?raw'
import NOTAS   from '../../ventas/notas-credito/NotaCreditoDetallePage.tsx?raw'

/**
 * «En ventas no tengo el botón para actualizar el impuesto, como en compras.»
 *
 * El servicio existía —se puede reclasificar por API— pero la pantalla no
 * tenía por dónde: para mover un documento de local a exportación había que
 * anularlo y volver a emitirlo, desarmando contabilidad correcta para
 * corregir una etiqueta.
 *
 * Esto deja fijo que ventas tiene lo MISMO que compras, no una variante.
 */

describe('el botón de Clasificación SAT existe en ventas', () => {
  it('hay un botón que abre la clasificación', () => {
    expect(VENTAS).toContain('onClick={abrirClasificacion}')
    expect(VENTAS).toContain('Clasificación SAT')
  })

  /** Se puede aunque esté pagada: no cambia importes. */
  it('no depende de que el documento esté por pagar', () => {
    expect(VENTAS).toContain("{!isVoided && can('ventas:facturas:update') && (")
  })

  it('llama al endpoint de ventas, no al de compras', () => {
    expect(VENTAS).toContain('reclasificarSatInvoice(invoice.id, clasifTaxId)')
    expect(API).toContain('/clasificacion-sat')
  })

  it('tiene su modal con el selector de impuesto', () => {
    expect(VENTAS).toContain('title="Clasificación SAT del documento"')
    expect(VENTAS).toContain('okText="Reclasificar"')
    expect(VENTAS).toContain('okButtonProps={{ loading: clasificando, disabled: !clasifTaxId }}')
  })

  /** Solo impuestos de VENTA: ofrecer los de compra no tendría sentido. */
  it('ofrece impuestos de venta', () => {
    expect(VENTAS).toContain("t.applicability === 'sales' || t.applicability === 'both'")
  })

  /** Y los retenidos quedan fuera, igual que en compras. */
  it('excluye los impuestos de retención', () => {
    expect(VENTAS).toContain('!t.isWithholding')
  })

  /**
   * Lo propio de ventas: cuando la declaración clasifica el documento por sí
   * mismo, el libro cambia pero el 2237 no. Se dice.
   */
  it('enseña el aviso cuando el formulario no va a cambiar', () => {
    expect(VENTAS).toContain('updated.avisoClasificacionFija')
    expect(VENTAS).toContain('Impuesto actualizado, pero el formulario no cambia')
  })

  it('y el error del servidor se enseña, no se traga', () => {
    expect(VENTAS).toContain("getApiError(e, 'No se pudo reclasificar')")
  })
})

/**
 * Y que sea LO MISMO que compras, no una variante que se parezca.
 */
describe('ventas y compras hacen lo mismo', () => {
  const trozos = [
    'abrirClasificacion',
    'handleReclasificar',
    "okText=\"Reclasificar\"",
    '!t.isWithholding',
    'No se pudieron cargar los impuestos',
  ]

  it('comparten el mismo flujo', () => {
    for (const t of trozos) {
      expect(COMPRAS, `compras no tiene «${t}»`).toContain(t)
      expect(VENTAS,  `ventas no tiene «${t}»`).toContain(t)
    }
  })

  /** Las dos avisan de que no se editan importes. */
  it('las dos aclaran que no editan el documento', () => {
    expect(COMPRAS).toContain('Esto no edita la factura')
    expect(VENTAS).toContain('Esto no edita el documento')
  })
})

/**
 * Y la NOTA DE CRÉDITO tiene su propia pantalla de detalle: el botón de
 * facturas no le sirve. Sin él, una nota importada por DTE con el impuesto
 * que traía el XML no se podía mover de renglón sin anularla.
 */
describe('el botón también está en la nota de crédito', () => {
  it('hay un botón que abre la clasificación', () => {
    expect(NOTAS).toContain('onClick={abrirClasificacion}')
    expect(NOTAS).toContain('Clasificación SAT')
  })

  it('llama al mismo endpoint', () => {
    expect(NOTAS).toContain('reclasificarSatInvoice(nc.id, clasifTaxId)')
  })

  /** Se puede aunque esté emitida: no cambia importes. */
  it('no depende del estado, salvo anulada', () => {
    expect(NOTAS).toContain("nc.status !== 'voided'")
  })

  /** Ofrece impuestos de venta y deja fuera los de retención. */
  it('ofrece impuestos de venta', () => {
    expect(NOTAS).toContain("t.applicability === 'sales' || t.applicability === 'both'")
    expect(NOTAS).toContain('!t.isWithholding')
  })

  /**
   * Y dice que la póliza no se rehace desde aquí: la de una nota va al revés
   * que la de una venta, y rehacerla con el motor de facturas la invertiría.
   */
  it('avisa que la póliza se rehace con «Recalcular cuentas»', () => {
    expect(NOTAS).toContain('avisoRecalcularEnNotasCredito')
    expect(NOTAS).toContain('Recalcular cuentas')
  })
})
