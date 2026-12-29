import { describe, it, expect } from 'vitest'
import { estadoPorSemana, filtraEmpresa, ultimasSemanas } from './celdas'
import { cifras, pct } from './TendenciasPage'

describe('historial semanal de un rock', () => {
  it('las semanas son los lunes, de la más vieja a esta', () => {
    const s = ultimasSemanas('2026-12-30', 3)
    expect(s).toEqual(['2026-12-14', '2026-12-21', '2026-12-28'])
    expect(ultimasSemanas('2027-01-03', 1)).toEqual(['2026-12-28']) // domingo
  })

  it('una semana sin cambios conserva el estado anterior, y antes del primero no hay dato', () => {
    const reg = [
      { rockId: 'r', semana: '2026-12-21', estado: 'fuera_de_camino' as const },
      { rockId: 'r', semana: '2026-12-07', estado: 'en_camino' as const },
    ]
    expect(estadoPorSemana(reg, ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']))
      .toEqual([null, 'en_camino', 'en_camino', 'fuera_de_camino', 'fuera_de_camino'])
  })
})

describe('empresa y tendencias', () => {
  it('el filtro de empresa separa lo de empresa de lo del equipo', () => {
    expect(filtraEmpresa('todo', true)).toBe(true)
    expect(filtraEmpresa('empresa', false)).toBe(false)
    expect(filtraEmpresa('equipo', undefined)).toBe(true)
  })

  it('los porcentajes no inventan un cero cuando no hubo nada', () => {
    expect(pct(0, 0)).toBeNull()
    expect(pct(9, 10)).toBe(90)
    const c = cifras({
      hoy: '', semanas: [], rocks: [], issues: [], scorecard: [], reuniones: [{ id: 'a', fecha: '', promedio: null, minutos: 1 }],
      todos: [{ semana: 'x', total: 0, hechos: 0, aTiempo: 0 }],
    })
    expect(c).toEqual({ rocks: null, todosATiempo: null, issuesResueltos: 0, calificacion: null })
  })
})
