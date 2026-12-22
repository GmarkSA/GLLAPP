import { Card, Typography, Tag } from 'antd'
import { useParams } from 'react-router-dom'
import { SECCIONES_EOS } from '../../auth/accesoAdmin'

const { Title, Paragraph, Text } = Typography

const DESCRIPCION: Record<string, string> = {
  resumen:     'La semana del equipo de un vistazo: scorecard, rocks, issues y la próxima reunión.',
  scorecard:   'Los medibles semanales del equipo contra su meta de 90 días.',
  rocks:       'Las prioridades de 90 días de cada equipo, con su avance.',
  todos:       'Las tareas de la semana que salen de las reuniones y de los issues.',
  issues:      'Los temas por resolver, con el top 3 de cada reunión (IDS).',
  reuniones:   'La reunión semanal del equipo, con su agenda y su resumen.',
  headlines:   'Las buenas noticias de cada persona antes de la reunión.',
  vision:      'La visión de GLL (V/TO), con borrador y versiones publicadas.',
  organigrama: 'Los asientos del equipo, quién los ocupa y sus responsabilidades.',
}

/**
 * Portada de cada sección del Ops System (EOS) mientras se construye.
 * Las rutas y el menú ya existen para que el espacio Admin tenga su forma;
 * cada sección se llena en los siguientes hitos.
 */
export default function OpsSeccionPage() {
  const { seccion = 'resumen' } = useParams()
  const info = SECCIONES_EOS.find(s => s.clave === seccion) ?? SECCIONES_EOS[0]

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <Title level={3} style={{ margin: 0 }}>{info.titulo}</Title>
        <Tag color="cyan">Próximamente</Tag>
      </div>
      <Paragraph type="secondary">Ops System (EOS) · Espacio interno de GLL</Paragraph>
      <Card>
        <Text>{DESCRIPCION[info.clave]}</Text>
        <Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Esta sección se construye en los siguientes pasos del módulo. Por ahora solo el equipo de GLL la ve.
        </Paragraph>
      </Card>
    </div>
  )
}
