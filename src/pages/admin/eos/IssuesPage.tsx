import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Dropdown, Segmented, Tabs, Typography, message } from 'antd'
import type { MenuProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ArrowDownOutlined, ArrowUpOutlined, CheckCircleOutlined, DeleteOutlined, EditOutlined, IssuesCloseOutlined, MoreOutlined,
  PlusOutlined, StopOutlined, SwapOutlined, UndoOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { opsEosApi, type EstadoIssue, type Issue, type PlazoIssue, type Todo } from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { BarraFiltros, EstadoPunto, TablaLista, mensajeDeError, type FiltroActivo } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import {
  EncabezadoEos, EtiquetaPrioridad, FiltroCliente, FiltroPersona, PRIORIDADES, Responsables, SIN_CLIENTE, TarjetaEos, coincide,
  deCliente, fechaCorta, nombreDe, useClientes, usePersonas, EtiquetaEmpresa, useVeEmpresa,
} from './comunes'
import { CeldaFecha, CeldaPrioridad, CeldaResponsables, FiltroEmpresa, filtraEmpresa, type VistaEmpresa } from './celdas'
import { FormularioIssue, PanelResolverIssue } from './formularios'
import { useCrearEos } from './estadoCrear'
import { useFiltroGuardado } from './useFiltroGuardado'
import { useArrastre } from './arrastre'
import { porPosicion, posicionAlMover, posicionUnLugar } from './orden'
import { avisoConDeshacer, useBorradoConDeshacer } from './deshacer'

const { Text } = Typography

export const PRIORIDAD = PRIORIDADES

/**
 * Admin › EOS › Issues: lo que nos frena, escrito para resolverlo juntos con
 * IDS (identificar, discutir, solucionar). Los abiertos van numerados en el
 * orden que el equipo les da arrastrando: en la reunión se toman los tres
 * primeros. Al resolver uno se deja, en el mismo paso, el to-do que sigue.
 */
export default function IssuesPage() {
  const yo = useAuthStore(s => s.user?.id)
  const { personas } = usePersonas()
  const abrir = useCrearEos(s => s.abrir)
  const version = useCrearEos(s => s.version)
  const { clientes, recargar: recargarClientes } = useClientes()
  const [issues, setIssues] = useState<Issue[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [plazo, setPlazo] = useFiltroGuardado<PlazoIssue>('issues.plazo', 'corto')
  const [estado, setEstado] = useFiltroGuardado<EstadoIssue>('issues.estado', 'abierto')
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('issues.persona', undefined)
  const [cliente, setCliente] = useFiltroGuardado<string | undefined>('issues.cliente', undefined)
  const veEmpresa = useVeEmpresa()
  const [vistaEmpresa, setVistaEmpresa] = useFiltroGuardado<VistaEmpresa>('issues.empresa', 'todo')
  const [busqueda, setBusqueda] = useState('')
  const [hoy] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [editando, setEditando] = useState<Issue | null>(null)
  const [resolviendo, setResolviendo] = useState<Issue | null>(null)
  const borrar = useBorradoConDeshacer()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setIssues(await opsEosApi.issues.listar())
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron cargar los issues'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar, version])

  /** Los abiertos de cada plazo en su orden: de aquí sale el número 1, 2, 3. */
  const abiertos = useMemo(() => {
    const de = (p: PlazoIssue) => issues.filter(i => i.plazo === p && i.estado === 'abierto').sort(porPosicion)
    return { corto: de('corto'), largo: de('largo') }
  }, [issues])
  const rango = (i: Issue) => abiertos[i.plazo].findIndex(x => x.id === i.id) + 1

  const visibles = useMemo(() => {
    const lista = estado === 'abierto'
      ? abiertos[plazo]
      : issues.filter(i => i.plazo === plazo && i.estado === estado)
        .sort((a, b) => String(b.resueltoAt ?? b.updatedAt).localeCompare(String(a.resueltoAt ?? a.updatedAt)))
    return lista.filter(i => (!persona || i.responsables.includes(persona)) && deCliente(i, cliente)
      && (!veEmpresa || filtraEmpresa(vistaEmpresa, i.empresa)) && coincide(busqueda, i))
  }, [issues, abiertos, plazo, estado, persona, cliente, busqueda, veEmpresa, vistaEmpresa])

  const clientesEnUso = useMemo(() => issues.map(i => i.clienteNombre).filter((n): n is string => !!n), [issues])

  const cambiar = async (i: Issue, datos: Partial<Issue>) => {
    setIssues(prev => prev.map(x => (x.id === i.id ? { ...x, ...datos } : x)))
    try {
      const nuevo = await opsEosApi.issues.editar(i.id, datos)
      setIssues(prev => prev.map(x => (x.id === i.id ? nuevo : x)))
      return true
    } catch (e) {
      setIssues(prev => prev.map(x => (x.id === i.id ? i : x)))
      message.error(mensajeDeError(e, 'No se pudo actualizar el issue'))
      return false
    }
  }

  const mover = (id: string, destino: string) => {
    const i = issues.find(x => x.id === id)
    if (!i || i.estado !== 'abierto') return
    const pos = posicionAlMover(abiertos[i.plazo], id, destino)
    if (pos !== null) void cambiar(i, { posicion: pos })
  }

  const unLugar = (i: Issue, dir: -1 | 1) => {
    const pos = posicionUnLugar(abiertos[i.plazo], i.id, dir)
    if (pos !== null) void cambiar(i, { posicion: pos })
  }

  const { asa, propsFila } = useArrastre(mover, estado === 'abierto')

  const alResolver = (anterior: Issue, resuelto: Issue, todo: Todo | null) => {
    setResolviendo(null)
    setIssues(prev => prev.map(x => (x.id === resuelto.id ? resuelto : x)))
    avisoConDeshacer(todo ? 'Issue resuelto y to-do creado' : 'Issue resuelto. ¡Bien hecho!', async () => {
      if (await cambiar(resuelto, { estado: 'abierto', solucion: anterior.solucion })) {
        if (todo) await opsEosApi.todos.eliminar(todo.id).catch(e => message.error(mensajeDeError(e, 'No se pudo quitar el to-do')))
      }
    })
  }

  const descartar = async (i: Issue) => {
    if (await cambiar(i, { estado: 'descartado' })) {
      avisoConDeshacer('Issue descartado', () => { void cambiar({ ...i, estado: 'descartado' }, { estado: 'abierto' }) })
    }
  }

  const eliminar = (i: Issue) => borrar({
    id: i.id,
    texto: 'Issue eliminado',
    ocultar: () => setIssues(prev => prev.filter(x => x.id !== i.id)),
    restaurar: () => setIssues(prev => (prev.some(x => x.id === i.id) ? prev : [...prev, i])),
    ejecutar: () => opsEosApi.issues.eliminar(i.id),
    alFallar: e => message.error(mensajeDeError(e, 'No se pudo eliminar el issue')),
  })

  const menu = (i: Issue, conResolver = false): MenuProps => ({
    items: [
      { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
      ...(conResolver && i.estado === 'abierto' ? [{ key: 'resolver', icon: <CheckCircleOutlined />, label: 'Resolver' }] : []),
      { key: 'plazo', icon: <SwapOutlined />, label: i.plazo === 'corto' ? 'Pasar a largo plazo' : 'Pasar a corto plazo' },
      ...(i.estado === 'abierto'
        ? [
            { type: 'divider' as const },
            { key: 'subir', icon: <ArrowUpOutlined />, label: 'Subir' },
            { key: 'bajar', icon: <ArrowDownOutlined />, label: 'Bajar' },
          ]
        : []),
      i.estado === 'abierto'
        ? { key: 'descartar', icon: <StopOutlined />, label: 'Descartar' }
        : { key: 'reabrir', icon: <UndoOutlined />, label: 'Reabrir' },
      { type: 'divider' },
      { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'editar') setEditando(i)
      if (key === 'resolver') setResolviendo(i)
      if (key === 'plazo') void cambiar(i, { plazo: i.plazo === 'corto' ? 'largo' : 'corto' })
      if (key === 'subir') unLugar(i, -1)
      if (key === 'bajar') unLugar(i, 1)
      if (key === 'descartar') void descartar(i)
      if (key === 'reabrir') void cambiar(i, { estado: 'abierto' })
      if (key === 'eliminar') eliminar(i)
    },
  })

  const botonMenu = (i: Issue, conResolver = false) => (
    <Dropdown trigger={['click']} menu={menu(i, conResolver)}>
      <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
    </Dropdown>
  )

  const vence = (i: Issue) => (i.estado === 'abierto' && i.fechaLimite < hoy
    ? <EstadoPunto tono="alerta">{fechaCorta(i.fechaLimite)}</EstadoPunto>
    : <span>{fechaCorta(i.fechaLimite)}</span>)

  const nombreCliente = (i: Issue) => (i.clienteNombre
    ? <a onClick={() => setCliente(i.clienteNombre ?? undefined)} title="Ver solo este cliente">{i.clienteNombre}</a>
    : <Text type="secondary">GLL</Text>)

  const numero = (i: Issue) => (
    <span style={{ fontWeight: 600, color: rango(i) <= 3 ? colors.ink : colors.muted, fontVariantNumeric: 'tabular-nums' }}>{rango(i)}</span>
  )

  const columnas: ColumnsType<Issue> = [
    ...(estado === 'abierto'
      ? [
          { title: '', key: 'asa', width: 36, render: (_: unknown, i: Issue) => asa(i.id) },
          { title: '#', key: 'rango', width: 44, render: (_: unknown, i: Issue) => numero(i) },
        ]
      : []),
    {
      title: 'Issue', key: 'titulo',
      render: (_, i) => (
        <div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>{i.titulo}</span>
            {i.empresa && <EtiquetaEmpresa />}
          </div>
          {i.descripcion && <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'pre-line' }}>{i.descripcion}</Text>}
          {i.estado === 'resuelto' && i.solucion && (
            <div style={{ fontSize: 12, marginTop: 4 }}><Text type="success">Solución: </Text>{i.solucion}</div>
          )}
        </div>
      ),
    },
    { title: 'Prioridad', key: 'prioridad', width: 100, render: (_, i) => <CeldaPrioridad valor={i.prioridad} onGuardar={p => void cambiar(i, { prioridad: p })} /> },
    { title: 'Cliente', key: 'cliente', width: 150, render: (_, i) => nombreCliente(i) },
    {
      title: 'Responsables', key: 'resp', width: 130,
      render: (_, i) => (
        <CeldaResponsables ids={i.responsables} personas={personas} soloSuperAdmin={i.empresa} onGuardar={ids => void cambiar(i, { responsables: ids })} />
      ),
    },
    estado === 'resuelto'
      ? { title: 'Resuelto', key: 'fecha', width: 110, render: (_, i) => fechaCorta(i.resueltoAt) }
      : {
          title: 'Vence', key: 'fecha', width: 140,
          render: (_, i) => (
            <CeldaFecha valor={i.fechaLimite} obligatoria vencida={i.estado === 'abierto' && i.fechaLimite < hoy}
              onGuardar={f => f && void cambiar(i, { fechaLimite: f })} />
          ),
        },
    {
      title: '', key: 'acciones', width: 150,
      render: (_, i) => (
        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
          {i.estado === 'abierto' && (
            <Button size="small" icon={<CheckCircleOutlined />} onClick={() => setResolviendo(i)}>Resolver</Button>
          )}
          {botonMenu(i)}
        </div>
      ),
    },
  ]

  const tarjeta = (i: Issue) => (
    <TarjetaEos
      izquierda={i.estado === 'abierto' ? numero(i) : undefined}
      titulo={i.empresa ? <span>{i.titulo} <EtiquetaEmpresa /></span> : i.titulo}
      detalle={i.estado === 'resuelto' && i.solucion ? `Solución: ${i.solucion}` : i.descripcion}
      pie={(
        <>
          <EtiquetaPrioridad valor={i.prioridad} />
          {i.estado === 'resuelto' ? <Text type="secondary">Resuelto {fechaCorta(i.resueltoAt)}</Text> : vence(i)}
          {nombreCliente(i)}
          <Responsables ids={i.responsables} personas={personas} />
        </>
      )}
      acciones={botonMenu(i, true)}
    />
  )

  const activos: FiltroActivo[] = [
    ...(persona ? [{ clave: 'persona', etiqueta: `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }] : []),
    ...(cliente
      ? [{ clave: 'cliente', etiqueta: `Cliente: ${cliente === SIN_CLIENTE ? 'GLL' : cliente}`, onQuitar: () => setCliente(undefined) }]
      : []),
    ...(veEmpresa && vistaEmpresa !== 'todo'
      ? [{ clave: 'empresa', etiqueta: vistaEmpresa === 'empresa' ? 'Solo de empresa' : 'Solo del equipo', onQuitar: () => setVistaEmpresa('todo') }]
      : []),
  ]
  const hayFiltros = activos.length > 0 || !!busqueda.trim()
  const quitarFiltros = () => { setPersona(undefined); setCliente(undefined); setVistaEmpresa('todo'); setBusqueda('') }
  const nuevo = () => abrir('issue', {
    plazo,
    ...(yo ? { responsables: [yo] } : {}),
    ...(cliente && cliente !== SIN_CLIENTE ? { cliente } : {}),
  })

  const vacio = hayFiltros
    ? { titulo: 'No hay issues con estos filtros', accion: <Button onClick={quitarFiltros}>Quitar filtros</Button> }
    : estado === 'abierto'
      ? {
          titulo: 'Nada por resolver aquí',
          descripcion: 'Cuando algo nos frene, anótalo como issue para verlo juntos en la reunión.',
          accion: <Button icon={<PlusOutlined />} onClick={nuevo}>Nuevo issue</Button>,
        }
      : { titulo: estado === 'resuelto' ? 'Todavía no hay issues resueltos' : 'No hay issues descartados' }

  return (
    <div>
      <EncabezadoEos
        icono={<IssuesCloseOutlined />}
        titulo="Issues"
        ayuda="Lo que nos frena, en el orden en que lo vamos a resolver: identificar, discutir y solucionar."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Nuevo issue</Button>}
      />

      <Tabs
        activeKey={plazo}
        onChange={k => setPlazo(k as PlazoIssue)}
        items={[
          { key: 'corto', label: `Corto plazo (${abiertos.corto.length})` },
          { key: 'largo', label: `Largo plazo (${abiertos.largo.length})` },
        ]}
      />

      <BarraFiltros busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar issue' }} activos={activos}>
        <Segmented
          value={estado}
          onChange={v => setEstado(v as EstadoIssue)}
          options={[{ value: 'abierto', label: 'Abiertos' }, { value: 'resuelto', label: 'Resueltos' }, { value: 'descartado', label: 'Descartados' }]}
        />
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <FiltroCliente clientes={clientes} enUso={clientesEnUso} value={cliente} onChange={setCliente} />
        {veEmpresa && <FiltroEmpresa value={vistaEmpresa} onChange={setVistaEmpresa} />}
      </BarraFiltros>

      {estado === 'abierto' && abiertos[plazo].length > 1 && !hayFiltros && (
        <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: -6, marginBottom: 12 }}>
          Arrastra los issues por los seis puntos para ordenarlos. En la reunión se resuelven primero los tres de arriba.
        </Text>
      )}

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Issue>
        vacio={vacio}
        rowKey="id"
        loading={cargando && !issues.length}
        dataSource={visibles}
        columns={columnas}
        onRow={i => propsFila(i.id)}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 960 }}
      />

      <FormularioIssue
        abierto={editando}
        personas={personas}
        clientes={clientes}
        onCerrar={() => setEditando(null)}
        onGuardado={i => { setEditando(null); setIssues(prev => prev.map(x => (x.id === i.id ? i : x))); void recargarClientes() }}
      />

      <PanelResolverIssue
        issue={resolviendo}
        personas={personas}
        onCerrar={() => setResolviendo(null)}
        onResuelto={(resuelto, todo) => resolviendo && alResolver(resolviendo, resuelto, todo)}
      />
    </div>
  )
}
