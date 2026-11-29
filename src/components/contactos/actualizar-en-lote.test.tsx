import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'

/**
 * Actualizar contactos en lote.
 *
 * Lo que de verdad hay que proteger aquí es QUÉ se manda: el servidor deja
 * como estaba toda columna que no reciba, así que un campo que se cuele —o
 * uno que se pierda— cambia cuarenta fichas a la vez. Tres cosas:
 *
 *  · solo van los campos elegidos, y nada más;
 *  · «No cambiar» no es un valor: no se manda;
 *  · un lote sin cambios no sale a la red.
 */

type Resultado = { actualizados: number; errores: string[] }

const actualizarProveedoresEnLote =
  vi.fn(async (_ids: string[], _cambios: any): Promise<Resultado> => ({ actualizados: 0, errores: [] }))
const actualizarClientesEnLote =
  vi.fn(async (_ids: string[], _cambios: any): Promise<Resultado> => ({ actualizados: 0, errores: [] }))

vi.mock('../../api/contactos', async (original) => ({
  ...(await original<any>()),
  actualizarProveedoresEnLote: (ids: string[], c: any) => actualizarProveedoresEnLote(ids, c),
  actualizarClientesEnLote:    (ids: string[], c: any) => actualizarClientesEnLote(ids, c),
}))

vi.mock('../../api/impuestos', async (original) => ({
  ...(await original<any>()),
  getTaxes: vi.fn(async () => ([
    { id: 'tax-iva12', name: 'IVA 12%', rate: 12, isActive: true,
      isWithholding: false, applicability: 'both', subtype: 'standard' },
  ])),
}))

/**
 * El selector de cuentas consulta el catálogo; aquí solo interesa el valor que
 * entrega, así que se reemplaza por un `<select>` llano.
 */
vi.mock('../AccountSelect', () => ({
  __esModule: true,
  default: ({ value, onChange, placeholder }: any) => (
    <select
      data-cuenta={placeholder}
      value={value ?? ''}
      onChange={e => onChange?.(e.target.value || undefined)}
    >
      <option value="">{placeholder}</option>
      <option value="acc-nueva">Cuenta nueva</option>
      <option value="acc-otra">Otra cuenta</option>
    </select>
  ),
}))

const IDS = ['ven-1', 'ven-2', 'ven-3']

describe('actualizar contactos en lote', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    actualizarProveedoresEnLote.mockClear()
    actualizarClientesEnLote.mockClear()
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async (
    tipo: 'clientes' | 'proveedores' = 'proveedores',
    ids: string[] = IDS,
  ) => {
    const { default: Lote } = await import('./ActualizarContactosEnLote')
    await act(async () => {
      root.render(<Lote tipo={tipo} ids={ids} onHecho={() => {}} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  }

  const boton = () =>
    [...document.body.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').includes('Actualizar en lote'))!

  const abrir = async () => {
    await act(async () => { boton().click() })
    await act(async () => { await new Promise(r => setTimeout(r, 60)) })
  }

  const aplicar = async () => {
    const ok = [...document.body.querySelectorAll('button')]
      .find(b => (b.textContent ?? '').trim() === 'Aplicar')!
    await act(async () => { ok.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 60)) })
  }

  const elegirCuenta = async (cual: number, valor: string) => {
    const selects = [...document.body.querySelectorAll('select[data-cuenta]')]
    const el = selects[cual] as HTMLSelectElement
    await act(async () => {
      el.value = valor
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  it('sin nada marcado el botón no se puede usar', async () => {
    await dibujar('proveedores', [])
    expect(boton().disabled).toBe(true)
  })

  it('dice cuántos va a cambiar', async () => {
    await dibujar()
    expect(boton().textContent).toContain('(3)')
  })

  /** El punto de todo: lo que no se elige no se manda. */
  it('manda solo el campo elegido, con los ids marcados', async () => {
    await dibujar()
    await abrir()
    await elegirCuenta(1, 'acc-nueva')   // la segunda: cuenta de gastos
    await aplicar()

    expect(actualizarProveedoresEnLote).toHaveBeenCalledTimes(1)
    const [ids, cambios] = actualizarProveedoresEnLote.mock.calls[0] as any[]
    expect(ids).toEqual(IDS)
    expect(cambios).toEqual({ contrapartidaId: 'acc-nueva' })
  })

  it('y los dos campos cuando se eligen los dos', async () => {
    await dibujar()
    await abrir()
    await elegirCuenta(0, 'acc-otra')
    await elegirCuenta(1, 'acc-nueva')
    await aplicar()

    const [, cambios] = actualizarProveedoresEnLote.mock.calls[0] as any[]
    expect(cambios).toEqual({ cuentaId: 'acc-otra', contrapartidaId: 'acc-nueva' })
  })

  it('un lote sin cambios no sale a la red', async () => {
    await dibujar()
    await abrir()
    await aplicar()
    expect(actualizarProveedoresEnLote).not.toHaveBeenCalled()
  })

  /** Y el lado de clientes usa su propio endpoint, no el de proveedores. */
  it('clientes van por el endpoint de clientes', async () => {
    await dibujar('clientes', ['cus-1'])
    await abrir()
    await elegirCuenta(0, 'acc-nueva')
    await aplicar()

    expect(actualizarClientesEnLote).toHaveBeenCalledWith(['cus-1'], { cuentaId: 'acc-nueva' })
    expect(actualizarProveedoresEnLote).not.toHaveBeenCalled()
  })

  /**
   * Un lote a medias se dice. Dejarlo en silencio haría creer que los
   * cuarenta quedaron con la cuenta nueva.
   */
  it('cuando alguno falla, lo enumera y no cierra', async () => {
    actualizarProveedoresEnLote.mockResolvedValue({
      actualizados: 2,
      errores: ['PATSY SOCIEDAD ANONIMA: la cuenta no existe en esta empresa'],
    } as any)

    await dibujar()
    await abrir()
    await elegirCuenta(0, 'acc-nueva')
    await aplicar()

    const texto = document.body.textContent ?? ''
    expect(texto).toContain('1 sin actualizar')
    expect(texto).toContain('PATSY SOCIEDAD ANONIMA')
  })
})
