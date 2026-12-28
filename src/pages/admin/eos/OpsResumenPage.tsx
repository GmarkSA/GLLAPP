import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert, Button, Card, Checkbox, Col, Collapse, Row, Statistic, Typography, message } from 'antd'
import {
  ApartmentOutlined, CalendarOutlined, CheckSquareOutlined, DashboardOutlined, FlagOutlined, IssuesCloseOutlined,
  TeamOutlined, UploadOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { opsEosApi, type Issue, type ResumenEos, type Rock, type Todo } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { useAuthStore } from '../../../store/authStore'
import { EstadoPunto, mensajeDeError } from '../../../components/ui'
import { EncabezadoEos, fechaCorta, usePersonas } from './comunes'
import ImportarPlanModal from './ImportarPlanModal'
import RecordatoriosCard from './RecordatoriosCard'
import { ESTADO_ROCK } from './RocksPage'
import { useCrearEos } from './estadoCrear'
import { dejarFiltro } from './useFiltroGuardado'
import { porPosicion } from './orden'
import { avisoConDeshacer } from './deshacer'
import { colors } from '../../../styles/theme'

const { Title, Paragraph, Text } = Typography

/** Las piezas de EOS que ya usamos, en pocas palabras. */
export const PIEZAS_EOS: Array<{ clave: string; titulo: string; texto: string; icono: ReactNode; ruta?: string }> = [
  {
    clave: 'rocks', titulo: 'Rocks', icono: <FlagOutlined />, ruta: '/admin/ops/rocks',
    texto: 'Las 3 a 7 prioridades de cada quien para los próximos 90 días. Cada rock tiene responsable y cada semana decimos si va en camino.',
  },
  {
    clave: 'issues', titulo: 'Issues', icono: <IssuesCloseOutlined />, ruta: '/admin/ops/issues',
    texto: 'Todo lo que nos frena o nos preocupa, escrito para resolverlo juntos: identificar, discutir y solucionar (IDS).',
  },
  {
    clave: 'todos', titulo: 'To-Dos', icono: <CheckSquareOutlined />, ruta: '/admin/ops/todos',
    texto: 'Acciones concretas que salen de las reuniones y de los issues, con responsable, fecha, prioridad y, si aplica, cliente.',
  },
  {
    clave: 'calendario', titulo: 'Calendario', icono: <CalendarOutlined />, ruta: '/admin/ops/calendario',
    texto: 'Vacaciones, permisos, feriados de Guatemala y eventos del equipo, para planear sin sorpresas.',
  },
  {
    clave: 'organigrama', titulo: 'Organigrama', icono: <ApartmentOutlined />, ruta: '/admin/ops/organigrama',
    texto: 'Los puestos de GLL, quién responde por cada uno y sus responsabilidades. Primero la estructura, luego las personas.',
  },
  {
    clave: 'reunion', titulo: 'Reunión semanal', icono: <TeamOutlined />,
    texto: 'Cada semana: buenas noticias, números, rocks y to-dos, y la mayor parte del tiempo para resolver issues.',
  },
]

const CLAVE_EXPLICACION = 'lucia.eos.portada.explicacion'

/** Una columna de «Mi semana»: título, la lista y el enlace a la pantalla completa. */
function BloqueSemana({ titulo, enlace, onEnlace, vacio, children }: {
  titulo: string
  enlace: string
  onEnlace: () => void
  vacio?: string | false
  children?: ReactNode
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      <Text strong>{titulo}</Text>
      {vacio ? <Text type="secondary" style={{ fontSize: 13 }}>{vacio}</Text> : children}
      <a onClick={onEnlace} style={{ fontSize: 13 }}>{enlace}</a>
    </div>
  )
}

const filaSemana = { display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, minWidth: 0 } as const
const tituloFila = { flex: 1, minWidth: 0, overflowWrap: 'anywhere' } as const

/**
 * Portada del Ops System (EOS) en Admin: primero la semana de quien entra
 * (sus to-dos, sus rocks y sus issues), luego cómo vamos como equipo y, al
 * final, qué es EOS. Desde aquí se carga un plan completo (Plan 2027).
 */
export default function OpsResumenPage() {
  const navigate = useNavigate()
  const yo = useAuthStore(s => s.user?.id)
  const version = useCrearEos(s => s.version)
  const { personas } = usePersonas()
  const [resumen, setResumen] = useState<ResumenEos | null>(null)
  const [mios, setMios] = useState<{ todos: Todo[]; rocks: Rock[]; issues: Issue[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importando, setImportando] = useState(false)
  const [hoy] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [explicacion, setExplicacion] = useState<boolean>(() => {
    try { return localStorage.getItem(CLAVE_EXPLICACION) !== 'cerrada' } catch { return true }
  })

  const cargar = useCallback(async () => {
    setError(null)
    try { setResumen(await opsEosApi.resumen()) } catch (e) { setError(getApiError(e, 'No se pudo cargar el resumen')) }
    if (!yo) return
    try {
      const [todos, rocks, issues] = await Promise.all([
        opsEosApi.todos.listar({ responsable: yo }),
        opsEosApi.rocks.listar({ responsable: yo }),
        opsEosApi.issues.listar({ responsable: yo }),
      ])
      setMios({ todos, rocks, issues })
    } catch {
      setMios(null)
    }
  }, [yo])

  useEffect(() => { void cargar() }, [cargar, version])

  // Vacío de verdad: ni abierto ni cerrado. Lo resuelto o hecho también cuenta.
  const vacio = resumen?.elementos === 0

  const semana = useMemo(() => {
    if (!mios) return null
    const limite = dayjs().add(7, 'day').format('YYYY-MM-DD')
    const abiertos = mios.todos.filter(t => t.estado === 'abierto').sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite))
    return {
      todos: abiertos.filter(t => t.fechaLimite <= limite).slice(0, 6),
      masTodos: abiertos.filter(t => t.fechaLimite > limite).length,
      rocks: mios.rocks.filter(r => r.trimestre === resumen?.trimestre && r.estado !== 'descartada').sort(porPosicion),
      issues: mios.issues.filter(i => i.estado === 'abierto').sort(porPosicion),
    }
  }, [mios, resumen?.trimestre])

  const marcar = async (t: Todo, hecho: boolean) => {
    const cambiar = async (estado: Todo['estado']) => {
      setMios(m => m && { ...m, todos: m.todos.map(x => (x.id === t.id ? { ...x, estado } : x)) })
      try {
        await opsEosApi.todos.editar(t.id, { estado })
        return true
      } catch (e) {
        setMios(m => m && { ...m, todos: m.todos.map(x => (x.id === t.id ? t : x)) })
        message.error(mensajeDeError(e, 'No se pudo actualizar el to-do'))
        return false
      }
    }
    if (await cambiar(hecho ? 'hecho' : 'abierto') && hecho) avisoConDeshacer('To-do hecho', () => { void cambiar('abierto') })
  }

  const ir = (ruta: string, filtro?: [string, unknown]) => {
    if (filtro) dejarFiltro(yo, filtro[0], filtro[1])
    navigate(ruta)
  }

  const alternarExplicacion = (abierta: boolean) => {
    setExplicacion(abierta)
    try { localStorage.setItem(CLAVE_EXPLICACION, abierta ? 'abierta' : 'cerrada') } catch { /* sin almacenamiento */ }
  }

  const queEsEos = (
    <>
      <Paragraph>
        EOS (Entrepreneurial Operating System) es una forma sencilla de trabajar en equipo. Todos vemos hacia dónde
        vamos, qué toca este trimestre y qué hay que resolver, y cada semana avanzamos juntos un paso.
      </Paragraph>
      <Row gutter={[16, 16]}>
        {PIEZAS_EOS.map(p => (
          <Col key={p.clave} xs={24} sm={12} lg={8}>
            <div
              style={{ background: colors.neutralSoft, borderRadius: 8, padding: 14, height: '100%', cursor: p.ruta ? 'pointer' : 'default' }}
              onClick={p.ruta ? () => navigate(p.ruta!) : undefined}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 6 }}>
                <span style={{ color: colors.muted }} aria-hidden="true">{p.icono}</span>{p.titulo}
              </div>
              <Text type="secondary" style={{ fontSize: 13 }}>{p.texto}</Text>
            </div>
          </Col>
        ))}
      </Row>
      <Paragraph style={{ marginTop: 16, marginBottom: 0 }}>
        La idea no es controlar, es apoyarnos: si algo se atrasa, se vuelve un issue y lo resolvemos entre todos.
      </Paragraph>
    </>
  )

  return (
    <div style={{ maxWidth: 1100 }}>
      <EncabezadoEos
        icono={<DashboardOutlined />}
        titulo="Ops System (EOS)"
        ayuda="Tu semana y cómo vamos como equipo"
        acciones={<Button icon={<UploadOutlined />} onClick={() => setImportando(true)}>Cargar un plan</Button>}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

        {vacio && (
          <Alert
            type="info"
            showIcon
            message="Todavía no hay nada cargado"
            description="Puedes crear rocks, issues y to-dos uno por uno, o cargar el plan completo desde un archivo CSV."
            action={<Button type="primary" size="small" onClick={() => setImportando(true)}>Cargar un plan</Button>}
          />
        )}

        {semana && !vacio && (
          <Card title="Mi semana" size="small" styles={{ body: { padding: 16 } }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 24 }}>
              <BloqueSemana
                titulo="Mis to-dos de estos 7 días"
                enlace={semana.masTodos ? `Ver todos mis to-dos (${semana.masTodos} más adelante)` : 'Ver todos mis to-dos'}
                onEnlace={() => ir('/admin/ops/todos', ['todos.persona', yo])}
                vacio={!semana.todos.length && 'Nada que venza en estos días.'}
              >
                {semana.todos.map(t => (
                  <div key={t.id} style={filaSemana}>
                    <Checkbox checked={t.estado === 'hecho'} onChange={e => void marcar(t, e.target.checked)} aria-label={`Marcar ${t.titulo}`} />
                    <span style={{ ...tituloFila, textDecoration: t.estado === 'hecho' ? 'line-through' : undefined, color: t.estado === 'hecho' ? colors.muted2 : undefined }}>
                      {t.titulo}
                    </span>
                    {t.estado === 'abierto' && t.fechaLimite < hoy
                      ? <EstadoPunto tono="alerta">{fechaCorta(t.fechaLimite)}</EstadoPunto>
                      : <Text type="secondary" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{fechaCorta(t.fechaLimite)}</Text>}
                  </div>
                ))}
              </BloqueSemana>

              <BloqueSemana
                titulo={`Mis rocks de ${resumen?.trimestre ?? 'este trimestre'}`}
                enlace="Ver todos los rocks"
                onEnlace={() => ir('/admin/ops/rocks', ['rocks.persona', yo])}
                vacio={!semana.rocks.length && 'No tienes rocks este trimestre.'}
              >
                {semana.rocks.map(r => (
                  <div key={r.id} style={filaSemana}>
                    <span style={tituloFila}>{r.titulo}</span>
                    <EstadoPunto tono={ESTADO_ROCK[r.estado].tono}>{ESTADO_ROCK[r.estado].texto}</EstadoPunto>
                  </div>
                ))}
              </BloqueSemana>

              <BloqueSemana
                titulo={`Mis issues abiertos (${semana.issues.length})`}
                enlace="Ver los issues"
                onEnlace={() => ir('/admin/ops/issues', ['issues.persona', yo])}
                vacio={!semana.issues.length && 'No tienes issues abiertos.'}
              >
                {semana.issues.slice(0, 5).map(i => (
                  <div key={i.id} style={filaSemana}>
                    <span style={tituloFila}>{i.titulo}</span>
                    <Text type="secondary" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{i.plazo === 'corto' ? 'Corto plazo' : 'Largo plazo'}</Text>
                  </div>
                ))}
              </BloqueSemana>
            </div>
          </Card>
        )}

        {resumen && (
          <Row gutter={[16, 16]}>
            <Col xs={24} md={8}>
              <Card hoverable onClick={() => navigate('/admin/ops/rocks')}>
                <Statistic title={`Rocks de ${resumen.trimestre}`} value={resumen.rocksTrimestre} prefix={<FlagOutlined />} />
                <Text type="secondary">
                  {resumen.rocksEnCamino} en camino · {resumen.rocksFueraDeCamino} fuera de camino · {resumen.rocksHechas} hechas
                </Text>
              </Card>
            </Col>
            <Col xs={24} md={8}>
              <Card hoverable onClick={() => navigate('/admin/ops/issues')}>
                <Statistic title="Issues abiertos" value={resumen.issuesAbiertos} prefix={<IssuesCloseOutlined />} />
                <Text type="secondary">
                  {resumen.issuesPrioridadAlta} con prioridad alta
                  {resumen.issuesVencidos ? ` · ${resumen.issuesVencidos} con la fecha pasada` : ''}
                </Text>
              </Card>
            </Col>
            <Col xs={24} md={8}>
              <Card hoverable onClick={() => navigate('/admin/ops/todos')}>
                <Statistic title="To-dos abiertos" value={resumen.todosAbiertos} prefix={<CheckSquareOutlined />} />
                <Text type={resumen.todosVencidos ? 'danger' : 'secondary'}>
                  {resumen.todosVencidos ? `${resumen.todosVencidos} con la fecha pasada` : 'Ninguno con la fecha pasada'}
                </Text>
              </Card>
            </Col>
          </Row>
        )}

        <RecordatoriosCard />

        <Collapse
          activeKey={explicacion || vacio ? ['eos'] : []}
          onChange={k => alternarExplicacion((Array.isArray(k) ? k : [k]).includes('eos'))}
          items={[{
            key: 'eos',
            label: <Title level={5} style={{ margin: 0 }}>¿Qué es EOS?</Title>,
            children: queEsEos,
          }]}
          style={{ background: colors.surface }}
        />
      </div>

      <ImportarPlanModal
        open={importando}
        personas={personas}
        onClose={() => setImportando(false)}
        onCargado={() => void cargar()}
      />
    </div>
  )
}
