import { describe, it, expect } from 'vitest'
import { posicionAlMover, posicionUnLugar } from './orden'

/** Lista de ejemplo: A, B, C, D en las posiciones 1, 2, 3, 4. */
const lista = ['A', 'B', 'C', 'D'].map((id, i) => ({ id, posicion: i + 1 }))

describe('orden manual del EOS', () => {
  it('bajar una fila la deja justo después de donde se suelta', () => {
    expect(posicionAlMover(lista, 'A', 'C')).toBe(3.5) // queda entre C y D
  })

  it('subir una fila la deja justo antes de donde se suelta', () => {
    expect(posicionAlMover(lista, 'D', 'B')).toBe(1.5) // queda entre A y B
  })

  it('al principio y al final sale una posición fuera de las demás', () => {
    expect(posicionAlMover(lista, 'C', 'A')).toBe(0)
    expect(posicionAlMover(lista, 'A', 'D')).toBe(5)
  })

  it('soltar sobre sí misma no cambia nada', () => {
    expect(posicionAlMover(lista, 'B', 'B')).toBeNull()
  })

  it('subir y bajar un lugar', () => {
    expect(posicionUnLugar(lista, 'C', -1)).toBe(1.5)
    expect(posicionUnLugar(lista, 'B', 1)).toBe(3.5)
    expect(posicionUnLugar(lista, 'A', -1)).toBeNull()
  })
})
