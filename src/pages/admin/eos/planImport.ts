import type { FilaPlan, PersonaEos } from '../../../api/opsEos'

/**
 * Lectura de un plan en CSV para cargarlo al EOS (por ejemplo el Plan 2027).
 *
 * Columnas esperadas: tipo, responsable, titulo, fecha_limite. Se aceptan con
 * tildes, mayúsculas o espacios («Título», «Fecha límite»). El responsable es
 * un nombre («César», «César y Luis»): la pantalla lo empareja con una persona
 * del equipo antes de cargar.
 *
 * El contenido del plan no se guarda en el código: este repositorio es público.
 */

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const clave = (s: string) => sinTildes(String(s ?? '')).toLowerCase().replace(/[^a-z0-9]/g, '')

/** CSV con comillas dobles (RFC 4180): comas y saltos de línea dentro de comillas, "" como comilla. */
export function parseCsv(texto: string): string[][] {
  const filas: string[][] = []
  let fila: string[] = []
  let campo = ''
  let comillas = false
  const t = texto.replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++ }
      else if (c === '"') comillas = false
      else campo += c
      continue
    }
    if (c === '"') comillas = true
    else if (c === ',') { fila.push(campo); campo = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      fila.push(campo); campo = ''
      if (fila.some(x => x.trim() !== '')) filas.push(fila)
      fila = []
    } else campo += c
  }
  fila.push(campo)
  if (fila.some(x => x.trim() !== '')) filas.push(fila)
  return filas
}

export interface FilaLeida {
  numero:      number
  tipo:        string
  responsable: string
  titulo:      string
  fechaLimite: string | null
}

const COLUMNAS = {
  tipo:        ['tipo'],
  responsable: ['responsable', 'responsables', 'dueno', 'owner'],
  titulo:      ['titulo', 'title', 'nombre'],
  fechaLimite: ['fechalimite', 'fecha', 'vence', 'duedate'],
} as const

/** Filas del CSV con sus columnas por nombre. Lanza un error claro si falta una columna. */
export function leerPlan(texto: string): FilaLeida[] {
  const [encabezado, ...resto] = parseCsv(texto)
  if (!encabezado) throw new Error('El archivo está vacío')
  const claves = encabezado.map(clave)
  const indice = (nombres: readonly string[]) => claves.findIndex(c => nombres.includes(c))
  const iTipo = indice(COLUMNAS.tipo)
  const iResp = indice(COLUMNAS.responsable)
  const iTitulo = indice(COLUMNAS.titulo)
  const iFecha = indice(COLUMNAS.fechaLimite)
  const faltan = [['tipo', iTipo], ['responsable', iResp], ['titulo', iTitulo]].filter(([, i]) => i === -1).map(([n]) => n)
  if (faltan.length) throw new Error(`Faltan columnas: ${faltan.join(', ')}`)

  return resto.map((f, i) => ({
    numero:      i + 2,
    tipo:        (f[iTipo] ?? '').trim(),
    responsable: (f[iResp] ?? '').trim(),
    titulo:      (f[iTitulo] ?? '').trim(),
    fechaLimite: iFecha === -1 ? null : normalizarFecha(f[iFecha]),
  })).filter(f => f.titulo)
}

/** AAAA-MM-DD, o DD/MM/AAAA como se escribe en Guatemala. Vacío → null. */
export function normalizarFecha(v: string | undefined): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return s // el backend lo rechaza con su número de fila
}

/** «César y Luis», «César, Luis», «César / Luis» → ['César', 'Luis']. */
export function nombresDe(responsable: string): string[] {
  return responsable
    .split(/\s+y\s+|\s+e\s+|,|\/|&|\+/i)
    .map(s => s.trim())
    .filter(Boolean)
}

export const nombrePersona = (p: PersonaEos) =>
  `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() || p.email

/**
 * La persona del equipo que corresponde a un nombre del archivo, si hay una sola:
 * primero por nombre completo, luego por primer nombre, luego por el inicio del
 * correo. Si hay dos o ninguna, queda para que la persona elija.
 */
export function emparejar(nombre: string, personas: PersonaEos[]): string | null {
  const n = clave(nombre)
  if (!n) return null
  const equipo = personas.filter(p => p.enEquipo)
  const unico = (lista: PersonaEos[]) => (lista.length === 1 ? lista[0].id : null)
  return unico(equipo.filter(p => clave(nombrePersona(p)) === n))
    ?? unico(equipo.filter(p => clave((p.firstName ?? '').split(/\s+/)[0] ?? '') === clave(nombre.split(/\s+/)[0] ?? '')))
    ?? unico(equipo.filter(p => clave(p.email.split('@')[0]) === n))
}

/** Clave de la carga a partir del nombre del archivo: «EOS 2027 para Lucia.csv» → «eos-2027-para-lucia». */
export function origenDeArchivo(nombre: string): string {
  const base = sinTildes(nombre.replace(/\.[^.]+$/, '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return (base || 'plan').slice(0, 60).replace(/-+$/, '')
}

/** ¿Es un issue o to-do? (las rocas pueden ir sin fecha; issues y to-dos no) */
export const pideFecha = (tipo: string) => !/^roc|^rock/.test(clave(tipo))

/** Issues y to-dos del archivo que vienen sin fecha. */
export const sinFecha = (filas: FilaLeida[]) => filas.filter(f => pideFecha(f.tipo) && !f.fechaLimite)

/**
 * Filas listas para el backend, con los nombres cambiados por ids. Los issues
 * y to-dos sin fecha toman `fechaParaVacios` (siempre llevan fecha).
 */
export function filasParaCargar(
  filas: FilaLeida[],
  mapa: Record<string, string | null | undefined>,
  fechaParaVacios?: string | null,
): FilaPlan[] {
  return filas.map(f => ({
    tipo:         f.tipo,
    titulo:       f.titulo,
    fechaLimite:  f.fechaLimite ?? (pideFecha(f.tipo) ? fechaParaVacios ?? null : null),
    responsables: [...new Set(nombresDe(f.responsable).map(n => mapa[n]).filter((x): x is string => !!x))],
  }))
}

/** Nombres distintos del archivo, en el orden en que aparecen. */
export function nombresDelPlan(filas: FilaLeida[]): string[] {
  return [...new Set(filas.flatMap(f => nombresDe(f.responsable)))]
}

/** Cuántas filas de cada tipo trae el archivo. */
export function conteoPorTipo(filas: FilaLeida[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of filas) out[f.tipo] = (out[f.tipo] ?? 0) + 1
  return out
}
