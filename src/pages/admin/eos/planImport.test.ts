import { describe, it, expect } from 'vitest'
import {
  emparejar, filasParaCargar, leerPlan, nombresDe, nombresDelPlan, normalizarFecha, origenDeArchivo, parseCsv, sinFecha,
} from './planImport'

/**
 * Lectura del plan en CSV para el EOS. Los datos de ejemplo son inventados: el
 * plan real no se guarda en este repositorio, que es público.
 */
const PERSONAS = [
  { id: 'c', email: 'cg@gll.test', firstName: 'César', lastName: 'Gómez', enEquipo: true },
  { id: 'l', email: 'lc@gll.test', firstName: 'Luis', lastName: 'Chajón', enEquipo: true },
  { id: 'e', email: 'info@gll.test', firstName: 'Edwin', lastName: 'Martínez', enEquipo: true },
  { id: 'x', email: 'ex@gll.test', firstName: 'Dulce', lastName: 'Antigua', enEquipo: false },
]

const CSV = [
  'tipo,responsable,titulo,fecha_limite',
  'Roca,César y Luis,"Acuerdo firmado, con honorarios",2026-12-31',
  'Issue,Luis,"Una ""duda"" abierta",',
  'To-do,Edwin,Tarea de ejemplo,15/01/2027',
  '',
].join('\r\n')

describe('lectura del CSV', () => {
  it('respeta comas y comillas dentro de un campo', () => {
    expect(parseCsv('a,"b, c","d ""e"""\n')).toEqual([['a', 'b, c', 'd "e"']])
  })

  it('lee las columnas por nombre y pasa la fecha a AAAA-MM-DD', () => {
    const filas = leerPlan(CSV)
    expect(filas).toHaveLength(3)
    expect(filas[0]).toMatchObject({ tipo: 'Roca', responsable: 'César y Luis', titulo: 'Acuerdo firmado, con honorarios', fechaLimite: '2026-12-31' })
    expect(filas[1]).toMatchObject({ titulo: 'Una "duda" abierta', fechaLimite: null })
    expect(filas[2].fechaLimite).toBe('2027-01-15')
  })

  it('acepta encabezados con tildes y en otro orden', () => {
    const filas = leerPlan('Título,Tipo,Responsable,Fecha límite\nX,To-do,Luis,2027-02-01')
    expect(filas[0]).toMatchObject({ titulo: 'X', tipo: 'To-do', responsable: 'Luis', fechaLimite: '2027-02-01' })
  })

  it('dice qué columna falta', () => {
    expect(() => leerPlan('tipo,titulo\nRoca,X')).toThrow('responsable')
  })

  it('la fecha en formato de Guatemala', () => {
    expect(normalizarFecha('5/3/2027')).toBe('2027-03-05')
    expect(normalizarFecha('')).toBeNull()
  })
})

describe('responsables', () => {
  it('«César y Luis» son dos personas', () => {
    expect(nombresDe('César y Luis')).toEqual(['César', 'Luis'])
    expect(nombresDe('César, Luis')).toEqual(['César', 'Luis'])
  })

  it('empareja por nombre sin importar tildes', () => {
    expect(emparejar('Cesar', PERSONAS)).toBe('c')
    expect(emparejar('luis', PERSONAS)).toBe('l')
  })

  it('no empareja a quien no está en el equipo', () => {
    expect(emparejar('Dulce', PERSONAS)).toBeNull()
  })

  it('arma las filas con ids, una sola fila para dos responsables', () => {
    const filas = leerPlan(CSV)
    const mapa = Object.fromEntries(nombresDelPlan(filas).map(n => [n, emparejar(n, PERSONAS)]))
    const listas = filasParaCargar(filas, mapa)
    expect(listas[0].responsables).toEqual(['c', 'l'])
    expect(listas[2].responsables).toEqual(['e'])
  })
})

describe('clave de la carga', () => {
  it('sale del nombre del archivo', () => {
    expect(origenDeArchivo('EOS 2027 para Lucía.csv')).toBe('eos-2027-para-lucia')
  })

  it('issues y to-dos sin fecha toman la fecha elegida; las rocas pueden quedar sin fecha', () => {
    const filas = leerPlan('tipo,responsable,titulo,fecha_limite\nRoca,César,Rock sin fecha,\nIssue,Luis,Tema,\nTo-do,César,Tarea,2027-02-26\n')
    expect(sinFecha(filas).map(f => f.titulo)).toEqual(['Tema'])
    const r = filasParaCargar(filas, { César: 'c', Luis: 'l' }, '2027-01-29')
    expect(r.map(f => f.fechaLimite)).toEqual([null, '2027-01-29', '2027-02-26'])
  })
})
