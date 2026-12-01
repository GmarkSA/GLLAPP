import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import type { ContactoEspecifico, DetalleResult } from '../../api/integraciones'

/**
 * «Anticipos de Clientes no tiene integración.»
 *
 * El panel decía «Sin partidas abiertas» contra un saldo de Q 460,834.51: la
 * cuenta lleva la marca de clientes, así que se le pedía el aging de cuentas
 * por cobrar, y un anticipo no es una partida por cobrar de esa cuenta.
 *
 * Ahora una cuenta de contacto del lado contrario se explica con su propio
 * mayor, que sí sabe de quién es cada línea. Esto comprueba que el panel
 * muestra ese reparto, que suma el saldo, y que un saldo sin dueño se avisa
 * en vez de esconderse.
 */

const CONTACTOS: ContactoEspecifico = {
  asOf: '2026-01-31',
  lado: 'cliente',
  contactos: [
    { contactoId: 'c1', nombre: 'THE CONSCIOUS HOME, LLC', sinAuxiliar: false,
      movimientos: 3, debe: 6228, haber: 8984, saldo: 2756 },
    { contactoId: 'c2', nombre: 'NATURALEX TOTAL', sinAuxiliar: false,
      movimientos: 1, debe: 0, haber: 5000, saldo: 5000 },
  ],
  total: 7756,
  sinAuxiliar: 0,
}

const detalleCon = (especifico: ContactoEspecifico): DetalleResult => ({
  cuenta: { id: 'acc-214001', code: '214001', name: 'Anticipos de Clientes', balanceType: 'Pasivo' },
  integrationType: 'contacto',
  mes: 1, anio: 2026,
  firstDay: '2026-01-01', lastDay: '2026-01-31',
  saldoFinal: especifico.total,
  monthlyHistory: [],
  lineas: [],
  especifico,
})

describe('la integración de una cuenta de anticipos', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async (especifico: ContactoEspecifico) => {
    const { DetallePanel } = await import('./IntegracionesContablesPage')
    await act(async () => {
      root.render(<DetallePanel detalle={detalleCon(especifico)} mes={1} anio={2026} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 40)) })
  }

  const texto = () => document.body.textContent ?? ''

  it('muestra a cada cliente con su saldo, no «sin partidas abiertas»', async () => {
    await dibujar(CONTACTOS)
    expect(texto()).toContain('THE CONSCIOUS HOME, LLC')
    expect(texto()).toContain('NATURALEX TOTAL')
    expect(texto()).not.toContain('Sin partidas abiertas')
  })

  it('los saldos salen en positivo: es un pasivo', async () => {
    await dibujar(CONTACTOS)
    expect(texto()).toContain('2,756.00')
    expect(texto()).toContain('5,000.00')
    expect(texto()).not.toContain('-2,756.00')
  })

  it('y el total es la suma, que es el saldo de la cuenta', async () => {
    await dibujar(CONTACTOS)
    expect(texto()).toContain('7,756.00')
  })

  it('dice el título de esta integración, no el de cuentas por cobrar', async () => {
    await dibujar(CONTACTOS)
    expect(texto()).toContain('Saldo por Contacto')
    expect(texto()).not.toContain('Cuentas por Cobrar — Saldos al Corte')
  })

  /**
   * Un saldo que no se puede atribuir se avisa. Esconderlo es exactamente el
   * defecto que dejó Q 87,268.65 de apertura sin dueño durante meses.
   */
  describe('cuando parte del saldo no tiene cliente', () => {
    const CON_ANONIMO: ContactoEspecifico = {
      ...CONTACTOS,
      contactos: [
        ...CONTACTOS.contactos,
        { contactoId: null, nombre: '(sin auxiliar)', sinAuxiliar: true,
          movimientos: 1, debe: 0, haber: 700, saldo: 700 },
      ],
      total: 8456,
      sinAuxiliar: 700,
    }

    it('lo avisa con su monto', async () => {
      await dibujar(CON_ANONIMO)
      expect(texto()).toContain('700.00')
      expect(texto()).toContain('sin cliente asignado')
    })

    it('y dice cómo se corrige', async () => {
      await dibujar(CON_ANONIMO)
      expect(texto()).toContain('auxiliar')
    })

    it('pero lo sigue sumando: el total es el saldo de la cuenta', async () => {
      await dibujar(CON_ANONIMO)
      expect(texto()).toContain('8,456.00')
    })
  })

  describe('del lado de proveedores', () => {
    it('rotula la columna como Proveedor', async () => {
      await dibujar({
        ...CONTACTOS, lado: 'proveedor',
        contactos: [{ contactoId: 'v1', nombre: 'ALEJANDRO , TORUN ENGELBERG',
          sinAuxiliar: false, movimientos: 2, debe: 1000, haber: 0, saldo: 1000 }],
        total: 1000,
      })
      expect(texto()).toContain('Proveedor')
      expect(texto()).toContain('ALEJANDRO , TORUN ENGELBERG')
    })
  })
})
