import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

/**
 * El botón de eliminar un anticipo anulado.
 *
 * Un anticipo anulado se queda tachado en la lista. Está bien cuando la
 * anulación salió limpia, pero al que nunca debió existir —el creado por
 * equivocación, o el que quedó a medias porque su reverso falló— no había
 * forma de quitarlo sin entrar a la base de datos. Fue el caso de ANP-00001
 * en LUUM: Q825.72 contados dos veces en el banco.
 *
 * Lo que se vigila: que el botón salga SOLO en los anulados —un anticipo
 * abierto o aplicado tiene vida contable— y que avise de lo que arrastra
 * antes de borrar.
 */

const ANULADO = {
  id: 'adv-1', advanceNumber: 'ANP-00001', vendorName: 'COMPAÑÍA PROMOTORA DE SERVICIOS, S.A.',
  advanceDate: '2026-01-29', amount: 825.72, balance: 0, currency: 'GTQ',
  exchangeRate: 1, amountGTQ: 825.72, status: 'voided',
}

const ABIERTO = { ...ANULADO, id: 'adv-2', advanceNumber: 'ANP-00002', status: 'open', balance: 500 }
const APLICADO = { ...ANULADO, id: 'adv-3', advanceNumber: 'ANP-00003', status: 'applied' }

const getVendorAdvances = vi.fn(async (_params?: any) => ({ data: [ANULADO], total: 1 }))
const removeVendorAdvance = vi.fn(async (_id: string) => ({
  eliminado: 'ANP-00001', polizas: 2, movimientosLiberados: 1,
}))

vi.mock('../../../api/compras', async (original) => ({
  ...(await original<any>()),
  getVendorAdvances: (p?: any) => getVendorAdvances(p),
  removeVendorAdvance: (id: string) => removeVendorAdvance(id),
  voidVendorAdvance: vi.fn(),
  unvoidVendorAdvance: vi.fn(),
  getVendorAdvanceJournals: vi.fn(async () => []),
}))

vi.mock('../../../api/contactos', async (original) => ({
  ...(await original<any>()),
  getVendors: vi.fn(async () => ({ data: [] })),
}))

vi.mock('../../../auth/can', () => ({ useCan: () => () => true }))

describe('eliminar un anticipo desde la pantalla', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getVendorAdvances.mockClear()
    removeVendorAdvance.mockClear()
    getVendorAdvances.mockResolvedValue({ data: [ANULADO], total: 1 } as any)
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async () => {
    const { default: Pagina } = await import('./AnticiposProveedorPage')
    await act(async () => { root.render(<MemoryRouter><Pagina /></MemoryRouter>) })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })
  }

  const texto = () => document.body.textContent ?? ''

  /** El de eliminar es el único botón de la fila con el icono de papelera. */
  const botonEliminar = () =>
    [...document.body.querySelectorAll<HTMLButtonElement>('tbody button')]
      .find(b => b.querySelector('.anticon-delete'))

  it('el anticipo anulado ofrece eliminarlo', async () => {
    await dibujar()
    expect(texto()).toContain('ANP-00001')
    expect(botonEliminar(), 'no está el botón de eliminar').toBeTruthy()
  })

  /**
   * Antes de borrar, se dice qué se lleva por delante: no es solo la fila.
   */
  it('avisa de las pólizas y de que no se puede deshacer', async () => {
    await dibujar()
    await act(async () => { botonEliminar()!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })

    expect(texto()).toContain('pólizas contables')
    expect(texto()).toContain('no se puede deshacer')
  })

  it('al confirmar, lo elimina y dice qué se fue con él', async () => {
    await dibujar()
    await act(async () => { botonEliminar()!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })

    const confirmar = [...document.body.querySelectorAll<HTMLButtonElement>('.ant-popconfirm button')]
      .find(b => (b.textContent ?? '').trim() === 'Eliminar')
    expect(confirmar, 'el aviso no ofrece eliminar').toBeTruthy()
    await act(async () => { confirmar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 200)) })

    expect(removeVendorAdvance).toHaveBeenCalledWith('adv-1')
    // El mensaje nombra lo que el contador va a tener que ir a buscar.
    expect(texto()).toContain('2 póliza(s) eliminada(s)')
    expect(texto()).toContain('1 movimiento(s) de banco de vuelta a pendiente')
  })

  /**
   * Un anticipo con vida contable no se borra: primero se anula. Si el botón
   * apareciera ahí, bastaría un clic para descuadrar la cartera.
   */
  describe('los que no se pueden borrar', () => {
    for (const [etiqueta, anticipo] of [
      ['abierto',  ABIERTO],
      ['aplicado', APLICADO],
    ] as const) {
      it(`un anticipo ${etiqueta} no muestra el botón`, async () => {
        getVendorAdvances.mockResolvedValue({ data: [anticipo], total: 1 } as any)
        await dibujar()
        expect(texto()).toContain(anticipo.advanceNumber)
        expect(botonEliminar()).toBeUndefined()
      })
    }
  })
})
