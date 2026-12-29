import { create } from 'zustand'

export type TipoCrear = 'rock' | 'issue' | 'todo'

/** Valores con que arranca un formulario nuevo; cada formulario toma los suyos. */
export interface InicialCrear {
  titulo?: string
  descripcion?: string
  responsables?: string[]
  plazo?: 'corto' | 'largo'
  prioridad?: 1 | 2 | 3
  cliente?: string
  rockId?: string
  issueId?: string
  /** Rocks e issues de empresa (solo super admins). */
  empresa?: boolean
}

/**
 * El botón Crear de Admin: abre el formulario de un rock, un issue o un to-do
 * desde cualquier pantalla. Las listas del EOS miran `version` y se recargan
 * cuando algo se crea, aunque se haya creado desde otra pantalla.
 */
interface EstadoCrear {
  tipo: TipoCrear | null
  /** Valores con que arranca el formulario (por ejemplo, el issue de un rock fuera de camino). */
  inicial: InicialCrear
  version: number
  abrir: (tipo: TipoCrear, inicial?: InicialCrear) => void
  cerrar: () => void
  /** Avisa a las listas que algo cambió. */
  cambio: () => void
}

export const useCrearEos = create<EstadoCrear>(set => ({
  tipo: null,
  inicial: {},
  version: 0,
  abrir: (tipo, inicial = {}) => set({ tipo, inicial }),
  cerrar: () => set({ tipo: null, inicial: {} }),
  cambio: () => set(s => ({ version: s.version + 1 })),
}))
