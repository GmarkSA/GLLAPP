import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, DatePicker, Dropdown, Form, Input, Modal, Segmented, Select, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { DeleteOutlined, EditOutlined, FlagOutlined, MoreOutlined, PlusOutlined, ReloadOutlined, StopOutlined, UndoOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { opsEosApi, type EstadoRock, type Rock } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { EncabezadoEos, FiltroPersona, Responsables, SelectorResponsables, fechaCorta, usePersonas } from './comunes'
import { TablaLista, EstadoPunto } from '../../../components/ui'
import type { Tono } from '../../../styles/theme'

const { Text } = Typography

export const ESTADO_ROCK: Record<EstadoRock, { texto: string; tono: Tono }> = {
  en_camino:       { texto: 'En camino', tono: 'bien' },
  fuera_de_camino: { texto: 'Fuera de camino', tono: 'alerta' },
  hecha:           { texto: 'Hecha', tono: 'bien' },
  descartada:      { texto: 'Descartada', tono: 'neutro' },
}

/** Trimestre «Q1-2027» de una fecha. */
export const trimestreDe = (f: Dayjs) => `Q${Math.floor(f.month() / 3) + 1}-${f.year()}`

interface Formulario {
  titulo: string
  descripcion?: string
  responsables: string[]
  fechaLimite?: Dayjs | null
}

/**
 * Admin › EOS › Rocks: las prioridades de 90 días. Cada semana se dice si van
 * en camino o no; lo que se sale de camino es buen candidato a issue.
 */
export default function RocksPage() {
  const { personas } = usePersonas()
  const [rocks, setRocks] = useState<Rock[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [trimestre, setTrimestre] = useState<string>('todos')
  const [persona, setPersona] = useState<string | undefined>()
  const [verDescartadas, setVerDescartadas] = useState(false)
  const [editando, setEditando] = useState<Rock | 'nuevo' | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [form] = Form.useForm<Formulario>()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setRocks(await opsEosApi.rocks.listar({ responsable: persona }))
    } catch (e) {
      setError(getApiError(e, 'No se pudieron cargar los rocks'))
    } finally {
      setCargando(false)
    }
  }, [persona])

  useEffect(() => { void cargar() }, [cargar])

  const trimestres = useMemo(() => [...new Set(rocks.map(r => r.trimestre))].sort(), [rocks])
  const visibles = useMemo(() => rocks.filter(r =>
    (trimestre === 'todos' || r.trimestre === trimestre) && (verDescartadas || r.estado !== 'descartada'),
  ), [rocks, trimestre, verDescartadas])

  const abrir = (r: Rock | 'nuevo') => {
    setEditando(r)
    form.setFieldsValue(r === 'nuevo'
      ? { titulo: '', descripcion: '', responsables: [], fechaLimite: null }
      : { titulo: r.titulo, descripcion: r.descripcion ?? '', responsables: r.responsables, fechaLimite: r.fechaLimite ? dayjs(r.fechaLimite) : null })
  }

  const guardar = async () => {
    const v = await form.validateFields()
    const datos = {
      titulo: v.titulo,
      descripcion: v.descripcion ?? '',
      responsables: v.responsables ?? [],
      fechaLimite: v.fechaLimite ? v.fechaLimite.format('YYYY-MM-DD') : null,
    }
    setGuardando(true)
    try {
      if (editando === 'nuevo') await opsEosApi.rocks.crear(datos)
      else if (editando) await opsEosApi.rocks.editar(editando.id, datos)
      message.success('Rock guardado')
      setEditando(null)
      void cargar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar el rock'))
    } finally {
      setGuardando(false)
    }
  }

  const cambiar = async (r: Rock, datos: Partial<Rock>) => {
    try {
      const nuevo = await opsEosApi.rocks.editar(r.id, datos)
      setRocks(prev => prev.map(x => (x.id === r.id ? nuevo : x)))
    } catch (e) {
      message.error(getApiError(e, 'No se pudo actualizar el rock'))
    }
  }

  const eliminar = (r: Rock) => Modal.confirm({
    title: '¿Eliminar este rock?',
    content: 'Se borra para siempre. Si solo ya no aplica, puedes descartarlo.',
    okText: 'Eliminar', okButtonProps: { danger: true }, cancelText: 'Cancelar',
    onOk: async () => {
      try { await opsEosApi.rocks.eliminar(r.id); void cargar() } catch (e) { message.error(getApiError(e, 'No se pudo eliminar')) }
    },
  })

  const columnas: ColumnsType<Rock> = [
    {
      title: 'Rock', key: 'titulo',
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600, textDecoration: r.estado === 'descartada' ? 'line-through' : undefined }}>{r.titulo}</div>
          {r.descripcion && <Text type="secondary" style={{ fontSize: 12 }}>{r.descripcion}</Text>}
        </div>
      ),
    },
    { title: 'Responsables', key: 'resp', width: 130, render: (_, r) => <Responsables ids={r.responsables} personas={personas} /> },
    { title: 'Trimestre', dataIndex: 'trimestre', key: 'trimestre', width: 100 },
    { title: 'Fecha límite', dataIndex: 'fechaLimite', key: 'fecha', width: 115, render: fechaCorta },
    {
      title: 'Estado', key: 'estado', width: 300,
      render: (_, r) => r.estado === 'descartada'
        ? <EstadoPunto tono="neutro">Descartada</EstadoPunto>
        : (
          <Segmented
            size="small"
            value={r.estado}
            onChange={v => void cambiar(r, { estado: v as EstadoRock })}
            options={(['en_camino', 'fuera_de_camino', 'hecha'] as EstadoRock[]).map(e => ({ value: e, label: ESTADO_ROCK[e].texto }))}
          />
        ),
    },
    {
      title: '', key: 'acciones', width: 48,
      render: (_, r) => (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
              r.estado === 'descartada'
                ? { key: 'restaurar', icon: <UndoOutlined />, label: 'Volver a en camino' }
                : { key: 'descartar', icon: <StopOutlined />, label: 'Descartar' },
              { type: 'divider' },
              { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
            ],
            onClick: ({ key }) => {
              if (key === 'editar') abrir(r)
              if (key === 'descartar') void cambiar(r, { estado: 'descartada' })
              if (key === 'restaurar') void cambiar(r, { estado: 'en_camino' })
              if (key === 'eliminar') eliminar(r)
            },
          }}
        >
          <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
        </Dropdown>
      ),
    },
  ]

  const fechaElegida = Form.useWatch('fechaLimite', form)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EncabezadoEos
        icono={<FlagOutlined />}
        titulo="Rocks"
        ayuda="Las prioridades de 90 días. Cada semana decimos si van en camino."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={() => abrir('nuevo')}>Nuevo rock</Button>}
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          value={trimestre}
          onChange={setTrimestre}
          style={{ width: 160 }}
          options={[{ value: 'todos', label: 'Todos los trimestres' }, ...trimestres.map(q => ({ value: q, label: q }))]}
        />
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <Checkbox checked={verDescartadas} onChange={e => setVerDescartadas(e.target.checked)}>Ver descartadas</Checkbox>
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
      </div>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Rock>
        vacio={{ titulo: 'No hay rocks con estos filtros' }}
        rowKey="id"
        loading={cargando}
        dataSource={visibles}
        columns={columnas}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 860 }}
        locale={{ emptyText: 'Todavía no hay rocks. Crea el primero o carga el plan desde el Resumen.' }}
      />

      <Modal
        open={editando !== null}
        title={editando === 'nuevo' ? 'Nuevo rock' : 'Editar rock'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardar()}
        onCancel={() => setEditando(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="titulo" label="Rock" rules={[{ required: true, whitespace: true, message: 'Escribe el rock' }]}>
            <Input maxLength={300} placeholder="Algo concreto y medible para los próximos 90 días" />
          </Form.Item>
          <Form.Item name="descripcion" label="Detalle">
            <Input.TextArea rows={3} maxLength={8000} placeholder="Cómo sabremos que está hecho" />
          </Form.Item>
          <Form.Item name="responsables" label="Responsables">
            <SelectorResponsables personas={personas} />
          </Form.Item>
          <Form.Item
            name="fechaLimite"
            label="Fecha límite"
            extra={fechaElegida ? `Queda en el trimestre ${trimestreDe(fechaElegida)}` : 'Sin fecha, queda en el trimestre actual'}
          >
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
