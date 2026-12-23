import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Alert, Button, Card, Col, Row, Statistic, Typography } from 'antd'
import {
  ApartmentOutlined, CalendarOutlined, CheckSquareOutlined, DashboardOutlined, FlagOutlined, IssuesCloseOutlined,
  TeamOutlined, UploadOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { opsEosApi, type ResumenEos } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { EncabezadoEos, usePersonas } from './comunes'
import ImportarPlanModal from './ImportarPlanModal'
import RecordatoriosCard from './RecordatoriosCard'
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

/**
 * Portada del Ops System (EOS) en Admin: qué es EOS, cómo lo usamos en GLL y
 * cómo vamos esta semana. Desde aquí se carga un plan completo (Plan 2027).
 */
export default function OpsResumenPage() {
  const navigate = useNavigate()
  const { personas } = usePersonas()
  const [resumen, setResumen] = useState<ResumenEos | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importando, setImportando] = useState(false)

  const cargar = useCallback(async () => {
    setError(null)
    try { setResumen(await opsEosApi.resumen()) } catch (e) { setError(getApiError(e, 'No se pudo cargar el resumen')) }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  // Vacío de verdad: ni abierto ni cerrado. Lo resuelto o hecho también cuenta.
  const vacio = resumen?.elementos === 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1100 }}>
      <EncabezadoEos
        icono={<DashboardOutlined />}
        titulo="Ops System (EOS)"
        ayuda="Cómo trabajamos juntos en GLL"
        acciones={<Button icon={<UploadOutlined />} onClick={() => setImportando(true)}>Cargar un plan</Button>}
      />

      <Card>
        <Title level={5} style={{ marginTop: 0 }}>¿Qué es EOS?</Title>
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
      </Card>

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

      <ImportarPlanModal
        open={importando}
        personas={personas}
        onClose={() => setImportando(false)}
        onCargado={() => void cargar()}
      />
    </div>
  )
}
