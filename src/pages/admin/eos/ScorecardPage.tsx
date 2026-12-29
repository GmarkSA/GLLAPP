import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Dropdown, Tooltip, Typography, message } from 'antd'
import type { MenuProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, InboxOutlined, IssuesCloseOutlined, LineChartOutlined,
  MoreOutlined, PlusOutlined, UndoOutlined,
} from '@ant-design/icons'
import { opsEosApi, type Medible, type Scorecard } from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { BarraFiltros, TablaLista, mensajeDeError, type FiltroActivo } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import { EncabezadoEos, FiltroPersona, TarjetaEos, coincide, nombreDe, usePersonas } from './comunes'
import { FormularioMedible } from './formularios'
import { useCrearEos } from './estadoCrear'
import { useFiltroGuardado } from './useFiltroGuardado'
import { useArrastre } from './arrastre'
import { porPosicion, posicionAlMover, posicionUnLugar } from './orden'
import { useBorradoConDeshacer } from './deshacer'
import { cumpleMeta, etiquetaSemana, formatoValor, fueraDeMeta, promedio, textoMeta } from './scorecard'
import { CeldaValor } from './CeldaValor'

const { Text } = Typography

/**
 * Admin › EOS › Scorecard: los números de cada semana contra su meta. Cada
 * medible tiene un responsable; lo que sale en rojo se vuelve issue con un
 * clic para verlo en la reunión.
 */
export default function ScorecardPage() {
  const yo = useAuthStore(s => s.user?.id)
  const { personas } = usePersonas()
  const abrir = useCrearEos(s => s.abrir)
  const version = useCrearEos(s => s.version)
  const [datos, setDatos] = useState<Scorecard | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('scorecard.persona', undefined)
  const [verArchivados, setVerArchivados] = useFiltroGuardado<boolean>('scorecard.archivados', false)
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState<Medible | 'nuevo' | null>(null)
  const [cambios, setCambios] = useState<Array<{ medible: string; semana: string; antes: number | null }>>([])
  const borrar = useBorradoConDeshacer()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setDatos(await opsEosApi.scorecard(13, verArchivados))
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cargar el Scorecard'))
    } finally {
      setCargando(false)
    }
  }, [verArchivados])

  useEffect(() => { void cargar() }, [cargar, version])

  const medibles = useMemo(() => [...(datos?.medibles ?? [])].sort(porPosicion), [datos])
  const visibles = useMemo(() => medibles.filter(m =>
    (!persona || m.responsable === persona) && coincide(busqueda, { titulo: m.titulo, descripcion: m.descripcion }),
  ), [medibles, persona, busqueda])
  const semanas = datos?.semanas ?? []
  const actual = datos?.semanaActual ?? ''
  const enRojo = useMemo(() => visibles.filter(m => fueraDeMeta(m, actual)).length, [visibles, actual])

  const ponerMedible = (m: Medible) => setDatos(d => d && {
    ...d, medibles: d.medibles.some(x => x.id === m.id) ? d.medibles.map(x => (x.id === m.id ? { ...m, valores: x.valores } : x)) : [...d.medibles, { ...m, valores: {} }],
  })

  const ponerValor = (id: string, semana: string, valor: number | null) => setDatos(d => d && {
    ...d,
    medibles: d.medibles.map(m => {
      if (m.id !== id) return m
      const valores = { ...(m.valores ?? {}) }
      if (valor === null) delete valores[semana]
      else valores[semana] = valor
      return { ...m, valores }
    }),
  })

  const guardarValor = async (m: Medible, semana: string, valor: number | null, registrar = true) => {
    const antes = m.valores?.[semana] ?? null
    ponerValor(m.id, semana, valor)
    try {
      await opsEosApi.medibles.valor(m.id, semana, valor)
      if (registrar) setCambios(c => [...c.slice(-19), { medible: m.id, semana, antes }])
    } catch (e) {
      ponerValor(m.id, semana, antes)
      message.error(mensajeDeError(e, 'No se pudo guardar el valor'))
    }
  }

  /** Deshace el último valor anotado en esta pantalla. */
  const deshacer = async () => {
    const ultimo = cambios.at(-1)
    if (!ultimo) return
    setCambios(c => c.slice(0, -1))
    const m = medibles.find(x => x.id === ultimo.medible)
    if (m) await guardarValor(m, ultimo.semana, ultimo.antes, false)
  }

  const editarMedible = async (m: Medible, cambio: Partial<Medible>) => {
    ponerMedible({ ...m, ...cambio })
    try {
      ponerMedible(await opsEosApi.medibles.editar(m.id, cambio))
    } catch (e) {
      ponerMedible(m)
      message.error(mensajeDeError(e, 'No se pudo actualizar el medible'))
    }
  }

  const mover = (id: string, destino: string) => {
    const m = medibles.find(x => x.id === id)
    const pos = posicionAlMover(medibles, id, destino)
    if (m && pos !== null) void editarMedible(m, { posicion: pos })
  }
  const unLugar = (m: Medible, dir: -1 | 1) => {
    const pos = posicionUnLugar(medibles, m.id, dir)
    if (pos !== null) void editarMedible(m, { posicion: pos })
  }
  const { asa, propsFila } = useArrastre(mover)

  const crearIssue = (m: Medible) => {
    const v = m.valores?.[actual]
    abrir('issue', {
      titulo: `Scorecard fuera de meta: ${m.titulo}${v !== undefined ? ` (${formatoValor(v, m.unidad)}, meta ${textoMeta(m)})` : ''}`.slice(0, 300),
      responsables: m.responsable ? [m.responsable] : yo ? [yo] : [],
      plazo: 'corto',
      prioridad: 1,
    })
  }

  const eliminar = (m: Medible) => borrar({
    id: m.id,
    texto: 'Medible eliminado',
    ocultar: () => setDatos(d => d && { ...d, medibles: d.medibles.filter(x => x.id !== m.id) }),
    restaurar: () => setDatos(d => d && (d.medibles.some(x => x.id === m.id) ? d : { ...d, medibles: [...d.medibles, m] })),
    ejecutar: () => opsEosApi.medibles.eliminar(m.id),
    alFallar: e => message.error(mensajeDeError(e, 'No se pudo eliminar el medible')),
  })

  const menu = (m: Medible): MenuProps => ({
    items: [
      { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
      { key: 'issue', icon: <IssuesCloseOutlined />, label: 'Crear issue' },
      { type: 'divider' },
      { key: 'subir', icon: <ArrowUpOutlined />, label: 'Subir' },
      { key: 'bajar', icon: <ArrowDownOutlined />, label: 'Bajar' },
      m.activo
        ? { key: 'archivar', icon: <InboxOutlined />, label: 'Archivar' }
        : { key: 'activar', icon: <UndoOutlined />, label: 'Volver a usar' },
      { type: 'divider' },
      { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar con sus valores', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'editar') setEditando(m)
      if (key === 'issue') crearIssue(m)
      if (key === 'subir') unLugar(m, -1)
      if (key === 'bajar') unLugar(m, 1)
      if (key === 'archivar') void editarMedible(m, { activo: false })
      if (key === 'activar') void editarMedible(m, { activo: true })
      if (key === 'eliminar') eliminar(m)
    },
  })

  const botonMenu = (m: Medible) => (
    <Dropdown trigger={['click']} menu={menu(m)}>
      <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
    </Dropdown>
  )

  const columnas: ColumnsType<Medible> = [
    { title: '', key: 'asa', width: 36, fixed: 'left', render: (_, m) => asa(m.id) },
    {
      title: 'Medible', key: 'titulo', width: 220, fixed: 'left',
      render: (_, m) => (
        <div>
          <div style={{ fontWeight: 600, color: m.activo ? colors.ink : colors.muted2 }}>{m.titulo}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>{m.responsable ? nombreDe(personas, m.responsable) : 'Sin responsable'}</Text>
          {fueraDeMeta(m, actual) && (
            <div>
              <Button type="link" size="small" icon={<IssuesCloseOutlined />} onClick={() => crearIssue(m)} style={{ paddingInline: 0 }}>
                Crear issue
              </Button>
            </div>
          )}
        </div>
      ),
    },
    { title: 'Meta', key: 'meta', width: 110, fixed: 'left', render: (_, m) => <span style={{ whiteSpace: 'nowrap' }}>{textoMeta(m)}</span> },
    {
      title: 'Promedio', key: 'promedio', width: 100, align: 'right',
      render: (_, m) => {
        const p = promedio(m, semanas)
        return <Text type="secondary" style={{ whiteSpace: 'nowrap' }}>{formatoValor(p, m.unidad) || '—'}</Text>
      },
    },
    ...semanas.map(s => ({
      title: (
        <Tooltip title={s === actual ? 'Esta semana' : `Semana del ${etiquetaSemana(s)}`}>
          <span style={{ fontWeight: s === actual ? 700 : 500, color: s === actual ? colors.ink : undefined }}>
            {s === actual ? 'Esta semana' : etiquetaSemana(s)}
          </span>
        </Tooltip>
      ),
      key: s,
      width: s === actual ? 110 : 92,
      align: 'right' as const,
      render: (_: unknown, m: Medible) => (
        <CeldaValor medible={m} semana={s} actual={s === actual} onGuardar={v => void guardarValor(m, s, v)} />
      ),
    })).reverse(),
    { title: '', key: 'acciones', width: 48, fixed: 'right', render: (_, m) => botonMenu(m) },
  ]

  const tarjeta = (m: Medible) => (
    <TarjetaEos
      titulo={m.titulo}
      tachado={!m.activo}
      detalle={`${m.responsable ? nombreDe(personas, m.responsable) : 'Sin responsable'} · Meta ${textoMeta(m)}`}
      pie={(
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 13, whiteSpace: 'nowrap' }}>Esta semana</Text>
            <div style={{ flex: 1 }}><CeldaValor medible={m} semana={actual} actual onGuardar={v => void guardarValor(m, actual, v)} /></div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {semanas.slice(-5, -1).reverse().map(s => {
              const cumple = cumpleMeta(m.valores?.[s], m.regla, m.meta)
              return (
                <span key={s} style={{ fontSize: 12, padding: '2px 6px', borderRadius: 6, background: cumple === null ? colors.neutralSoft : cumple ? colors.successSoft : colors.dangerSoft }}>
                  {etiquetaSemana(s)}: {formatoValor(m.valores?.[s], m.unidad) || '—'}
                </span>
              )
            })}
          </div>
          {fueraDeMeta(m, actual) && (
            <Button type="link" size="small" icon={<IssuesCloseOutlined />} onClick={() => crearIssue(m)} style={{ paddingInline: 0, alignSelf: 'flex-start' }}>
              Crear issue
            </Button>
          )}
        </div>
      )}
      acciones={botonMenu(m)}
    />
  )

  const activos: FiltroActivo[] = [
    ...(persona ? [{ clave: 'persona', etiqueta: `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }] : []),
    ...(verArchivados ? [{ clave: 'archivados', etiqueta: 'Con archivados', onQuitar: () => setVerArchivados(false) }] : []),
  ]
  const hayFiltros = activos.length > 0 || !!busqueda.trim()
  const quitarFiltros = () => { setPersona(undefined); setVerArchivados(false); setBusqueda('') }
  const nuevo = () => setEditando('nuevo')

  return (
    <div>
      <EncabezadoEos
        icono={<LineChartOutlined />}
        titulo="Scorecard"
        ayuda="Los números de cada semana contra su meta. Lo que sale en rojo se vuelve issue para la reunión."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Nuevo medible</Button>}
      />

      <BarraFiltros
        busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar medible' }}
        activos={activos}
        acciones={(
          <>
            {enRojo > 0 && <Text type="danger" style={{ alignSelf: 'center' }}>{enRojo} fuera de meta esta semana</Text>}
            <Button icon={<UndoOutlined />} disabled={!cambios.length} onClick={() => void deshacer()}>Deshacer</Button>
          </>
        )}
      >
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <Checkbox checked={verArchivados} onChange={e => setVerArchivados(e.target.checked)}>Ver archivados</Checkbox>
      </BarraFiltros>

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Medible>
        vacio={hayFiltros
          ? { titulo: 'No hay medibles con estos filtros', accion: <Button onClick={quitarFiltros}>Quitar filtros</Button> }
          : {
              titulo: 'Todavía no hay medibles',
              descripcion: 'De 5 a 15 números que digan, de un vistazo, cómo va GLL cada semana. Cada uno con su responsable y su meta.',
              accion: <Button type="primary" icon={<PlusOutlined />} onClick={nuevo}>Crear el primer medible</Button>,
            }}
        rowKey="id"
        loading={cargando && !datos}
        dataSource={visibles}
        columns={columnas}
        onRow={m => propsFila(m.id)}
        renderMobileCard={tarjeta}
        pagination={false}
        scroll={{ x: 36 + 220 + 110 + 100 + 110 + 92 * 12 + 48 }}
      />

      <FormularioMedible
        abierto={editando}
        inicial={yo ? { responsable: yo } : undefined}
        personas={personas}
        onCerrar={() => setEditando(null)}
        onGuardado={m => { setEditando(null); ponerMedible(m) }}
      />
    </div>
  )
}
