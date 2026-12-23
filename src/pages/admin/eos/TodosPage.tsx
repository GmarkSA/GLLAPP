import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, DatePicker, Dropdown, Form, Input, Modal, Radio, Segmented, Select, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CheckSquareOutlined, DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined, ReloadOutlined, UserOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { opsEosApi, type Issue, type Prioridad, type Rock, type Todo } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { useAuthStore } from '../../../store/authStore'
import {
  CampoCliente, EncabezadoEos, EtiquetaPrioridad, FiltroCliente, FiltroPersona, OPCIONES_PRIORIDAD, Responsables,
  SelectorResponsables, clienteParaGuardar, fechaCorta, useClientes, usePersonas,
} from './comunes'
import { TablaDatos, EstadoPunto, EtiquetaNeutra } from '../../../components/ui'
import { colors } from '../../../styles/theme'

const { Text } = Typography
const { RangePicker } = DatePicker

type Vista = 'abierto' | 'hecho' | 'todos'

interface Formulario {
  titulo: string
  descripcion?: string
  responsables: string[]
  fechaLimite?: Dayjs | null
  prioridad: Prioridad
  cliente?: string | null
  rockId?: string | null
  issueId?: string | null
}

/** ¿Pasó su fecha y sigue abierto? `hoy` en AAAA-MM-DD. */
export const estaVencido = (t: Pick<Todo, 'estado' | 'fechaLimite'>, hoy: string) =>
  t.estado === 'abierto' && !!t.fechaLimite && t.fechaLimite < hoy

/**
 * Admin › EOS › To-Dos: acciones concretas con responsable, fecha de
 * vencimiento (siempre) y prioridad. Pueden ser de un cliente y venir de un
 * rock o de un issue. Se filtran por persona, cliente y fechas.
 */
export default function TodosPage() {
  const yo = useAuthStore(s => s.user?.id)
  const { personas } = usePersonas()
  const [todos, setTodos] = useState<Todo[]>([])
  const [rocks, setRocks] = useState<Rock[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [vista, setVista] = useState<Vista>('abierto')
  const [persona, setPersona] = useState<string | undefined>()
  const [cliente, setCliente] = useState<string | undefined>()
  const [rango, setRango] = useState<[Dayjs, Dayjs] | null>(null)
  const { clientes, recargar: recargarClientes } = useClientes()
  const [editando, setEditando] = useState<Todo | 'nuevo' | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [hoy] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [form] = Form.useForm<Formulario>()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [t, r, i] = await Promise.all([
        opsEosApi.todos.listar({
          responsable: persona,
          cliente,
          desde: rango?.[0].format('YYYY-MM-DD'),
          hasta: rango?.[1].format('YYYY-MM-DD'),
        }),
        opsEosApi.rocks.listar(),
        opsEosApi.issues.listar(),
      ])
      setTodos(t); setRocks(r); setIssues(i)
    } catch (e) {
      setError(getApiError(e, 'No se pudieron cargar los to-dos'))
    } finally {
      setCargando(false)
    }
  }, [persona, cliente, rango])

  useEffect(() => { void cargar() }, [cargar])

  const visibles = useMemo(() => (vista === 'todos' ? todos : todos.filter(t => t.estado === vista)), [todos, vista])
  const vencidos = useMemo(() => todos.filter(t => estaVencido(t, hoy)).length, [todos, hoy])
  const clientesEnUso = useMemo(() => todos.map(t => t.clienteNombre).filter((n): n is string => !!n), [todos])
  const semana = () => setRango([dayjs().startOf('day'), dayjs().add(6, 'day').endOf('day')])

  const abrir = (t: Todo | 'nuevo') => {
    setEditando(t)
    form.setFieldsValue(t === 'nuevo'
      ? {
          titulo: '', descripcion: '', responsables: yo ? [yo] : [], fechaLimite: dayjs().add(7, 'day'), prioridad: 2,
          cliente: cliente && cliente !== '__sin_cliente__' ? cliente : '', rockId: null, issueId: null,
        }
      : {
          titulo: t.titulo, descripcion: t.descripcion ?? '', responsables: t.responsables,
          fechaLimite: t.fechaLimite ? dayjs(t.fechaLimite) : null, prioridad: t.prioridad ?? 2,
          cliente: t.clienteNombre ?? '', rockId: t.rockId, issueId: t.issueId,
        })
  }

  const guardar = async () => {
    const v = await form.validateFields()
    setGuardando(true)
    try {
      const datos = {
        titulo: v.titulo,
        descripcion: v.descripcion ?? '',
        responsables: v.responsables ?? [],
        // El formulario no deja guardar sin fecha.
        fechaLimite: (v.fechaLimite as Dayjs).format('YYYY-MM-DD'),
        prioridad: v.prioridad ?? 2,
        ...clienteParaGuardar(v.cliente, clientes),
        rockId: v.rockId ?? null,
        issueId: v.issueId ?? null,
      }
      if (editando === 'nuevo') await opsEosApi.todos.crear(datos)
      else if (editando) await opsEosApi.todos.editar(editando.id, datos)
      message.success('To-do guardado')
      setEditando(null)
      void cargar()
      void recargarClientes()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar el to-do'))
    } finally {
      setGuardando(false)
    }
  }

  const marcar = async (t: Todo, hecho: boolean) => {
    try {
      const nuevo = await opsEosApi.todos.editar(t.id, { estado: hecho ? 'hecho' : 'abierto' })
      setTodos(prev => prev.map(x => (x.id === t.id ? nuevo : x)))
    } catch (e) {
      message.error(getApiError(e, 'No se pudo actualizar el to-do'))
    }
  }

  const eliminar = (t: Todo) => Modal.confirm({
    title: '¿Eliminar este to-do?',
    okText: 'Eliminar', okButtonProps: { danger: true }, cancelText: 'Cancelar',
    onOk: async () => {
      try { await opsEosApi.todos.eliminar(t.id); void cargar() } catch (e) { message.error(getApiError(e, 'No se pudo eliminar')) }
    },
  })

  const origen = (t: Todo) => {
    const r = t.rockId ? rocks.find(x => x.id === t.rockId) : undefined
    const i = t.issueId ? issues.find(x => x.id === t.issueId) : undefined
    return (
      <>
        {r && <EtiquetaNeutra><span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>Rock: {r.titulo}</span></EtiquetaNeutra>}
        {i && <EtiquetaNeutra><span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>Issue: {i.titulo}</span></EtiquetaNeutra>}
      </>
    )
  }

  const columnas: ColumnsType<Todo> = [
    {
      title: '', key: 'hecho', width: 44,
      render: (_, t) => (
        <Checkbox checked={t.estado === 'hecho'} onChange={e => void marcar(t, e.target.checked)} aria-label={`Marcar ${t.titulo}`} />
      ),
    },
    {
      title: 'To-do', key: 'titulo',
      render: (_, t) => (
        <div>
          <div style={{ fontWeight: 600, textDecoration: t.estado === 'hecho' ? 'line-through' : undefined, color: t.estado === 'hecho' ? colors.muted2 : undefined }}>
            {t.titulo}
          </div>
          {t.descripcion && <Text type="secondary" style={{ fontSize: 12 }}>{t.descripcion}</Text>}
          <div>{origen(t)}</div>
        </div>
      ),
    },
    { title: 'Prioridad', key: 'prioridad', width: 90, render: (_, t) => <EtiquetaPrioridad valor={t.prioridad} /> },
    {
      title: 'Cliente', key: 'cliente', width: 160,
      render: (_, t) => t.clienteNombre
        ? <a onClick={() => setCliente(t.clienteNombre ?? undefined)} title="Ver solo este cliente">{t.clienteNombre}</a>
        : <Text type="secondary">GLL</Text>,
    },
    { title: 'Responsables', key: 'resp', width: 130, render: (_, t) => <Responsables ids={t.responsables} personas={personas} /> },
    {
      title: 'Vence', key: 'fecha', width: 110,
      render: (_, t) => estaVencido(t, hoy)
        ? <EstadoPunto tono="alerta">{fechaCorta(t.fechaLimite)}</EstadoPunto>
        : <span>{fechaCorta(t.fechaLimite)}</span>,
    },
    {
      title: '', key: 'acciones', width: 48,
      render: (_, t) => (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
              { type: 'divider' },
              { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
            ],
            onClick: ({ key }) => { if (key === 'editar') abrir(t); if (key === 'eliminar') eliminar(t) },
          }}
        >
          <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
        </Dropdown>
      ),
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EncabezadoEos
        icono={<CheckSquareOutlined />}
        titulo="To-Dos"
        ayuda="Acciones de una o dos semanas, cada una con responsable y fecha."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={() => abrir('nuevo')}>Nuevo to-do</Button>}
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Segmented
          value={vista}
          onChange={v => setVista(v as Vista)}
          options={[{ value: 'abierto', label: 'Abiertos' }, { value: 'hecho', label: 'Hechos' }, { value: 'todos', label: 'Todos' }]}
        />
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <FiltroCliente clientes={clientes} enUso={clientesEnUso} value={cliente} onChange={setCliente} />
        <RangePicker
          value={rango}
          onChange={v => setRango(v && v[0] && v[1] ? [v[0], v[1]] : null)}
          format="DD/MM/YYYY"
          placeholder={['Vence desde', 'hasta']}
          allowClear
        />
        <Button onClick={semana}>Próximos 7 días</Button>
        {yo && (
          <Button icon={<UserOutlined />} type={persona === yo ? 'primary' : 'default'} onClick={() => setPersona(persona === yo ? undefined : yo)}>
            Mis to-dos
          </Button>
        )}
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
        {vencidos > 0 && <EstadoPunto tono="alerta">{vencidos} vencido{vencidos === 1 ? '' : 's'}</EstadoPunto>}
      </div>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaDatos<Todo>
        vacio={{ titulo: 'No hay to-dos con estos filtros' }}
        rowKey="id"
        loading={cargando}
        dataSource={visibles}
        columns={columnas}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 900 }}
        locale={{ emptyText: vista === 'abierto' ? 'Todo al día.' : 'No hay to-dos en esta lista.' }}
      />

      <Modal
        open={editando !== null}
        title={editando === 'nuevo' ? 'Nuevo to-do' : 'Editar to-do'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardar()}
        onCancel={() => setEditando(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="titulo" label="To-do" rules={[{ required: true, whitespace: true, message: 'Escribe el to-do' }]}>
            <Input maxLength={300} placeholder="Una acción concreta" />
          </Form.Item>
          <Form.Item name="descripcion" label="Detalle">
            <Input.TextArea rows={2} maxLength={8000} />
          </Form.Item>
          <Form.Item name="responsables" label="Responsables">
            <SelectorResponsables personas={personas} />
          </Form.Item>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <Form.Item name="fechaLimite" label="Fecha de vencimiento" rules={[{ required: true, message: 'Elige la fecha de vencimiento' }]} style={{ flex: 1, minWidth: 180 }}>
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear={false} />
            </Form.Item>
            <Form.Item name="prioridad" label="Prioridad">
              <Radio.Group options={OPCIONES_PRIORIDAD} optionType="button" />
            </Form.Item>
          </div>
          <Form.Item name="cliente" label="Cliente">
            <CampoCliente clientes={clientes} />
          </Form.Item>
          <Form.Item name="rockId" label="Viene de un rock (opcional)">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={rocks.filter(r => r.estado !== 'descartada').map(r => ({ value: r.id, label: r.titulo }))}
            />
          </Form.Item>
          <Form.Item name="issueId" label="Viene de un issue (opcional)">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={issues.filter(i => i.estado === 'abierto').map(i => ({ value: i.id, label: i.titulo }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
