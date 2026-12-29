import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, DatePicker, Dropdown, Segmented, Typography, message } from 'antd'
import type { MenuProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CheckSquareOutlined, DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined, UserOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { opsEosApi, type Issue, type Rock, type Todo } from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { BarraFiltros, EstadoPunto, EtiquetaNeutra, TablaLista, mensajeDeError, type FiltroActivo } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import {
  EncabezadoEos, EtiquetaPrioridad, FiltroCliente, FiltroPersona, Responsables, SIN_CLIENTE, TarjetaEos, coincide, deCliente,
  fechaCorta, nombreDe, useClientes, usePersonas,
} from './comunes'
import { CeldaFecha, CeldaPrioridad, CeldaResponsables } from './celdas'
import { FormularioTodo } from './formularios'
import { useCrearEos } from './estadoCrear'
import { useFiltroGuardado } from './useFiltroGuardado'
import { avisoConDeshacer, useBorradoConDeshacer } from './deshacer'

const { Text } = Typography
const { RangePicker } = DatePicker

type Vista = 'abierto' | 'hecho' | 'todos'
/** Rango de fechas guardado: «los próximos 7 días» se calcula cada vez, un rango fijo va como texto. */
type Rango = 'semana' | [string, string] | null

/** ¿Pasó su fecha y sigue abierto? `hoy` en AAAA-MM-DD. */
export const estaVencido = (t: Pick<Todo, 'estado' | 'fechaLimite'>, hoy: string) =>
  t.estado === 'abierto' && !!t.fechaLimite && t.fechaLimite < hoy

/**
 * Admin › EOS › To-Dos: acciones concretas con responsable, fecha de
 * vencimiento (siempre) y prioridad. Pueden ser de un cliente y venir de un
 * rock o de un issue. Los filtros se quedan como cada quien los dejó.
 */
export default function TodosPage() {
  const yo = useAuthStore(s => s.user?.id)
  const { personas } = usePersonas()
  const abrir = useCrearEos(s => s.abrir)
  const version = useCrearEos(s => s.version)
  const { clientes, recargar: recargarClientes } = useClientes()
  const [todos, setTodos] = useState<Todo[]>([])
  const [rocks, setRocks] = useState<Rock[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [vista, setVista] = useFiltroGuardado<Vista>('todos.vista', 'abierto')
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('todos.persona', undefined)
  const [cliente, setCliente] = useFiltroGuardado<string | undefined>('todos.cliente', undefined)
  const [rango, setRango] = useFiltroGuardado<Rango>('todos.rango', null)
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState<Todo | null>(null)
  const [hoy] = useState(() => dayjs().format('YYYY-MM-DD'))
  const borrar = useBorradoConDeshacer()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [t, r, i] = await Promise.all([opsEosApi.todos.listar(), opsEosApi.rocks.listar(), opsEosApi.issues.listar()])
      setTodos(t); setRocks(r); setIssues(i)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron cargar los to-dos'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar, version])

  const [desde, hasta] = rango === 'semana'
    ? [hoy, dayjs().add(6, 'day').format('YYYY-MM-DD')]
    : rango ?? [null, null]

  const filtrados = useMemo(() => todos.filter(t =>
    (!persona || t.responsables.includes(persona))
    && deCliente(t, cliente)
    && (!desde || t.fechaLimite >= desde)
    && (!hasta || t.fechaLimite <= hasta)
    && coincide(busqueda, t),
  ), [todos, persona, cliente, desde, hasta, busqueda])
  const visibles = useMemo(() => (vista === 'todos' ? filtrados : filtrados.filter(t => t.estado === vista)), [filtrados, vista])
  const vencidos = useMemo(() => filtrados.filter(t => estaVencido(t, hoy)).length, [filtrados, hoy])
  const clientesEnUso = useMemo(() => todos.map(t => t.clienteNombre).filter((n): n is string => !!n), [todos])

  const cambiar = async (t: Todo, datos: Partial<Todo>) => {
    setTodos(prev => prev.map(x => (x.id === t.id ? { ...x, ...datos } : x)))
    try {
      const nuevo = await opsEosApi.todos.editar(t.id, datos)
      setTodos(prev => prev.map(x => (x.id === t.id ? nuevo : x)))
      return true
    } catch (e) {
      setTodos(prev => prev.map(x => (x.id === t.id ? t : x)))
      message.error(mensajeDeError(e, 'No se pudo actualizar el to-do'))
      return false
    }
  }

  const marcar = async (t: Todo, hecho: boolean) => {
    if (await cambiar(t, { estado: hecho ? 'hecho' : 'abierto' }) && hecho) {
      avisoConDeshacer('To-do hecho', () => { void cambiar({ ...t, estado: 'hecho' }, { estado: 'abierto' }) })
    }
  }

  const eliminar = (t: Todo) => borrar({
    id: t.id,
    texto: 'To-do eliminado',
    ocultar: () => setTodos(prev => prev.filter(x => x.id !== t.id)),
    restaurar: () => setTodos(prev => (prev.some(x => x.id === t.id) ? prev : [...prev, t])),
    ejecutar: () => opsEosApi.todos.eliminar(t.id),
    alFallar: e => message.error(mensajeDeError(e, 'No se pudo eliminar el to-do')),
  })

  const origen = (t: Todo) => {
    const r = t.rockId ? rocks.find(x => x.id === t.rockId) : undefined
    const i = t.issueId ? issues.find(x => x.id === t.issueId) : undefined
    if (!r && !i) return null
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
        {r && <EtiquetaNeutra><span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>Rock: {r.titulo}</span></EtiquetaNeutra>}
        {i && <EtiquetaNeutra><span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>Issue: {i.titulo}</span></EtiquetaNeutra>}
      </div>
    )
  }

  const menu = (t: Todo): MenuProps => ({
    items: [
      { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
      { type: 'divider' },
      { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
    ],
    onClick: ({ key }) => { if (key === 'editar') setEditando(t); if (key === 'eliminar') eliminar(t) },
  })

  const botonMenu = (t: Todo) => (
    <Dropdown trigger={['click']} menu={menu(t)}>
      <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
    </Dropdown>
  )

  const casilla = (t: Todo) => (
    <Checkbox checked={t.estado === 'hecho'} onChange={e => void marcar(t, e.target.checked)} aria-label={`Marcar ${t.titulo}`} />
  )

  const vence = (t: Todo) => (estaVencido(t, hoy)
    ? <EstadoPunto tono="alerta">{fechaCorta(t.fechaLimite)}</EstadoPunto>
    : <span>{fechaCorta(t.fechaLimite)}</span>)

  const nombreCliente = (t: Todo) => (t.clienteNombre
    ? <a onClick={() => setCliente(t.clienteNombre ?? undefined)} title="Ver solo este cliente">{t.clienteNombre}</a>
    : <Text type="secondary">GLL</Text>)

  const columnas: ColumnsType<Todo> = [
    { title: '', key: 'hecho', width: 44, render: (_, t) => casilla(t) },
    {
      title: 'To-do', key: 'titulo',
      render: (_, t) => (
        <div>
          <div style={{ fontWeight: 600, textDecoration: t.estado === 'hecho' ? 'line-through' : undefined, color: t.estado === 'hecho' ? colors.muted2 : undefined }}>
            {t.titulo}
          </div>
          {t.descripcion && <Text type="secondary" style={{ fontSize: 12 }}>{t.descripcion}</Text>}
          {origen(t)}
        </div>
      ),
    },
    { title: 'Prioridad', key: 'prioridad', width: 100, render: (_, t) => <CeldaPrioridad valor={t.prioridad} onGuardar={p => void cambiar(t, { prioridad: p })} /> },
    { title: 'Cliente', key: 'cliente', width: 160, render: (_, t) => nombreCliente(t) },
    {
      title: 'Responsables', key: 'resp', width: 130,
      render: (_, t) => <CeldaResponsables ids={t.responsables} personas={personas} onGuardar={ids => void cambiar(t, { responsables: ids })} />,
    },
    {
      title: 'Vence', key: 'fecha', width: 140,
      render: (_, t) => (
        <CeldaFecha valor={t.fechaLimite} obligatoria vencida={estaVencido(t, hoy)} onGuardar={f => f && void cambiar(t, { fechaLimite: f })} />
      ),
    },
    { title: '', key: 'acciones', width: 48, render: (_, t) => botonMenu(t) },
  ]

  const tarjeta = (t: Todo) => (
    <TarjetaEos
      izquierda={casilla(t)}
      titulo={t.titulo}
      tachado={t.estado === 'hecho'}
      detalle={t.descripcion}
      pie={(
        <>
          {vence(t)}
          <EtiquetaPrioridad valor={t.prioridad} />
          {nombreCliente(t)}
          <Responsables ids={t.responsables} personas={personas} />
        </>
      )}
      acciones={botonMenu(t)}
    />
  )

  const textoRango = rango === 'semana'
    ? 'Próximos 7 días'
    : rango ? `Vence: ${fechaCorta(rango[0])} a ${fechaCorta(rango[1])}` : ''
  const activos: FiltroActivo[] = [
    ...(persona
      ? [{ clave: 'persona', etiqueta: persona === yo ? 'Mis to-dos' : `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }]
      : []),
    ...(cliente
      ? [{ clave: 'cliente', etiqueta: `Cliente: ${cliente === SIN_CLIENTE ? 'GLL' : cliente}`, onQuitar: () => setCliente(undefined) }]
      : []),
    ...(rango ? [{ clave: 'rango', etiqueta: textoRango, onQuitar: () => setRango(null) }] : []),
  ]
  const hayFiltros = activos.length > 0 || !!busqueda.trim()
  const quitarFiltros = () => { setPersona(undefined); setCliente(undefined); setRango(null); setBusqueda('') }
  const nuevo = () => abrir('todo', {
    ...(yo ? { responsables: [yo] } : {}),
    ...(cliente && cliente !== SIN_CLIENTE ? { cliente } : {}),
  })

  const vacio = hayFiltros
    ? { titulo: 'No hay to-dos con estos filtros', accion: <Button onClick={quitarFiltros}>Quitar filtros</Button> }
    : vista === 'abierto'
      ? { titulo: 'Todo al día', descripcion: 'No hay to-dos abiertos.', accion: <Button icon={<PlusOutlined />} onClick={nuevo}>Nuevo to-do</Button> }
      : { titulo: 'No hay to-dos en esta lista' }

  return (
    <div>
      <EncabezadoEos
        icono={<CheckSquareOutlined />}
        titulo="To-Dos"
        ayuda="Acciones de una o dos semanas, cada una con responsable y fecha."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Nuevo to-do</Button>}
      />

      <BarraFiltros
        busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar to-do' }}
        activos={activos}
        acciones={vencidos > 0 ? <EstadoPunto tono="alerta">{vencidos} vencido{vencidos === 1 ? '' : 's'}</EstadoPunto> : undefined}
      >
        <Segmented
          value={vista}
          onChange={v => setVista(v as Vista)}
          options={[{ value: 'abierto', label: 'Abiertos' }, { value: 'hecho', label: 'Hechos' }, { value: 'todos', label: 'Todos' }]}
        />
        {yo && (
          <Button icon={<UserOutlined />} type={persona === yo ? 'primary' : 'default'} onClick={() => setPersona(persona === yo ? undefined : yo)}>
            Mis to-dos
          </Button>
        )}
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <FiltroCliente clientes={clientes} enUso={clientesEnUso} value={cliente} onChange={setCliente} />
        <RangePicker
          value={rango && rango !== 'semana' ? [dayjs(rango[0]), dayjs(rango[1])] : null}
          onChange={v => setRango(v && v[0] && v[1] ? [v[0].format('YYYY-MM-DD'), v[1].format('YYYY-MM-DD')] : null)}
          format="DD/MM/YYYY"
          placeholder={['Vence desde', 'hasta']}
          allowClear
          presets={[
            { label: 'Esta semana', value: [dayjs().startOf('week'), dayjs().endOf('week')] },
            { label: 'Este mes', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
          ]}
        />
        <Button type={rango === 'semana' ? 'primary' : 'default'} onClick={() => setRango(rango === 'semana' ? null : 'semana')}>
          Próximos 7 días
        </Button>
      </BarraFiltros>

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Todo>
        vacio={vacio}
        rowKey="id"
        loading={cargando && !todos.length}
        dataSource={visibles}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 900 }}
      />

      <FormularioTodo
        abierto={editando}
        personas={personas}
        clientes={clientes}
        rocks={rocks}
        issues={issues}
        onCerrar={() => setEditando(null)}
        onGuardado={t => { setEditando(null); setTodos(prev => prev.map(x => (x.id === t.id ? t : x))); void recargarClientes() }}
      />
    </div>
  )
}
