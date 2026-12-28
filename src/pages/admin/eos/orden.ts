/**
 * Orden manual de las listas del EOS (issues y rocks).
 *
 * Cada fila guarda una `posicion` con decimales: al mover una fila solo cambia
 * esa fila, que toma un número entre el de sus nuevos vecinos. El orden lo ve
 * todo el equipo, porque se guarda en el servidor.
 */

interface ConPosicion { id: string; posicion: number }

/**
 * La posición nueva de `id` al dejarlo junto a `destino` dentro de `lista`
 * (la lista completa, en su orden actual). Si se mueve hacia abajo queda justo
 * después del destino; hacia arriba, justo antes. Devuelve null si no hay que
 * mover nada.
 */
export function posicionAlMover<T extends ConPosicion>(lista: T[], id: string, destino: string): number | null {
  const desde = lista.findIndex(x => x.id === id)
  const hasta = lista.findIndex(x => x.id === destino)
  if (desde < 0 || hasta < 0 || desde === hasta) return null
  const sin = lista.filter(x => x.id !== id)
  const i = sin.findIndex(x => x.id === destino)
  const despues = desde < hasta
  const anterior = despues ? sin[i] : sin[i - 1]
  const siguiente = despues ? sin[i + 1] : sin[i]
  if (anterior && siguiente) return (Number(anterior.posicion) + Number(siguiente.posicion)) / 2
  if (anterior) return Number(anterior.posicion) + 1
  if (siguiente) return Number(siguiente.posicion) - 1
  return null
}

/** Subir o bajar un lugar: lo mismo que arrastrar sobre el vecino. */
export function posicionUnLugar<T extends ConPosicion>(lista: T[], id: string, direccion: -1 | 1): number | null {
  const i = lista.findIndex(x => x.id === id)
  const vecino = lista[i + direccion]
  return vecino ? posicionAlMover(lista, id, vecino.id) : null
}

export const porPosicion = <T extends ConPosicion & { createdAt?: string }>(a: T, b: T) =>
  Number(a.posicion) - Number(b.posicion) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
