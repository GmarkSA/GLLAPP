import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert, Button, Card, Checkbox, Dropdown, Input, Segmented, Select, Spin, Steps, Typography, message } from 'antd'
import {
  ArrowLeftOutlined, ArrowRightOutlined, CheckCircleOutlined, ClockCircleOutlined, IssuesCloseOutlined, MoreOutlined,
  PlusOutlined, StopOutlined, TeamOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams } from 'react-router-dom'
import dayjs from 'dayjs'
import {
  opsEosApi, type EstadoRock, type Hito, type Issue, type Medible, type NotaReunion, type Reunion, type Rock, type Scorecard, type Todo,
} from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { EstadoPunto, confirmarAccion, mensajeDeError } from '../../../components/ui'
import { useMenuColapsable } from '../../../hooks/useMediaQuery'
import { colors } from '../../../styles/theme'
import { EncabezadoEos, EtiquetaPrioridad, Responsables, fechaCorta, nombreDe, usePersonas } from './comunes'
import { nombrePersona } from './planImport'
import { PanelResolverIssue } from './formularios'
import { useCrearEos } from './estadoCrear'
import { porPosicion } from './orden'
import { ESTADO_ROCK, trimestreDe } from './RocksPage'
import { AvanceHitos } from './hitos'
import { CeldaValor } from './CeldaValor'
import { fueraDeMeta, formatoValor, textoMeta } from './scorecard'
import { fechaLarga, minutosDe } from './ReunionesPage'

const { Text, Paragraph, Title } = Typography

/** Cada cuánto se vuelve a leer la reunión, para que todos vean la misma sección. */
const REFRESCO_MS = 10_000

/** mm:ss de una cantidad de segundos. */
const reloj = (seg: number) => `${Math.floor(Math.abs(seg) / 60)}:${String(Math.floor(Math.abs(seg) % 60)).padStart(2, '0')}`

/** Segundos que pasan desde una hora, al ritmo del reloj de la pantalla. */
function useDesde(inicio: string | undefined, activo: boolean) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!activo) return
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [activo])
  return inicio ? Math.max(0, (ahora - new Date(inicio).getTime()) / 1000) : 0
}

/** Una lista de notas cortas con quién la trae: buenas noticias o avisos. */
function ListaNotas({ notas, personas, yo, placeholder, onAgregar, onQuitar }: {
  notas: NotaReunion[]
  personas: ReturnType<typeof usePersonas>['personas']
  yo?: string
  placeholder: string
  onAgregar: (nota: NotaReunion) => void
  onQuitar: (nota: NotaReunion) => void
}) {
  const [texto, setTexto] = useState('')
  const [persona, setPersona] = useState<string | undefined>(yo)
  const agregar = () => {
    const t = texto.trim()
    if (!t) return
    onAgregar({ personaId: persona ?? null, texto: t })
    setTexto('')
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {notas.length === 0 && <Text type="secondary">Todavía nada. Cada quien comparte una.</Text>}
      {notas.map((n, i) => (
        <div key={n.id ?? i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <Text strong style={{ minWidth: 110 }}>{n.personaId ? nombreDe(personas, n.personaId) : 'Equipo'}</Text>
          <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{n.texto}</span>
          {n.id && <Button type="text" size="small" onClick={() => onQuitar(n)} aria-label="Quitar">Quitar</Button>}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Select
          value={persona}
          onChange={setPersona}
          allowClear
          placeholder="Quién"
          style={{ width: 170 }}
          options={personas.filter(p => p.enEquipo).map(p => ({ value: p.id, label: nombrePersona(p) }))}
          aria-label="Quién la trae"
        />
        <Input value={texto} onChange={e => setTexto(e.target.value)} onPressEnter={agregar} placeholder={placeholder} maxLength={500} style={{ flex: '1 1 240px' }} />
        <Button icon={<PlusOutlined />} onClick={agregar} disabled={!texto.trim()}>Agregar</Button>
      </div>
    </div>
  )
}

/**
 * Admin › EOS › Reunión semanal en curso: la agenda paso a paso, con el
 * cronómetro de cada sección, lo que hay que ver en cada una (Scorecard,
 * rocks, to-dos e issues en vivo) y, al cerrar, la calificación de 1 a 10 y el
 * resumen. Una reunión terminada muestra su resumen.
 */
export default function ReunionPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const yo = useAuthStore(s => s.user?.id)
  const esMovil = useMenuColapsable()
  const { personas } = usePersonas()
  const abrir = useCrearEos(s => s.abrir)
  const version = useCrearEos(s => s.version)
  const [reunion, setReunion] = useState<Reunion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scorecard, setScorecard] = useState<Scorecard | null>(null)
  const [rocks, setRocks] = useState<Rock[]>([])
  const [hitos, setHitos] = useState<Hito[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [resolviendo, setResolviendo] = useState<Issue | null>(null)
  const [terminando, setTerminando] = useState(false)
  const [notas, setNotas] = useState('')

  const enCurso = reunion?.estado === 'en_curso'

  const leerReunion = useCallback(async () => {
    try {
      const r = await opsEosApi.reuniones.ver(id)
      setReunion(prev => {
        if (!prev || prev.notas !== r.notas) setNotas(r.notas ?? '')
        return r
      })
      setError(null)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo cargar la reunión'))
    }
  }, [id])

  const leerDatos = useCallback(async () => {
    const [s, r, h, i, t] = await Promise.all([
      opsEosApi.scorecard(2).catch(() => null),
      opsEosApi.rocks.listar().catch(() => [] as Rock[]),
      opsEosApi.hitos.listar().catch(() => [] as Hito[]),
      opsEosApi.issues.listar().catch(() => [] as Issue[]),
      opsEosApi.todos.listar().catch(() => [] as Todo[]),
    ])
    setScorecard(s); setRocks(r); setHitos(h); setIssues(i); setTodos(t)
  }, [])

  useEffect(() => { void leerReunion() }, [leerReunion])
  useEffect(() => { if (enCurso) void leerDatos() }, [enCurso, leerDatos, version])
  useEffect(() => {
    if (!enCurso) return
    const t = setInterval(() => void leerReunion(), REFRESCO_MS)
    return () => clearInterval(t)
  }, [enCurso, leerReunion])

  const totalSeg = useDesde(reunion?.inicioAt, !!enCurso)
  const seccionSeg = useDesde(reunion?.seccionInicioAt, !!enCurso)

  const guardar = async (datos: Parameters<typeof opsEosApi.reuniones.editar>[1]) => {
    if (!reunion) return
    // Se ve al instante; la respuesta del servidor trae también lo que guardaron los demás.
    const { agregarNota, quitarNota, calificaciones, ...simples } = datos
    const local: Reunion = { ...reunion, ...simples }
    if (calificaciones) local.calificaciones = { ...reunion.calificaciones, ...calificaciones }
    if (agregarNota) local[agregarNota.lista] = [...reunion[agregarNota.lista], agregarNota.nota]
    if (quitarNota) local[quitarNota.lista] = reunion[quitarNota.lista].filter(n => n.id !== quitarNota.id)
    setReunion(local)
    try {
      setReunion(await opsEosApi.reuniones.editar(reunion.id, datos))
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar en la reunión'))
      void leerReunion()
    }
  }

  const irA = (n: number) => {
    if (!reunion || n < 0 || n >= reunion.agenda.length) return
    void guardar({ seccionActual: n })
    void leerDatos()
  }

  const terminar = async () => {
    if (!reunion) return
    if (notas !== (reunion.notas ?? '')) await guardar({ notas })
    setTerminando(true)
    try {
      setReunion(await opsEosApi.reuniones.terminar(reunion.id))
      message.success('Reunión terminada. ¡Buen trabajo, equipo!')
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo terminar la reunión'))
    } finally {
      setTerminando(false)
    }
  }

  const cancelar = async () => {
    if (!reunion) return
    const ok = await confirmarAccion({
      titulo: '¿Cancelar la reunión?',
      contenido: 'Se borra esta reunión y no queda en el historial. Lo que hicieron en rocks, issues y to-dos se queda.',
      textoAceptar: 'Cancelar la reunión',
      peligro: true,
    })
    if (!ok) return
    try {
      await opsEosApi.reuniones.cancelar(reunion.id)
      navigate('/admin/ops/reuniones')
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo cancelar la reunión'))
    }
  }

  // ── Datos de cada sección ─────────────────────────────────────────────────

  const trimestre = trimestreDe(dayjs())
  const rocksTrimestre = useMemo(
    () => rocks.filter(r => r.trimestre === trimestre && r.estado !== 'descartada').sort(porPosicion),
    [rocks, trimestre],
  )
  const issuesCortos = useMemo(() => issues.filter(i => i.plazo === 'corto' && i.estado === 'abierto').sort(porPosicion), [issues])
  // La semana va de lunes a domingo: entran los to-dos que vencen hasta el domingo.
  const finSemana = dayjs().add((7 - dayjs().day()) % 7, 'day').format('YYYY-MM-DD')
  const haceSemana = dayjs().subtract(7, 'day').toISOString()
  const todosSemana = useMemo(() => todos.filter(t =>
    (t.estado === 'abierto' && t.fechaLimite <= finSemana) || (t.estado === 'hecho' && !!t.hechoAt && t.hechoAt >= haceSemana),
  ).sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite)), [todos, finSemana, haceSemana])
  const hechosSemana = todosSemana.filter(t => t.estado === 'hecho').length

  const cambiarRock = async (r: Rock, estado: EstadoRock) => {
    setRocks(prev => prev.map(x => (x.id === r.id ? { ...x, estado } : x)))
    try { await opsEosApi.rocks.editar(r.id, { estado }) } catch (e) {
      setRocks(prev => prev.map(x => (x.id === r.id ? r : x)))
      message.error(mensajeDeError(e, 'No se pudo cambiar el rock'))
    }
  }

  const marcarTodo = async (t: Todo, hecho: boolean) => {
    const estado = hecho ? 'hecho' : 'abierto'
    setTodos(prev => prev.map(x => (x.id === t.id ? { ...x, estado, hechoAt: hecho ? new Date().toISOString() : null } : x)))
    try { await opsEosApi.todos.editar(t.id, { estado }) } catch (e) {
      setTodos(prev => prev.map(x => (x.id === t.id ? t : x)))
      message.error(mensajeDeError(e, 'No se pudo marcar el to-do'))
    }
  }

  const guardarValor = async (m: Medible, semana: string, valor: number | null) => {
    setScorecard(s => s && { ...s, medibles: s.medibles.map(x => (x.id === m.id ? { ...x, valores: { ...x.valores, ...(valor === null ? {} : { [semana]: valor }) } } : x)) })
    try { await opsEosApi.medibles.valor(m.id, semana, valor); void leerDatos() } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el valor'))
    }
  }

  const issueDe = (titulo: string, responsables: string[], empresa?: boolean) =>
    abrir('issue', { titulo: titulo.slice(0, 300), responsables, plazo: 'corto', prioridad: 1, empresa })

  if (error && !reunion) {
    return <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void leerReunion()}>Reintentar</Button>} />
  }
  if (!reunion) return <Spin />

  // ── Reunión terminada: su resumen ─────────────────────────────────────────

  if (!enCurso) {
    const r = reunion.resumen
    return (
      <div style={{ maxWidth: 900 }}>
        <EncabezadoEos
          icono={<TeamOutlined />}
          titulo={`Reunión del ${fechaLarga(reunion.fecha)}`}
          ayuda={`${minutosDe(reunion)} minutos${r?.promedio != null ? ` · calificación ${r.promedio}` : ''}`}
          acciones={<Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/admin/ops/reuniones')}>Reuniones</Button>}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          <Card size="small" title={`Issues resueltos (${r?.issuesResueltos.length ?? 0})`}>
            {r?.issuesResueltos.length ? r.issuesResueltos.map(i => (
              <Paragraph key={i.id} style={{ marginBottom: 8 }}><Text strong>{i.titulo}</Text>{i.solucion && <><br /><Text type="secondary">{i.solucion}</Text></>}</Paragraph>
            )) : <Text type="secondary">Ninguno.</Text>}
          </Card>
          <Card size="small" title={`To-dos nuevos (${r?.todosCreados.length ?? 0})`}>
            {r?.todosCreados.length ? r.todosCreados.map(t => (
              <div key={t.id} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                <span style={{ flex: 1 }}>{t.titulo}</span>
                <Responsables ids={t.responsables} personas={personas} />
                <Text type="secondary">{fechaCorta(t.fechaLimite)}</Text>
              </div>
            )) : <Text type="secondary">Ninguno.</Text>}
          </Card>
          <Card size="small" title="Buenas noticias">
            {reunion.buenasNoticias.length ? reunion.buenasNoticias.map((n, i) => (
              <Paragraph key={i} style={{ marginBottom: 6 }}><Text strong>{n.personaId ? nombreDe(personas, n.personaId) : 'Equipo'}:</Text> {n.texto}</Paragraph>
            )) : <Text type="secondary">Ninguna anotada.</Text>}
          </Card>
          <Card size="small" title="Clientes y equipo">
            {reunion.avisos.length ? reunion.avisos.map((n, i) => (
              <Paragraph key={i} style={{ marginBottom: 6 }}><Text strong>{n.personaId ? nombreDe(personas, n.personaId) : 'Equipo'}:</Text> {n.texto}</Paragraph>
            )) : <Text type="secondary">Nada anotado.</Text>}
          </Card>
          <Card size="small" title="Calificaciones">
            {Object.keys(reunion.calificaciones).length ? Object.entries(reunion.calificaciones).map(([pid, n]) => (
              <div key={pid} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{nombreDe(personas, pid)}</span><Text strong>{n}</Text></div>
            )) : <Text type="secondary">Nadie calificó.</Text>}
          </Card>
          {reunion.notas && <Card size="small" title="Notas"><Paragraph style={{ whiteSpace: 'pre-line', marginBottom: 0 }}>{reunion.notas}</Paragraph></Card>}
        </div>
      </div>
    )
  }

  // ── Reunión en curso ──────────────────────────────────────────────────────

  const n = reunion.seccionActual
  const seccion = reunion.agenda[n]
  const totalMin = reunion.agenda.reduce((a, s) => a + s.minutos, 0)
  const pasado = seccionSeg > seccion.minutos * 60
  const ultima = n === reunion.agenda.length - 1

  const contenido: Record<string, () => ReactNode> = {
    noticias: () => (
      <>
        <Paragraph type="secondary">Cada quien comparte una buena noticia personal y una de trabajo. Así empezamos con el pie derecho.</Paragraph>
        <ListaNotas
          notas={reunion.buenasNoticias} personas={personas} yo={yo} placeholder="Una buena noticia"
          onAgregar={nota => void guardar({ agregarNota: { lista: 'buenasNoticias', nota } })}
          onQuitar={n => n.id && void guardar({ quitarNota: { lista: 'buenasNoticias', id: n.id } })}
        />
      </>
    ),
    scorecard: () => {
      const actual = scorecard?.semanaActual ?? ''
      const anterior = scorecard?.semanas.at(-2) ?? ''
      const meds = [...(scorecard?.medibles ?? [])].sort(porPosicion)
      return (
        <>
          <Paragraph type="secondary">Cada responsable dice su número. Lo que está en rojo no se discute aquí: se vuelve issue.</Paragraph>
          {!meds.length && <Text type="secondary">No hay medibles todavía. Se crean en Scorecard.</Text>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {meds.map(m => (
              <div key={m.id} style={{ display: 'grid', gridTemplateColumns: esMovil ? '1fr 100px' : 'minmax(180px, 1fr) 120px 90px 110px 110px', gap: 8, alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{m.titulo}</div>
                  {esMovil && <Text type="secondary" style={{ fontSize: 12 }}>Meta {textoMeta(m)}</Text>}
                </div>
                {!esMovil && <Text type="secondary">{m.responsable ? nombreDe(personas, m.responsable) : '—'}</Text>}
                {!esMovil && <Text type="secondary">{textoMeta(m)}</Text>}
                {!esMovil && <Text type="secondary" style={{ textAlign: 'right' }}>{formatoValor(m.valores?.[anterior], m.unidad) || '—'}</Text>}
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <div style={{ flex: 1 }}><CeldaValor medible={m} semana={actual} actual onGuardar={v => void guardarValor(m, actual, v)} /></div>
                  {fueraDeMeta(m, actual) && (
                    <Button size="small" type="text" icon={<IssuesCloseOutlined />} aria-label={`Crear issue de ${m.titulo}`}
                      onClick={() => issueDe(`Scorecard fuera de meta: ${m.titulo}`, m.responsable ? [m.responsable] : [])} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )
    },
    rocks: () => (
      <>
        <Paragraph type="secondary">Cada quien dice si su rock va en camino o no. Si no, se vuelve issue.</Paragraph>
        {!rocksTrimestre.length && <Text type="secondary">No hay rocks en {trimestre}.</Text>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rocksTrimestre.map(r => (
            <div key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderBottom: `1px solid ${colors.border}`, paddingBottom: 8 }}>
              <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{r.titulo}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Responsables ids={r.responsables} personas={personas} />
                  <AvanceHitos hitos={hitos.filter(h => h.rockId === r.id)} />
                </div>
              </div>
              <Segmented
                size="small"
                value={r.estado}
                onChange={v => void cambiarRock(r, v as EstadoRock)}
                options={(['en_camino', 'fuera_de_camino', 'hecha'] as EstadoRock[]).map(e => ({ value: e, label: ESTADO_ROCK[e].texto }))}
              />
              {r.estado === 'fuera_de_camino' && (
                <Button size="small" icon={<IssuesCloseOutlined />} onClick={() => issueDe(`Rock fuera de camino: ${r.titulo}`, r.responsables, r.empresa)}>Crear issue</Button>
              )}
            </div>
          ))}
        </div>
      </>
    ),
    avisos: () => (
      <>
        <Paragraph type="secondary">Noticias cortas de clientes y del equipo: lo que todos deben saber. Si algo pide discusión, va a issues.</Paragraph>
        <ListaNotas
          notas={reunion.avisos} personas={personas} yo={yo} placeholder="Un aviso de un cliente o del equipo"
          onAgregar={nota => void guardar({ agregarNota: { lista: 'avisos', nota } })}
          onQuitar={n => n.id && void guardar({ quitarNota: { lista: 'avisos', id: n.id } })}
        />
      </>
    ),
    todos: () => (
      <>
        <Paragraph type="secondary">
          Los to-dos de la semana: hecho o no hecho. {todosSemana.length ? `${hechosSemana} de ${todosSemana.length} hechos.` : ''}
        </Paragraph>
        {!todosSemana.length && <Text type="secondary">No hay to-dos para esta semana.</Text>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {todosSemana.map(t => (
            <div key={t.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Checkbox checked={t.estado === 'hecho'} onChange={e => void marcarTodo(t, e.target.checked)} aria-label={`Marcar ${t.titulo}`} />
              <span style={{ flex: 1, textDecoration: t.estado === 'hecho' ? 'line-through' : undefined, color: t.estado === 'hecho' ? colors.muted2 : undefined }}>{t.titulo}</span>
              <Responsables ids={t.responsables} personas={personas} />
              <Text type="secondary" style={{ fontSize: 12 }}>{fechaCorta(t.fechaLimite)}</Text>
            </div>
          ))}
        </div>
      </>
    ),
    issues: () => (
      <>
        <Paragraph type="secondary">
          Empezamos por el primero de la lista. Identificar, discutir, solucionar: al resolverlo, se deja el to-do que sigue.
        </Paragraph>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
          <Button icon={<PlusOutlined />} onClick={() => abrir('issue', { plazo: 'corto', ...(yo ? { responsables: [yo] } : {}) })}>Nuevo issue</Button>
        </div>
        {!issuesCortos.length && <Text type="secondary">No hay issues abiertos de corto plazo. ¡Excelente!</Text>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {issuesCortos.map((i, k) => (
            <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 10, borderRadius: 8, background: k < 3 ? colors.neutralSoft : 'transparent' }}>
              <Text strong style={{ width: 24, color: k < 3 ? colors.ink : colors.muted }}>{k + 1}</Text>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{i.titulo}</div>
                {i.descripcion && <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'pre-line' }}>{i.descripcion}</Text>}
              </div>
              {!esMovil && <EtiquetaPrioridad valor={i.prioridad} />}
              <Button size="small" icon={<CheckCircleOutlined />} onClick={() => setResolviendo(i)}>Resolver</Button>
            </div>
          ))}
        </div>
      </>
    ),
    cierre: () => {
      const nuevos = todos.filter(t => t.createdAt >= reunion.inicioAt)
      const resueltos = issues.filter(i => i.estado === 'resuelto' && !!i.resueltoAt && i.resueltoAt >= reunion.inicioAt)
      const equipo = personas.filter(p => p.enEquipo)
      return (
        <>
          <Paragraph type="secondary">Repasamos los to-dos nuevos, quién avisa algo afuera y cada quien califica la reunión de 1 a 10.</Paragraph>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div>
              <Text strong>To-dos nuevos ({nuevos.length})</Text>
              {nuevos.map(t => <div key={t.id} style={{ fontSize: 13 }}>{t.titulo} · <Text type="secondary">{fechaCorta(t.fechaLimite)}</Text></div>)}
            </div>
            <div>
              <Text strong>Issues resueltos ({resueltos.length})</Text>
              {resueltos.map(i => <div key={i.id} style={{ fontSize: 13 }}>{i.titulo}</div>)}
            </div>
          </div>
          <Text strong>Calificación de la reunión</Text>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '8px 0 16px' }}>
            {equipo.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ minWidth: 140 }}>{nombrePersona(p)}</span>
                <Segmented
                  size="small"
                  value={reunion.calificaciones[p.id] ?? 0}
                  onChange={v => void guardar({ calificaciones: { [p.id]: Number(v) } })}
                  options={Array.from({ length: 10 }, (_, k) => ({ value: k + 1, label: String(k + 1) }))}
                />
              </div>
            ))}
          </div>
          <Text strong>Notas</Text>
          <Input.TextArea
            rows={3}
            value={notas}
            onChange={e => setNotas(e.target.value)}
            onBlur={() => notas !== (reunion.notas ?? '') && void guardar({ notas })}
            placeholder="Lo que haya que recordar de esta reunión"
            maxLength={8000}
            style={{ marginTop: 6 }}
          />
        </>
      )
    },
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <EncabezadoEos
        icono={<TeamOutlined />}
        titulo={`Reunión del ${fechaLarga(reunion.fecha)}`}
        ayuda={`Llevamos ${reloj(totalSeg)} de ${totalMin} minutos`}
        acciones={(
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'lista', icon: <ArrowLeftOutlined />, label: 'Ver todas las reuniones' },
                { type: 'divider' },
                { key: 'cancelar', icon: <StopOutlined />, label: 'Cancelar la reunión', danger: true },
              ],
              onClick: ({ key }) => { if (key === 'lista') navigate('/admin/ops/reuniones'); if (key === 'cancelar') void cancelar() },
            }}
          >
            <Button icon={<MoreOutlined />} aria-label="Más acciones" />
          </Dropdown>
        )}
      />

      <div style={{ display: 'grid', gridTemplateColumns: esMovil ? '1fr' : '230px 1fr', gap: 16, alignItems: 'start' }}>
        {esMovil ? (
          <Select
            value={n}
            onChange={irA}
            options={reunion.agenda.map((s, k) => ({ value: k, label: `${k + 1}. ${s.titulo} · ${s.minutos} min` }))}
            aria-label="Sección de la reunión"
          />
        ) : (
          <Card size="small" styles={{ body: { padding: 12 } }}>
            <Steps
              orientation="vertical"
              size="small"
              current={n}
              onChange={irA}
              items={reunion.agenda.map(s => ({ title: s.titulo, description: `${s.minutos} min` }))}
            />
          </Card>
        )}

        <Card
          size="small"
          title={<Title level={5} style={{ margin: 0 }}>{seccion.titulo}</Title>}
          extra={(
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} aria-live="polite">
              <ClockCircleOutlined style={{ color: pasado ? colors.danger : colors.muted }} />
              {pasado
                ? <EstadoPunto tono="alerta">{reloj(seccionSeg - seccion.minutos * 60)} de más</EstadoPunto>
                : <Text>{reloj(seccion.minutos * 60 - seccionSeg)} restantes</Text>}
            </span>
          )}
          styles={{ body: { padding: 16 } }}
        >
          {contenido[seccion.clave]?.() ?? <Text type="secondary">Sección sin contenido.</Text>}
        </Card>
      </div>

      <div style={{
        position: 'sticky', bottom: 0, marginTop: 16, padding: '12px 0', background: colors.bg, borderTop: `1px solid ${colors.border}`,
        display: 'flex', justifyContent: 'space-between', gap: 8, zIndex: 5,
      }}>
        <Button icon={<ArrowLeftOutlined />} disabled={n === 0} onClick={() => irA(n - 1)}>Anterior</Button>
        {ultima
          ? <Button type="primary" icon={<CheckCircleOutlined />} loading={terminando} onClick={() => void terminar()}>Terminar la reunión</Button>
          : <Button type="primary" onClick={() => irA(n + 1)}>Siguiente: {reunion.agenda[n + 1]?.titulo} <ArrowRightOutlined /></Button>}
      </div>

      <PanelResolverIssue
        issue={resolviendo}
        personas={personas}
        onCerrar={() => setResolviendo(null)}
        onResuelto={() => { setResolviendo(null); message.success('Issue resuelto'); void leerDatos() }}
      />
    </div>
  )
}
