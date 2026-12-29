import { useState } from 'react'
import { Button, Checkbox, DatePicker, Input, Progress, Typography, message } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { opsEosApi, type Hito } from '../../../api/opsEos'
import { EstadoPunto, mensajeDeError } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import { fechaCorta } from './comunes'
import { porPosicion } from './orden'
import { avisoConDeshacer } from './deshacer'

const { Text } = Typography

/** «2 de 5 hitos», o nada si el rock no tiene hitos. */
export function AvanceHitos({ hitos, onClick }: { hitos: Hito[]; onClick?: () => void }) {
  if (!hitos.length) {
    return onClick ? <a onClick={onClick} style={{ fontSize: 12 }}>Agregar hitos</a> : null
  }
  const hechos = hitos.filter(h => h.hecho).length
  return (
    <a onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }} aria-label={`${hechos} de ${hitos.length} hitos`}>
      <Progress percent={Math.round((hechos / hitos.length) * 100)} size={[60, 6]} showInfo={false} strokeColor={colors.success} />
      {hechos} de {hitos.length} hitos
    </a>
  )
}

/**
 * Los hitos de un rock: los pasos que lo llevan a hecho. Se marcan con un
 * clic y se agregan escribiendo abajo; al quitar uno sale «Deshacer».
 */
export function HitosRock({ rockId, hitos, hoy, onCambio }: {
  rockId: string
  hitos: Hito[]
  hoy: string
  /** Reemplaza los hitos de este rock en la lista de la pantalla. */
  onCambio: (cambiar: (hitos: Hito[]) => Hito[]) => void
}) {
  const [titulo, setTitulo] = useState('')
  const [fecha, setFecha] = useState<Dayjs | null>(null)
  const [guardando, setGuardando] = useState(false)
  const ordenados = [...hitos].sort(porPosicion)

  const agregar = async () => {
    const t = titulo.trim()
    if (!t) return
    setGuardando(true)
    try {
      const h = await opsEosApi.hitos.crear({ rockId, titulo: t, fechaLimite: fecha ? fecha.format('YYYY-MM-DD') : null })
      onCambio(lista => [...lista, h])
      setTitulo('')
      setFecha(null)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo agregar el hito'))
    } finally {
      setGuardando(false)
    }
  }

  const marcar = async (h: Hito, hecho: boolean) => {
    onCambio(lista => lista.map(x => (x.id === h.id ? { ...x, hecho } : x)))
    try {
      const nuevo = await opsEosApi.hitos.editar(h.id, { hecho })
      onCambio(lista => lista.map(x => (x.id === h.id ? nuevo : x)))
    } catch (e) {
      onCambio(lista => lista.map(x => (x.id === h.id ? h : x)))
      message.error(mensajeDeError(e, 'No se pudo marcar el hito'))
    }
  }

  const quitar = async (h: Hito) => {
    onCambio(lista => lista.filter(x => x.id !== h.id))
    try {
      await opsEosApi.hitos.eliminar(h.id)
      avisoConDeshacer('Hito quitado', async () => {
        try {
          const vuelto = await opsEosApi.hitos.crear({ rockId, titulo: h.titulo, fechaLimite: h.fechaLimite, hecho: h.hecho, posicion: h.posicion })
          onCambio(lista => [...lista, vuelto])
        } catch (e) {
          message.error(mensajeDeError(e, 'No se pudo volver a poner el hito'))
        }
      })
    } catch (e) {
      onCambio(lista => [...lista, h])
      message.error(mensajeDeError(e, 'No se pudo quitar el hito'))
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0 4px 8px', maxWidth: 640 }}>
      {ordenados.map(h => (
        <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Checkbox checked={h.hecho} onChange={e => void marcar(h, e.target.checked)} aria-label={`Marcar ${h.titulo}`} />
          <span style={{ flex: 1, minWidth: 0, textDecoration: h.hecho ? 'line-through' : undefined, color: h.hecho ? colors.muted2 : colors.ink, overflowWrap: 'anywhere' }}>
            {h.titulo}
          </span>
          {h.fechaLimite && (!h.hecho && h.fechaLimite < hoy
            ? <EstadoPunto tono="alerta">{fechaCorta(h.fechaLimite)}</EstadoPunto>
            : <Text type="secondary" style={{ fontSize: 12 }}>{fechaCorta(h.fechaLimite)}</Text>)}
          <Button type="text" size="small" icon={<DeleteOutlined />} onClick={() => void quitar(h)} aria-label={`Quitar ${h.titulo}`} />
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Input
          size="small"
          value={titulo}
          onChange={e => setTitulo(e.target.value)}
          onPressEnter={() => void agregar()}
          placeholder={hitos.length ? 'Otro hito' : 'El primer paso para lograr este rock'}
          maxLength={300}
          style={{ flex: '1 1 220px' }}
          aria-label="Nuevo hito"
        />
        <DatePicker size="small" value={fecha} onChange={setFecha} format="DD/MM/YYYY" placeholder="Fecha (opcional)" disabledDate={d => d.isBefore(dayjs().subtract(1, 'year'))} />
        <Button size="small" icon={<PlusOutlined />} onClick={() => void agregar()} loading={guardando} disabled={!titulo.trim()}>Agregar</Button>
      </div>
    </div>
  )
}
