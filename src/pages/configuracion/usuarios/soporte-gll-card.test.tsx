import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'

/**
 * «Permitir soporte de GLL» en la cuenta del cliente: el administrador lo
 * cambia en el plan Pro y en el plan máximo; en los demás planes se ve
 * encendido y fijo, y GLL dentro de la cuenta no lo puede cambiar.
 */
let estado = { plan: 'professional', puedeControlar: true, permitido: true }
const cambiar = vi.fn(async (permitir: boolean) => ({ ...estado, permitido: permitir }))

vi.mock('../../../api/soporteGll', async (importOriginal) => {
  const real = await importOriginal<any>()
  return {
    ...real,
    soporteGllApi: { ...real.soporteGllApi, estado: vi.fn(async () => estado), cambiar: (p: boolean) => cambiar(p) },
  }
})

import SoporteGllCard from './SoporteGllCard'

describe('interruptor de soporte de GLL', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    sessionStorage.clear()
    cambiar.mockClear()
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    sessionStorage.clear()
  })

  const dibujar = async () => {
    await act(async () => { root.render(<SoporteGllCard />) })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  }
  const interruptor = () => div.querySelector('button[role="switch"]') as HTMLButtonElement

  it('en Pro el administrador lo apaga', async () => {
    estado = { plan: 'professional', puedeControlar: true, permitido: true }
    await dibujar()
    expect(interruptor().disabled).toBe(false)
    await act(async () => { interruptor().click() })
    expect(cambiar).toHaveBeenCalledWith(false)
  })

  it('en un plan sin interruptor se ve encendido y fijo', async () => {
    estado = { plan: 'basic', puedeControlar: false, permitido: true }
    await dibujar()
    expect(interruptor().disabled).toBe(true)
    expect(interruptor().getAttribute('aria-checked')).toBe('true')
    expect(div.textContent).toContain('plan Pro o en el plan máximo')
  })

  it('GLL dentro de la cuenta no lo puede cambiar', async () => {
    estado = { plan: 'enterprise', puedeControlar: true, permitido: true }
    sessionStorage.setItem('impersonationToken', 't')
    await dibujar()
    expect(interruptor().disabled).toBe(true)
    expect(div.textContent).toContain('Solo un administrador de la empresa')
  })
})
