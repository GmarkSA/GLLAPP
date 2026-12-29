import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import ReactECharts from 'echarts-for-react'
import { Alert, Button, Card, Spin, Typography } from 'antd'
import { RiseOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { opsEosApi, type Tendencias } from '../../../api/opsEos'
import { mensajeDeError } from '../../../components/ui'
import { C } from '../../../components/dashboard/graficas/colores'
import { EncabezadoEos, useVeEmpresa } from './comunes'

const { Text } = Typography

/** Meta de EOS para los to-dos: 90 % hechos a tiempo. */
export const META_TODOS = 90

const semanaCorta = (s: string) => dayjs(s).format('DD/MM')

/** Porcentaje entero, o null cuando no hubo nada que medir. */
export const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : null)

/** Lo que muestran las cifras de arriba. */
export function cifras(t: Tendencias) {
  const q = t.rocks.at(-1)
  const ultimas4 = t.todos.slice(-4)
  const due = ultimas4.reduce((a, x) => a + x.total, 0)
  const aTiempo = ultimas4.reduce((a, x) => a + x.aTiempo, 0)
  const calificadas = t.reuniones.filter(r => r.promedio != null)
  return {
    rocks: q ? { trimestre: q.trimestre, hechas: q.hechas, total: q.total, fuera: q.fueraDeCamino } : null,
    todosATiempo: pct(aTiempo, due),
    issuesResueltos: t.issues.reduce((a, x) => a + x.resueltos, 0),
    calificacion: calificadas.length
      ? Math.round((calificadas.reduce((a, r) => a + (r.promedio ?? 0), 0) / calificadas.length) * 10) / 10
      : null,
  }
}

const ejes = (categorias: string[], max?: number, sufijo = '') => ({
  grid: { left: 36, right: 12, top: 28, bottom: 28 },
  tooltip: { trigger: 'axis' as const },
  xAxis: { type: 'category' as const, data: categorias, axisLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
  yAxis: {
    type: 'value' as const, max, minInterval: 1,
    splitLine: { lineStyle: { color: C.grid } }, axisLabel: { color: C.muted, fontSize: 11, formatter: `{value}${sufijo}` },
  },
  textStyle: { fontFamily: 'inherit' },
})

const leyenda = { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: C.muted, fontSize: 11 } }

function Grafica({ titulo, ayuda, opcion, vacia }: { titulo: string; ayuda: string; opcion: object; vacia?: boolean }) {
  return (
    <Card size="small" title={titulo} styles={{ body: { padding: 12 } }}>
      <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>{ayuda}</Text>
      {vacia
        ? <div style={{ height: 220, display: 'grid', placeItems: 'center' }}><Text type="secondary">Todavía no hay datos.</Text></div>
        : <ReactECharts option={opcion} notMerge style={{ height: 220, width: '100%' }} opts={{ renderer: 'svg' }} />}
    </Card>
  )
}

function Cifra({ etiqueta, valor, detalle }: { etiqueta: string; valor: ReactNode; detalle?: ReactNode }) {
  return (
    <Card size="small" styles={{ body: { padding: 14 } }}>
      <Text type="secondary" style={{ fontSize: 12 }}>{etiqueta}</Text>
      <div style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.2, margin: '4px 0', fontVariantNumeric: 'tabular-nums' }}>{valor}</div>
      {detalle && <Text type="secondary" style={{ fontSize: 12 }}>{detalle}</Text>}
    </Card>
  )
}

/**
 * Admin › EOS › Tendencias: cómo va el equipo en el tiempo. Rocks por
 * trimestre, to-dos hechos a tiempo, issues que entran y salen, el Scorecard
 * en meta y cómo calificamos las reuniones.
 */
export default function TendenciasPage() {
  const veEmpresa = useVeEmpresa()
  const [datos, setDatos] = useState<Tendencias | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setError(null)
    try { setDatos(await opsEosApi.tendencias()) } catch (e) { setError(mensajeDeError(e, 'No se pudieron cargar las tendencias')) }
  }, [])
  useEffect(() => { void cargar() }, [cargar])

  const opciones = useMemo(() => {
    if (!datos) return null
    const sem = datos.semanas.map(semanaCorta)
    return {
      rocks: {
        ...ejes(datos.rocks.map(r => r.trimestre)),
        legend: leyenda,
        series: [
          { name: 'Hechos', type: 'bar', stack: 'r', data: datos.rocks.map(r => r.hechas), itemStyle: { color: C.ok } },
          { name: 'En camino', type: 'bar', stack: 'r', data: datos.rocks.map(r => r.enCamino), itemStyle: { color: C.gris1 } },
          { name: 'Fuera de camino', type: 'bar', stack: 'r', data: datos.rocks.map(r => r.fueraDeCamino), itemStyle: { color: C.alerta } },
        ],
      },
      todos: {
        ...ejes(sem, 100, '%'),
        series: [{
          name: 'A tiempo', type: 'bar', data: datos.todos.map(t => pct(t.aTiempo, t.total)), itemStyle: { color: C.serie1 },
          markLine: {
            symbol: 'none', silent: true, lineStyle: { color: C.compara, type: 'dashed' },
            label: { formatter: `Meta ${META_TODOS}%`, color: C.muted, fontSize: 11 }, data: [{ yAxis: META_TODOS }],
          },
        }],
      },
      issues: {
        ...ejes(sem),
        legend: leyenda,
        series: [
          { name: 'Nuevos', type: 'bar', data: datos.issues.map(i => i.creados), itemStyle: { color: C.gris1 } },
          { name: 'Resueltos', type: 'bar', data: datos.issues.map(i => i.resueltos), itemStyle: { color: C.serie1 } },
        ],
      },
      scorecard: {
        ...ejes(sem, 100, '%'),
        series: [{
          name: 'En meta', type: 'line', connectNulls: false, symbolSize: 6,
          data: datos.scorecard.map(s => pct(s.enMeta, s.medidos)), itemStyle: { color: C.serie1 }, lineStyle: { color: C.serie1 },
        }],
      },
      reuniones: {
        ...ejes(datos.reuniones.map(r => semanaCorta(r.fecha)), 10),
        series: [{
          name: 'Calificación', type: 'line', symbolSize: 6, data: datos.reuniones.map(r => r.promedio),
          itemStyle: { color: C.serie1 }, lineStyle: { color: C.serie1 },
        }],
      },
    }
  }, [datos])

  if (error) return <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />
  if (!datos || !opciones) return <Spin />

  const c = cifras(datos)
  const sinTodos = datos.todos.every(t => t.total === 0)
  const sinScorecard = datos.scorecard.every(s => s.medidos === 0)

  return (
    <div>
      <EncabezadoEos
        icono={<RiseOutlined />}
        titulo="Tendencias"
        ayuda={`Cómo vamos en las últimas 13 semanas.${veEmpresa ? ' Incluye lo de empresa.' : ''}`}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
        <Cifra
          etiqueta={c.rocks ? `Rocks hechos en ${c.rocks.trimestre}` : 'Rocks del trimestre'}
          valor={c.rocks ? `${c.rocks.hechas} de ${c.rocks.total}` : '—'}
          detalle={c.rocks?.fuera ? `${c.rocks.fuera} fuera de camino` : undefined}
        />
        <Cifra
          etiqueta="To-dos hechos a tiempo"
          valor={c.todosATiempo == null ? '—' : `${c.todosATiempo}%`}
          detalle={`Últimas 4 semanas · meta ${META_TODOS}%`}
        />
        <Cifra etiqueta="Issues resueltos" valor={c.issuesResueltos} detalle="Últimas 13 semanas" />
        <Cifra
          etiqueta="Calificación de las reuniones"
          valor={c.calificacion ?? '—'}
          detalle={datos.reuniones.length ? `Promedio de ${datos.reuniones.length} reuniones` : 'Todavía no hay reuniones'}
        />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
        <Grafica titulo="Rocks por trimestre" ayuda="Cuántos se cumplieron y cuántos van fuera de camino." opcion={opciones.rocks}
          vacia={datos.rocks.every(r => r.total === 0)} />
        <Grafica titulo="To-dos a tiempo" ayuda="De los que vencían cada semana, cuántos se hicieron a tiempo." opcion={opciones.todos} vacia={sinTodos} />
        <Grafica titulo="Issues nuevos y resueltos" ayuda="Si resolvemos más de los que entran, la lista baja." opcion={opciones.issues}
          vacia={datos.issues.every(i => i.creados + i.resueltos === 0)} />
        <Grafica titulo="Scorecard en meta" ayuda="De los medibles con número, cuántos cumplieron la meta." opcion={opciones.scorecard} vacia={sinScorecard} />
        <Grafica titulo="Calificación de las reuniones" ayuda="Promedio de 1 a 10 que dio el equipo al cerrar." opcion={opciones.reuniones}
          vacia={!datos.reuniones.some(r => r.promedio != null)} />
      </div>
    </div>
  )
}
