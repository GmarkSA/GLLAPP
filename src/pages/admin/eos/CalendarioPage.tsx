import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert, Button, Calendar, DatePicker, Form, Input, List, Modal, Segmented, Select, Tag, Tooltip, Typography, message,
} from 'antd'
import { CalendarOutlined, DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { useNavigate } from 'react-router-dom'
import { opsEosApi, type CalendarioEos, type EventoCalendario, type TipoEvento, type Todo } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { nombrePersona } from './planImport'
import { EncabezadoEos, fechaCorta, usePersonas } from './comunes'

const { Text } = Typography
const { RangePicker } = DatePicker

export const TIPOS: Record<TipoEvento, { texto: string; color: string }> = {
  vacaciones: { texto: 'Vacaciones', color: 'blue' },
  permiso:    { texto: 'Permiso', color: 'cyan' },
  evento:     { texto: 'Evento', color: 'green' },
  feriado:    { texto: 'Feriado de GLL', color: 'purple' },
}

const esPto = (t: TipoEvento) => t === 'vacaciones' || t === 'permiso'

interface Formulario {
  tipo: TipoEvento
  personaId?: string | null
  titulo?: string
  fechas: [Dayjs, Dayjs]
  notas?: string
}

/** Una marca del día en el calendario. */
interface Marca { clave: string; texto: string; color: string; detalle?: string; evento?: EventoCalendario }

/**
 * Admin › EOS › Calendario del equipo: vacaciones y permisos de cada quien,
 * feriados de Guatemala, días propios de GLL y eventos, junto con los to-dos
 * que vencen cada día. Sirve para planear sin chocar con ausencias.
 */
export default function CalendarioPage() {
  const navigate = useNavigate()
  const { personas } = usePersonas()
  const [mes, setMes] = useState<Dayjs>(() => dayjs().startOf('month'))
  const [datos, setDatos] = useState<CalendarioEos | null>(null)
  const [todos, setTodos] = useState<Todo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState<EventoCalendario | 'nuevo' | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [form] = Form.useForm<Formulario>()
  const tipo = Form.useWatch('tipo', form)

  const desde = mes.startOf('month').format('YYYY-MM-DD')
  const hasta = mes.endOf('month').format('YYYY-MM-DD')

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [c, t] = await Promise.all([
        opsEosApi.calendario.listar(desde, hasta),
        opsEosApi.todos.listar({ estado: 'abierto', desde, hasta }),
      ])
      setDatos(c); setTodos(t)
    } catch (e) {
      setError(getApiError(e, 'No se pudo cargar el calendario'))
    } finally {
      setCargando(false)
    }
  }, [desde, hasta])

  useEffect(() => { void cargar() }, [cargar])

  const nombre = useCallback((id: string | null) => {
    const p = personas.find(x => x.id === id)
    return p ? nombrePersona(p) : 'Alguien del equipo'
  }, [personas])

  const tituloDe = useCallback((e: EventoCalendario) =>
    esPto(e.tipo) ? `${nombre(e.personaId)}${e.titulo ? ` · ${e.titulo}` : ''}` : (e.titulo ?? ''), [nombre])

  /** Lo que se dibuja en cada día del mes. */
  const marcas = useMemo(() => {
    const porDia = new Map<string, Marca[]>()
    const poner = (dia: string, m: Marca) => porDia.set(dia, [...(porDia.get(dia) ?? []), m])
    for (const f of datos?.feriados ?? []) {
      poner(f.fecha, {
        clave: `f-${f.fecha}`, color: 'magenta',
        texto: f.nombre + (f.medioDia ? ' (desde mediodía)' : ''),
        detalle: [
          f.soloCapital ? 'Solo en la ciudad de Guatemala' : 'Feriado de Guatemala',
          f.trasladadoDe ? `se goza este día en lugar del ${fechaCorta(f.trasladadoDe)}` : '',
        ].filter(Boolean).join(', '),
      })
    }
    for (const e of datos?.eventos ?? []) {
      for (let d = dayjs(e.desde); !d.isAfter(dayjs(e.hasta)); d = d.add(1, 'day')) {
        const dia = d.format('YYYY-MM-DD')
        if (dia < desde || dia > hasta) continue
        poner(dia, { clave: `e-${e.id}-${dia}`, color: TIPOS[e.tipo].color, texto: tituloDe(e), detalle: TIPOS[e.tipo].texto, evento: e })
      }
    }
    const vencen = new Map<string, number>()
    for (const t of todos) vencen.set(t.fechaLimite, (vencen.get(t.fechaLimite) ?? 0) + 1)
    for (const [dia, n] of vencen) poner(dia, { clave: `t-${dia}`, color: 'orange', texto: `${n} to-do${n === 1 ? '' : 's'} vence${n === 1 ? '' : 'n'}` })
    return porDia
  }, [datos, todos, desde, hasta, tituloDe])

  const abrir = (e: EventoCalendario | 'nuevo', dia?: Dayjs) => {
    setEditando(e)
    const d = dia ?? dayjs()
    form.setFieldsValue(e === 'nuevo'
      ? { tipo: 'vacaciones', personaId: undefined, titulo: '', fechas: [d, d], notas: '' }
      : { tipo: e.tipo, personaId: e.personaId, titulo: e.titulo ?? '', fechas: [dayjs(e.desde), dayjs(e.hasta)], notas: e.notas ?? '' })
  }

  const guardar = async () => {
    const v = await form.validateFields()
    setGuardando(true)
    try {
      const cuerpo = {
        tipo: v.tipo,
        personaId: esPto(v.tipo) ? v.personaId ?? null : null,
        titulo: v.titulo?.trim() || null,
        desde: v.fechas[0].format('YYYY-MM-DD'),
        hasta: v.fechas[1].format('YYYY-MM-DD'),
        notas: v.notas?.trim() || null,
      }
      if (editando === 'nuevo') await opsEosApi.calendario.crear(cuerpo)
      else if (editando) await opsEosApi.calendario.editar(editando.id, cuerpo)
      message.success('Guardado en el calendario')
      setEditando(null)
      void cargar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar'))
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = (e: EventoCalendario) => Modal.confirm({
    title: '¿Quitar del calendario?',
    content: tituloDe(e),
    okText: 'Quitar', okButtonProps: { danger: true }, cancelText: 'Cancelar',
    onOk: async () => {
      try { await opsEosApi.calendario.eliminar(e.id); void cargar() } catch (err) { message.error(getApiError(err, 'No se pudo quitar')) }
    },
  })

  const delMes = useMemo(() => [
    ...(datos?.feriados ?? []).map(f => ({ clave: `f-${f.fecha}`, desde: f.fecha, hasta: f.fecha, feriado: f, evento: undefined })),
    ...(datos?.eventos ?? []).map(e => ({ clave: e.id, desde: e.desde, hasta: e.hasta, feriado: undefined, evento: e })),
  ].sort((a, b) => a.desde.localeCompare(b.desde)), [datos])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EncabezadoEos
        icono={<CalendarOutlined />}
        titulo="Calendario del equipo"
        ayuda="Vacaciones, permisos, feriados de Guatemala, eventos y los to-dos que vencen cada día."
        acciones={(
          <>
            <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => abrir('nuevo')}>Agregar</Button>
          </>
        )}
      />

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Tag color="magenta">Feriado de Guatemala</Tag>
        {Object.entries(TIPOS).map(([k, t]) => <Tag key={k} color={t.color}>{t.texto}</Tag>)}
        <Tag color="orange">To-dos que vencen</Tag>
      </div>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <Calendar
        value={mes}
        mode="month"
        onPanelChange={d => setMes(d.startOf('month'))}
        onSelect={(d, info) => { if (info.source === 'date') abrir('nuevo', d) }}
        cellRender={(d, info) => {
          if (info.type !== 'date') return info.originNode
          const lista = marcas.get(d.format('YYYY-MM-DD')) ?? []
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {lista.slice(0, 4).map(m => (
                <Tooltip key={m.clave} title={m.detalle}>
                  <Tag
                    color={m.color}
                    style={{ margin: 0, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}
                    onClick={ev => {
                      ev.stopPropagation()
                      if (m.evento) abrir(m.evento)
                      else if (m.clave.startsWith('t-')) navigate('/admin/ops/todos')
                    }}
                  >
                    {m.texto}
                  </Tag>
                </Tooltip>
              ))}
              {lista.length > 4 && <Text type="secondary" style={{ fontSize: 11 }}>y {lista.length - 4} más</Text>}
            </div>
          )
        }}
      />

      <div>
        <Typography.Title level={5}>En {mes.format('MMMM YYYY')}</Typography.Title>
        <List
          size="small"
          bordered
          loading={cargando}
          locale={{ emptyText: 'Nada este mes.' }}
          dataSource={delMes}
          renderItem={item => (
            <List.Item
              actions={item.evento ? [
                <Button key="e" type="text" size="small" icon={<EditOutlined />} onClick={() => abrir(item.evento!)} aria-label="Editar" />,
                <Button key="d" type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => eliminar(item.evento!)} aria-label="Quitar" />,
              ] : []}
            >
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <Text style={{ width: 170 }}>
                  {fechaCorta(item.desde)}{item.hasta !== item.desde ? ` al ${fechaCorta(item.hasta)}` : ''}
                </Text>
                {item.feriado
                  ? <><Tag color="magenta">Feriado</Tag><span>{item.feriado.nombre}{item.feriado.medioDia ? ' (desde mediodía)' : ''}{item.feriado.soloCapital ? ' · solo ciudad de Guatemala' : ''}</span></>
                  : <><Tag color={TIPOS[item.evento!.tipo].color}>{TIPOS[item.evento!.tipo].texto}</Tag><span>{tituloDe(item.evento!)}</span></>}
              </div>
            </List.Item>
          )}
        />
      </div>

      <Modal
        open={editando !== null}
        title={editando === 'nuevo' ? 'Agregar al calendario' : 'Editar'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardar()}
        onCancel={() => setEditando(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="tipo" label="Qué es">
            <Segmented options={Object.entries(TIPOS).map(([value, t]) => ({ value, label: t.texto }))} block />
          </Form.Item>
          {tipo && esPto(tipo) && (
            <Form.Item name="personaId" label="Quién" rules={[{ required: true, message: 'Elige a la persona' }]}>
              <Select
                placeholder="Persona del equipo"
                options={personas.filter(p => p.enEquipo).map(p => ({ value: p.id, label: nombrePersona(p) }))}
              />
            </Form.Item>
          )}
          <Form.Item
            name="titulo"
            label={tipo && esPto(tipo) ? 'Nota corta (opcional)' : 'Nombre'}
            rules={tipo && esPto(tipo) ? [] : [{ required: true, whitespace: true, message: 'Escribe el nombre' }]}
          >
            <Input maxLength={200} placeholder={tipo && esPto(tipo) ? 'Por ejemplo: viaje familiar' : 'Por ejemplo: Planeación trimestral'} />
          </Form.Item>
          <Form.Item name="fechas" label="Días" rules={[{ required: true, message: 'Elige los días' }]}>
            <RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear={false} />
          </Form.Item>
          <Form.Item name="notas" label="Notas">
            <Input.TextArea rows={2} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
