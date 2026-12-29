import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Dropdown, Segmented, Select, Typography, message } from 'antd'
import type { MenuProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, FlagOutlined, IssuesCloseOutlined, MoreOutlined,
  PlusOutlined, StopOutlined, UndoOutlined,
} from '@ant-design/icons'
import { opsEosApi, type EstadoRock, type EstadoRockSemana, type Hito, type Rock } from '../../../api/opsEos'
import dayjs from 'dayjs'
import { useAuthStore } from '../../../store/authStore'
import { BarraFiltros, EstadoPunto, TablaLista, mensajeDeError, type FiltroActivo } from '../../../components/ui'
import type { Tono } from '../../../styles/theme'
import {
  EncabezadoEos, EtiquetaEmpresa, FiltroPersona, Responsables, TarjetaEos, coincide, fechaCorta, nombreDe, usePersonas, useVeEmpresa,
} from './comunes'
import { CeldaFecha, CeldaResponsables, FiltroEmpresa, HistorialRock, filtraEmpresa, type VistaEmpresa } from './celdas'
import { FormularioRock } from './formularios'
import { useCrearEos } from './estadoCrear'
import { useFiltroGuardado } from './useFiltroGuardado'
import { useArrastre } from './arrastre'
import { posicionAlMover, posicionUnLugar, porPosicion } from './orden'
import { avisoConDeshacer, useBorradoConDeshacer } from './deshacer'
import { AvanceHitos, HitosRock } from './hitos'

export { trimestreDe } from './formularios'

const { Text } = Typography

export const ESTADO_ROCK: Record<EstadoRock, { texto: string; tono: Tono }> = {
  en_camino:       { texto: 'En camino', tono: 'bien' },
  fuera_de_camino: { texto: 'Fuera de camino', tono: 'alerta' },
  hecha:           { texto: 'Hecha', tono: 'bien' },
  descartada:      { texto: 'Descartada', tono: 'neutro' },
}

const ESTADOS_ACTIVOS: EstadoRock[] = ['en_camino', 'fuera_de_camino', 'hecha']

/** «Q1-2027» como número que ordena en el tiempo: Q4-2026 va antes que Q1-2027. */
export const claveTrimestre = (q: string) => {
  const m = /^Q([1-4])-(\d{4})$/.exec(q)
  return m ? Number(m[2]) * 10 + Number(m[1]) : 0
}

/** Orden de la lista: por trimestre, los descartados al final y luego el orden del equipo. */
const ordenRocks = (a: Rock, b: Rock) =>
  claveTrimestre(a.trimestre) - claveTrimestre(b.trimestre)
  || Number(a.estado === 'descartada') - Number(b.estado === 'descartada')
  || porPosicion(a, b)

/**
 * Admin › EOS › Rocks: las prioridades de 90 días. Cada semana se dice si van
 * en camino o no; un rock fuera de camino se vuelve issue con un clic.
 */
export default function RocksPage() {
  const yo = useAuthStore(s => s.user?.id)
  const { personas } = usePersonas()
  const abrir = useCrearEos(s => s.abrir)
  const version = useCrearEos(s => s.version)
  const [rocks, setRocks] = useState<Rock[]>([])
  const [hitos, setHitos] = useState<Hito[]>([])
  const [estados, setEstados] = useState<EstadoRockSemana[]>([])
  const veEmpresa = useVeEmpresa()
  const [vistaEmpresa, setVistaEmpresa] = useFiltroGuardado<VistaEmpresa>('rocks.empresa', 'todo')
  const [abiertos, setAbiertos] = useState<string[]>([])
  const [hoy] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [trimestre, setTrimestre] = useFiltroGuardado<string>('rocks.trimestre', 'todos')
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('rocks.persona', undefined)
  const [verDescartadas, setVerDescartadas] = useFiltroGuardado<boolean>('rocks.descartadas', false)
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState<Rock | null>(null)
  const borrar = useBorradoConDeshacer()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [r, h, e] = await Promise.all([
        opsEosApi.rocks.listar(),
        opsEosApi.hitos.listar().catch(() => [] as Hito[]),
        opsEosApi.estadosRocks().catch(() => [] as EstadoRockSemana[]),
      ])
      setRocks(r)
      setHitos(h)
      setEstados(e)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron cargar los rocks'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar, version])

  const ordenados = useMemo(() => [...rocks].sort(ordenRocks), [rocks])
  const trimestres = useMemo(() => [...new Set(rocks.map(r => r.trimestre))].sort((a, b) => claveTrimestre(a) - claveTrimestre(b)), [rocks])
  const visibles = useMemo(() => ordenados.filter(r =>
    (trimestre === 'todos' || r.trimestre === trimestre)
    && (verDescartadas || r.estado !== 'descartada')
    && (!persona || r.responsables.includes(persona))
    && (!veEmpresa || filtraEmpresa(vistaEmpresa, r.empresa))
    && coincide(busqueda, r),
  ), [ordenados, trimestre, verDescartadas, persona, busqueda, veEmpresa, vistaEmpresa])

  const cambiar = async (r: Rock, datos: Partial<Rock>) => {
    setRocks(prev => prev.map(x => (x.id === r.id ? { ...x, ...datos } : x)))
    try {
      const nuevo = await opsEosApi.rocks.editar(r.id, datos)
      setRocks(prev => prev.map(x => (x.id === r.id ? nuevo : x)))
      if (datos.estado) void opsEosApi.estadosRocks().then(setEstados).catch(() => undefined)
      return true
    } catch (e) {
      setRocks(prev => prev.map(x => (x.id === r.id ? r : x)))
      message.error(mensajeDeError(e, 'No se pudo actualizar el rock'))
      return false
    }
  }

  const grupoDe = (r: Rock) => ordenados.filter(x => x.trimestre === r.trimestre)

  /** Mover dentro del mismo trimestre: el orden es por trimestre. */
  const mover = (id: string, destino: string) => {
    const r = rocks.find(x => x.id === id)
    const d = rocks.find(x => x.id === destino)
    if (!r || !d) return
    if (r.trimestre !== d.trimestre) { void message.info('Los rocks se ordenan dentro de su trimestre'); return }
    const pos = posicionAlMover(grupoDe(r), id, destino)
    if (pos !== null) void cambiar(r, { posicion: pos })
  }

  const unLugar = (r: Rock, dir: -1 | 1) => {
    const pos = posicionUnLugar(grupoDe(r), r.id, dir)
    if (pos !== null) void cambiar(r, { posicion: pos })
  }

  const { asa, propsFila } = useArrastre(mover)

  const hitosDe = (id: string) => hitos.filter(h => h.rockId === id)
  const alternar = (id: string) => setAbiertos(a => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]))
  const cambiarHitos = (rockId: string) => (cambiar: (lista: Hito[]) => Hito[]) =>
    setHitos(prev => [...prev.filter(h => h.rockId !== rockId), ...cambiar(prev.filter(h => h.rockId === rockId))])
  const listaHitos = (r: Rock) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <HistorialRock registros={estados.filter(e => e.rockId === r.id)} hoy={hoy} />
      <HitosRock rockId={r.id} hitos={hitosDe(r.id)} hoy={hoy} onCambio={cambiarHitos(r.id)} />
    </div>
  )

  const crearIssue = (r: Rock) => abrir('issue', {
    titulo: `Rock fuera de camino: ${r.titulo}`.slice(0, 300),
    responsables: r.responsables,
    prioridad: 1,
    plazo: 'corto',
    empresa: r.empresa,
  })

  const descartar = async (r: Rock) => {
    const estado = r.estado
    if (await cambiar(r, { estado: 'descartada' })) {
      avisoConDeshacer('Rock descartado', () => { void cambiar({ ...r, estado: 'descartada' }, { estado }) })
    }
  }

  const eliminar = (r: Rock) => borrar({
    id: r.id,
    texto: 'Rock eliminado',
    ocultar: () => setRocks(prev => prev.filter(x => x.id !== r.id)),
    restaurar: () => setRocks(prev => (prev.some(x => x.id === r.id) ? prev : [...prev, r])),
    ejecutar: () => opsEosApi.rocks.eliminar(r.id),
    alFallar: e => message.error(mensajeDeError(e, 'No se pudo eliminar el rock')),
  })

  const menu = (r: Rock, conEstados = false): MenuProps => ({
    items: [
      { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
      { key: 'issue', icon: <IssuesCloseOutlined />, label: 'Crear issue' },
      ...(conEstados && r.estado !== 'descartada'
        ? [
            { type: 'divider' as const },
            ...ESTADOS_ACTIVOS.filter(e => e !== r.estado).map(e => ({ key: `estado:${e}`, label: `Marcar ${ESTADO_ROCK[e].texto.toLowerCase()}` })),
          ]
        : []),
      { type: 'divider' },
      { key: 'subir', icon: <ArrowUpOutlined />, label: 'Subir' },
      { key: 'bajar', icon: <ArrowDownOutlined />, label: 'Bajar' },
      r.estado === 'descartada'
        ? { key: 'restaurar', icon: <UndoOutlined />, label: 'Volver a en camino' }
        : { key: 'descartar', icon: <StopOutlined />, label: 'Descartar' },
      { type: 'divider' },
      { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'editar') setEditando(r)
      if (key === 'issue') crearIssue(r)
      if (key.startsWith('estado:')) void cambiar(r, { estado: key.slice(7) as EstadoRock })
      if (key === 'subir') unLugar(r, -1)
      if (key === 'bajar') unLugar(r, 1)
      if (key === 'descartar') void descartar(r)
      if (key === 'restaurar') void cambiar(r, { estado: 'en_camino' })
      if (key === 'eliminar') eliminar(r)
    },
  })

  const botonMenu = (r: Rock, conEstados = false) => (
    <Dropdown trigger={['click']} menu={menu(r, conEstados)}>
      <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
    </Dropdown>
  )

  const atajoIssue = (r: Rock) => (r.estado === 'fuera_de_camino'
    ? (
      <Button type="link" size="small" icon={<IssuesCloseOutlined />} onClick={() => crearIssue(r)} style={{ paddingInline: 0 }}>
        Crear issue
      </Button>
    )
    : null)

  const columnas: ColumnsType<Rock> = [
    { title: '', key: 'asa', width: 36, render: (_, r) => asa(r.id) },
    {
      title: 'Rock', key: 'titulo',
      render: (_, r) => (
        <div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, textDecoration: r.estado === 'descartada' ? 'line-through' : undefined }}>{r.titulo}</span>
            {r.empresa && <EtiquetaEmpresa />}
          </div>
          {r.descripcion && <Text type="secondary" style={{ fontSize: 12 }}>{r.descripcion}</Text>}
          <div><AvanceHitos hitos={hitosDe(r.id)} onClick={() => alternar(r.id)} /></div>
          {atajoIssue(r) && <div>{atajoIssue(r)}</div>}
        </div>
      ),
    },
    {
      title: 'Responsables', key: 'resp', width: 130,
      render: (_, r) => (
        <CeldaResponsables ids={r.responsables} personas={personas} soloSuperAdmin={r.empresa} onGuardar={ids => void cambiar(r, { responsables: ids })} />
      ),
    },
    { title: 'Trimestre', dataIndex: 'trimestre', key: 'trimestre', width: 100 },
    {
      title: 'Fecha límite', key: 'fecha', width: 140,
      render: (_, r) => <CeldaFecha valor={r.fechaLimite} onGuardar={f => void cambiar(r, { fechaLimite: f })} />,
    },
    {
      title: 'Estado', key: 'estado', width: 300,
      render: (_, r) => r.estado === 'descartada'
        ? <EstadoPunto tono="neutro">Descartada</EstadoPunto>
        : (
          <Segmented
            size="small"
            value={r.estado}
            onChange={v => void cambiar(r, { estado: v as EstadoRock })}
            options={ESTADOS_ACTIVOS.map(e => ({ value: e, label: ESTADO_ROCK[e].texto }))}
          />
        ),
    },
    { title: '', key: 'acciones', width: 48, render: (_, r) => botonMenu(r) },
  ]

  const tarjeta = (r: Rock) => (
    <TarjetaEos
      titulo={r.empresa ? <span>{r.titulo} <EtiquetaEmpresa /></span> : r.titulo}
      tachado={r.estado === 'descartada'}
      detalle={r.descripcion}
      pie={(
        <>
          <EstadoPunto tono={ESTADO_ROCK[r.estado].tono}>{ESTADO_ROCK[r.estado].texto}</EstadoPunto>
          <Text type="secondary">{r.trimestre}{r.fechaLimite ? ` · ${fechaCorta(r.fechaLimite)}` : ''}</Text>
          <Responsables ids={r.responsables} personas={personas} />
          {atajoIssue(r)}
          <div style={{ width: '100%' }}>
            <AvanceHitos hitos={hitosDe(r.id)} onClick={() => alternar(r.id)} />
            {abiertos.includes(r.id) && listaHitos(r)}
          </div>
        </>
      )}
      acciones={botonMenu(r, true)}
    />
  )

  const activos: FiltroActivo[] = [
    ...(trimestre !== 'todos' ? [{ clave: 'trimestre', etiqueta: `Trimestre: ${trimestre}`, onQuitar: () => setTrimestre('todos') }] : []),
    ...(persona ? [{ clave: 'persona', etiqueta: `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }] : []),
    ...(verDescartadas ? [{ clave: 'descartadas', etiqueta: 'Con descartados', onQuitar: () => setVerDescartadas(false) }] : []),
    ...(veEmpresa && vistaEmpresa !== 'todo'
      ? [{ clave: 'empresa', etiqueta: vistaEmpresa === 'empresa' ? 'Solo de empresa' : 'Solo del equipo', onQuitar: () => setVistaEmpresa('todo') }]
      : []),
  ]
  const quitarFiltros = () => { setTrimestre('todos'); setPersona(undefined); setVerDescartadas(false); setVistaEmpresa('todo'); setBusqueda('') }
  const nuevo = () => abrir('rock', yo ? { responsables: [yo] } : {})

  return (
    <div>
      <EncabezadoEos
        icono={<FlagOutlined />}
        titulo="Rocks"
        ayuda="Las prioridades de 90 días. Cada semana decimos si van en camino."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Nuevo rock</Button>}
      />

      <BarraFiltros busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar rock' }} activos={activos}>
        <Select
          value={trimestre}
          onChange={setTrimestre}
          style={{ width: 170 }}
          aria-label="Trimestre"
          options={[{ value: 'todos', label: 'Todos los trimestres' }, ...trimestres.map(q => ({ value: q, label: q }))]}
        />
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        {veEmpresa && <FiltroEmpresa value={vistaEmpresa} onChange={setVistaEmpresa} />}
        <Checkbox checked={verDescartadas} onChange={e => setVerDescartadas(e.target.checked)}>Ver descartados</Checkbox>
      </BarraFiltros>

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Rock>
        vacio={rocks.length === 0
          ? {
              titulo: 'Todavía no hay rocks',
              descripcion: 'Las prioridades de 90 días del equipo. Créalas una por una o carga el plan desde el Resumen.',
              accion: <Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Crear el primer rock</Button>,
            }
          : { titulo: 'No hay rocks con estos filtros', accion: <Button onClick={quitarFiltros}>Quitar filtros</Button> }}
        rowKey="id"
        loading={cargando && !rocks.length}
        dataSource={visibles}
        columns={columnas}
        onRow={r => propsFila(r.id)}
        expandable={{
          expandedRowKeys: abiertos,
          onExpand: (_, r) => alternar(r.id),
          expandedRowRender: listaHitos,
          showExpandColumn: false,
        }}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 900 }}
      />

      <FormularioRock
        abierto={editando}
        personas={personas}
        onCerrar={() => setEditando(null)}
        onGuardado={r => { setEditando(null); setRocks(prev => prev.map(x => (x.id === r.id ? r : x))) }}
      />
    </div>
  )
}
