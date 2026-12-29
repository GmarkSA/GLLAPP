import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, InputNumber, Switch, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { PlayCircleOutlined, TeamOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { opsEosApi, type Reunion, type SeccionAgenda } from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { nivelAdmin } from '../../../auth/accesoAdmin'
import { EstadoPunto, TablaLista, mensajeDeError } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import { EncabezadoEos, TarjetaEos } from './comunes'

const { Text, Paragraph } = Typography

/** Issues y Cierre no se apagan: sin ellos no hay reunión. */
const FIJAS = ['issues', 'cierre']

export const fechaLarga = (f: string) => dayjs(f).format('DD/MM/YYYY')
export const minutosDe = (r: Reunion) =>
  r.resumen?.minutos ?? Math.max(1, Math.round(((r.finAt ? dayjs(r.finAt) : dayjs()).diff(dayjs(r.inicioAt), 'minute'))))

/**
 * Admin › EOS › Reunión semanal: empezar (o unirse a) la reunión de la
 * semana, ver la agenda y el historial con el resumen de cada reunión.
 */
export default function ReunionesPage() {
  const navigate = useNavigate()
  const user = useAuthStore(s => s.user)
  const esSuper = nivelAdmin(user) === 'full'
  const [reuniones, setReuniones] = useState<Reunion[]>([])
  const [agenda, setAgenda] = useState<SeccionAgenda[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [empezando, setEmpezando] = useState(false)
  const [guardandoAgenda, setGuardandoAgenda] = useState(false)
  const [agendaCambiada, setAgendaCambiada] = useState(false)

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [r, a] = await Promise.all([opsEosApi.reuniones.listar(), opsEosApi.agenda.ver()])
      setReuniones(r)
      setAgenda(a)
      setAgendaCambiada(false)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron cargar las reuniones'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const enCurso = reuniones.find(r => r.estado === 'en_curso')
  const terminadas = useMemo(() => reuniones.filter(r => r.estado === 'terminada'), [reuniones])
  const totalAgenda = agenda.filter(s => s.activa).reduce((a, s) => a + s.minutos, 0)

  const empezar = async () => {
    setEmpezando(true)
    try {
      const r = await opsEosApi.reuniones.empezar()
      navigate(`/admin/ops/reuniones/${r.id}`)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo empezar la reunión'))
    } finally {
      setEmpezando(false)
    }
  }

  const cambiarSeccion = (clave: string, cambio: Partial<SeccionAgenda>) => {
    setAgenda(a => a.map(s => (s.clave === clave ? { ...s, ...cambio } : s)))
    setAgendaCambiada(true)
  }

  const guardarAgenda = async () => {
    setGuardandoAgenda(true)
    try {
      setAgenda(await opsEosApi.agenda.guardar(agenda))
      setAgendaCambiada(false)
      message.success('Agenda guardada. Se usa desde la próxima reunión.')
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar la agenda'))
    } finally {
      setGuardandoAgenda(false)
    }
  }

  const columnas: ColumnsType<Reunion> = [
    { title: 'Fecha', key: 'fecha', width: 120, render: (_, r) => fechaLarga(r.fecha) },
    { title: 'Duración', key: 'min', width: 110, render: (_, r) => `${minutosDe(r)} min` },
    {
      title: 'Calificación', key: 'cal', width: 120,
      render: (_, r) => (r.resumen?.promedio != null
        ? <EstadoPunto tono={r.resumen.promedio >= 8 ? 'bien' : r.resumen.promedio >= 6 ? 'atencion' : 'alerta'}>{r.resumen.promedio}</EstadoPunto>
        : <Text type="secondary">—</Text>),
    },
    { title: 'Issues resueltos', key: 'iss', width: 140, render: (_, r) => r.resumen?.issuesResueltos.length ?? 0 },
    { title: 'To-dos nuevos', key: 'td', width: 130, render: (_, r) => r.resumen?.todosCreados.length ?? 0 },
    { title: '', key: 'ver', render: (_, r) => <a onClick={() => navigate(`/admin/ops/reuniones/${r.id}`)}>Ver resumen</a> },
  ]

  const tarjeta = (r: Reunion) => (
    <TarjetaEos
      titulo={<a onClick={() => navigate(`/admin/ops/reuniones/${r.id}`)}>Reunión del {fechaLarga(r.fecha)}</a>}
      pie={(
        <>
          <Text type="secondary">{minutosDe(r)} min</Text>
          {r.resumen?.promedio != null && <Text type="secondary">Calificación {r.resumen.promedio}</Text>}
          <Text type="secondary">{r.resumen?.issuesResueltos.length ?? 0} issues resueltos</Text>
        </>
      )}
    />
  )

  return (
    <div>
      <EncabezadoEos
        icono={<TeamOutlined />}
        titulo="Reunión semanal"
        ayuda="Cada semana, a la misma hora: buenas noticias, números, rocks, to-dos y, sobre todo, resolver issues juntos."
        acciones={(
          <Button type="primary" icon={<PlayCircleOutlined />} loading={empezando} onClick={() => (enCurso ? navigate(`/admin/ops/reuniones/${enCurso.id}`) : void empezar())}>
            {enCurso ? 'Unirse a la reunión en curso' : 'Empezar la reunión'}
          </Button>
        )}
      />

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      {enCurso && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`La reunión de hoy empezó a las ${dayjs(enCurso.inicioAt).format('HH:mm')}.`}
          action={<Button size="small" type="primary" onClick={() => navigate(`/admin/ops/reuniones/${enCurso.id}`)}>Unirse</Button>}
        />
      )}

      <Card size="small" title={`Agenda · ${totalAgenda} minutos`} style={{ marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
        <Paragraph type="secondary" style={{ marginTop: 0 }}>
          {esSuper
            ? 'Puedes cambiar los minutos o apagar una sección. Issues y Cierre van siempre. El cambio se usa desde la próxima reunión.'
            : 'Así va la reunión. Un Super Admin puede cambiar los minutos.'}
        </Paragraph>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 520 }}>
          {agenda.map(s => (
            <div key={s.clave} style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: s.activa ? 1 : 0.55 }}>
              <Switch
                size="small"
                checked={s.activa}
                disabled={!esSuper || FIJAS.includes(s.clave)}
                onChange={v => cambiarSeccion(s.clave, { activa: v })}
                aria-label={`Usar ${s.titulo}`}
              />
              <span style={{ flex: 1, color: colors.ink }}>{s.titulo}</span>
              {esSuper
                ? <InputNumber size="small" min={1} max={180} value={s.minutos} onChange={v => cambiarSeccion(s.clave, { minutos: Number(v) || 1 })} addonAfter="min" style={{ width: 120 }} aria-label={`Minutos de ${s.titulo}`} />
                : <Text type="secondary">{s.minutos} min</Text>}
            </div>
          ))}
        </div>
        {esSuper && agendaCambiada && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button type="primary" loading={guardandoAgenda} onClick={() => void guardarAgenda()}>Guardar agenda</Button>
            <Button onClick={() => void cargar()} disabled={guardandoAgenda}>Cancelar</Button>
          </div>
        )}
      </Card>

      <TablaLista<Reunion>
        vacio={{
          titulo: 'Todavía no hay reuniones',
          descripcion: 'Cuando terminen la primera, aquí queda su resumen: issues resueltos, to-dos nuevos y la calificación.',
        }}
        rowKey="id"
        loading={cargando && !reuniones.length}
        dataSource={terminadas}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
      />
    </div>
  )
}
