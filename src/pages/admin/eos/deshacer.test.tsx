import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { message } from 'antd'
import { useBorradoConDeshacer } from './deshacer'
import { claveTrimestre } from './RocksPage'

vi.mock('../../../api/opsEos', () => ({ opsEosApi: {} }))

describe('deshacer en el EOS', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('al salir de la pantalla se manda el borrado y se quita su aviso', async () => {
    const destruir = vi.spyOn(message, 'destroy')
    const ejecutar = vi.fn(async () => undefined)
    let borrar: ReturnType<typeof useBorradoConDeshacer> | null = null
    function Prueba() { borrar = useBorradoConDeshacer(); return null }
    const div = document.createElement('div')
    const root = createRoot(div)
    await act(async () => { root.render(<Prueba />) })
    act(() => { borrar!({ id: 'x', texto: 'Issue eliminado', ocultar: () => {}, restaurar: () => {}, ejecutar, alFallar: () => {} }) })
    expect(ejecutar).not.toHaveBeenCalled()
    act(() => { root.unmount() })
    expect(ejecutar).toHaveBeenCalledTimes(1)
    expect(destruir).toHaveBeenCalledWith(expect.stringMatching(/^eos-deshacer-/))
  })

  it('los trimestres se ordenan en el tiempo, no como texto', () => {
    const qs = ['Q1-2027', 'Q4-2026', 'Q2-2027'].sort((a, b) => claveTrimestre(a) - claveTrimestre(b))
    expect(qs).toEqual(['Q4-2026', 'Q1-2027', 'Q2-2027'])
  })
})
