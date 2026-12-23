import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Card, DatePicker, Empty, Form, Input, Modal, Space, Spin, Typography, message, type FormInstance } from 'antd'
import { AimOutlined, DeleteOutlined, EditOutlined, FileTextOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { opsEosApi, type Issue, type RespuestaVision, type Rock, type VisionGll } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { useAuthStore } from '../../../store/authStore'
import { EncabezadoEos, fechaCorta } from './comunes'
import { EstadoPunto, EtiquetaNeutra } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import { ESTADO_ROCK } from './RocksPage'

const { Text, Paragraph } = Typography
const { TextArea } = Input

/** Dos columnas (Visión y Tracción) que pasan a una sola en pantallas angostas. */
const DOS_COLUMNAS: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16, alignItems: 'start' }
/** Fecha, ingresos y ganancia en una fila. */
const TRES: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }

/** Lo que edita el formulario: las listas van como un renglón por línea. */
export interface FormularioVision {
  valores:         Array<{ nombre?: string; descripcion?: string }>
  proposito:       string
  nicho:           string
  meta10Fecha:     Dayjs | null
  meta10Texto:     string
  mercado:         string
  diferenciadores: string
  proceso:         string
  garantia:        string
  tresFecha:       Dayjs | null
  tresIngresos:    string
  tresGanancia:    string
  tresMedibles:    string
  tresComoSeVe:    string
  unoFecha:        Dayjs | null
  unoIngresos:     string
  unoGanancia:     string
  unoMedibles:     string
  unoMetas:        string
}

const lineas = (t: string | undefined) => (t ?? '').split('\n').map(x => x.trim()).filter(Boolean)
const aFecha = (f: string | null) => (f ? dayjs(f) : null)
const deFecha = (f: Dayjs | null | undefined) => (f ? f.format('YYYY-MM-DD') : null)

export function aFormulario(v: VisionGll): FormularioVision {
  return {
    valores:         v.valores.length ? v.valores : [{ nombre: '', descripcion: '' }],
    proposito:       v.enfoque.proposito,
    nicho:           v.enfoque.nicho,
    meta10Fecha:     aFecha(v.meta10.fecha),
    meta10Texto:     v.meta10.texto,
    mercado:         v.marketing.mercado,
    diferenciadores: v.marketing.diferenciadores.join('\n'),
    proceso:         v.marketing.proceso,
    garantia:        v.marketing.garantia,
    tresFecha:       aFecha(v.tresAnios.fecha),
    tresIngresos:    v.tresAnios.ingresos,
    tresGanancia:    v.tresAnios.ganancia,
    tresMedibles:    v.tresAnios.medibles.join('\n'),
    tresComoSeVe:    v.tresAnios.comoSeVe.join('\n'),
    unoFecha:        aFecha(v.unAnio.fecha),
    unoIngresos:     v.unAnio.ingresos,
    unoGanancia:     v.unAnio.ganancia,
    unoMedibles:     v.unAnio.medibles.join('\n'),
    unoMetas:        v.unAnio.metas.join('\n'),
  }
}

export function deFormulario(f: Partial<FormularioVision>): VisionGll {
  const t = (x: string | undefined) => (x ?? '').trim()
  return {
    valores: (f.valores ?? [])
      .map(v => ({ nombre: t(v?.nombre), descripcion: t(v?.descripcion) }))
      .filter(v => v.nombre || v.descripcion),
    enfoque:   { proposito: t(f.proposito), nicho: t(f.nicho) },
    meta10:    { fecha: deFecha(f.meta10Fecha), texto: t(f.meta10Texto) },
    marketing: { mercado: t(f.mercado), diferenciadores: lineas(f.diferenciadores), proceso: t(f.proceso), garantia: t(f.garantia) },
    tresAnios: {
      fecha: deFecha(f.tresFecha), ingresos: t(f.tresIngresos), ganancia: t(f.tresGanancia),
      medibles: lineas(f.tresMedibles), comoSeVe: lineas(f.tresComoSeVe),
    },
    unAnio: {
      fecha: deFecha(f.unoFecha), ingresos: t(f.unoIngresos), ganancia: t(f.unoGanancia),
      medibles: lineas(f.unoMedibles), metas: lineas(f.unoMetas),
    },
  }
}

/** Los rocks que siguen abiertos, del trimestre más cercano primero. */
export function rocksAbiertos(rocks: Rock[]): Rock[] {
  return rocks
    .filter(r => r.estado === 'en_camino' || r.estado === 'fuera_de_camino')
    .sort((a, b) => ordenTrimestre(a.trimestre) - ordenTrimestre(b.trimestre) || a.posicion - b.posicion)
}

const ordenTrimestre = (t: string) => {
  const m = /^Q([1-4])-(\d{4})$/.exec(t)
  return m ? Number(m[2]) * 10 + Number(m[1]) : 0
}

// ── Vista ────────────────────────────────────────────────────────────────────

function Seccion({ titulo, ayuda, vacio, children }: { titulo: string; ayuda: string; vacio: boolean; children: ReactNode }) {
  return (
    <Card size="small" title={titulo} style={{ marginBottom: 12, borderTop: `3px solid ${colors.admin}` }}>
      {vacio
        ? <Text type="secondary" style={{ fontSize: 13 }}>{ayuda}</Text>
        : children}
    </Card>
  )
}

function Renglones({ items }: { items: string[] }) {
  return <ul style={{ margin: 0, paddingLeft: 18 }}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div style={{ marginBottom: 6 }}>
      <Text type="secondary" style={{ fontSize: 12 }}>{etiqueta}</Text>
      <div>{valor}</div>
    </div>
  )
}

function Imagen({ v, comoSeVe }: { v: VisionGll['tresAnios'] | VisionGll['unAnio']; comoSeVe: { titulo: string; items: string[] } }) {
  return (
    <>
      <div style={TRES}>
        <Dato etiqueta="Fecha" valor={fechaCorta(v.fecha)} />
        <Dato etiqueta="Ingresos" valor={v.ingresos || '—'} />
        <Dato etiqueta="Ganancia" valor={v.ganancia || '—'} />
      </div>
      {v.medibles.length > 0 && <Dato etiqueta="Medibles" valor={<Renglones items={v.medibles} />} />}
      {comoSeVe.items.length > 0 && <Dato etiqueta={comoSeVe.titulo} valor={<Renglones items={comoSeVe.items} />} />}
    </>
  )
}

/** ¿La imagen a 3 años o el plan a 1 año no tienen nada escrito? */
const imagenVacia = (v: VisionGll['tresAnios'] | VisionGll['unAnio'], lista: string[]) =>
  !v.fecha && !v.ingresos && !v.ganancia && !v.medibles.length && !lista.length

/** rocks o issues en null: no se pudieron leer (no es lo mismo que no haber ninguno). */
function VistaVision({ v, rocks, issues, issuesAbiertos }: {
  v: VisionGll
  rocks: Rock[] | null
  issues: Issue[] | null
  issuesAbiertos: number
}) {
  const tres = v.tresAnios
  const uno = v.unAnio
  return (
    <div style={DOS_COLUMNAS}>
      <div>
        <Text strong style={{ display: 'block', margin: '4px 0 8px', color: colors.admin }}>VISIÓN · hacia dónde vamos</Text>
        <Seccion titulo="Valores centrales" vacio={!v.valores.length}
          ayuda="De 3 a 7 frases que describen cómo somos y cómo trabajamos. Sirven para contratar, reconocer y decidir.">
          {v.valores.map((x, i) => (
            <div key={i} style={{ marginBottom: 6 }}>
              <Text strong>{x.nombre}</Text>
              {x.descripcion && <div><Text type="secondary">{x.descripcion}</Text></div>}
            </div>
          ))}
        </Seccion>
        <Seccion titulo="Enfoque central" vacio={!v.enfoque.proposito && !v.enfoque.nicho}
          ayuda="Nuestro propósito (por qué existimos) y nuestro nicho (lo que hacemos mejor que nadie).">
          <Dato etiqueta="Propósito" valor={v.enfoque.proposito || '—'} />
          <Dato etiqueta="Nicho" valor={v.enfoque.nicho || '—'} />
        </Seccion>
        <Seccion titulo="Meta a 10 años" vacio={!v.meta10.texto}
          ayuda="Una sola meta grande y medible que entusiasme a todo el equipo.">
          <Paragraph style={{ marginBottom: 4 }}>{v.meta10.texto}</Paragraph>
          {v.meta10.fecha && <Text type="secondary">Para el {fechaCorta(v.meta10.fecha)}</Text>}
        </Seccion>
        <Seccion titulo="Estrategia de marketing"
          vacio={!v.marketing.mercado && !v.marketing.diferenciadores.length && !v.marketing.proceso && !v.marketing.garantia}
          ayuda="A quién le vendemos, qué nos hace distintos (3 diferenciadores), cómo trabajamos y qué garantizamos.">
          {v.marketing.mercado && <Dato etiqueta="Mercado objetivo" valor={v.marketing.mercado} />}
          {v.marketing.diferenciadores.length > 0 && <Dato etiqueta="Diferenciadores" valor={<Renglones items={v.marketing.diferenciadores} />} />}
          {v.marketing.proceso && <Dato etiqueta="Proceso probado" valor={v.marketing.proceso} />}
          {v.marketing.garantia && <Dato etiqueta="Garantía" valor={v.marketing.garantia} />}
        </Seccion>
        <Seccion titulo="Imagen a 3 años" vacio={imagenVacia(tres, tres.comoSeVe)}
          ayuda="Cómo se ve GLL en 3 años: ingresos, ganancia, medibles y cómo se ve el negocio.">
          <Imagen v={tres} comoSeVe={{ titulo: 'Cómo se ve', items: tres.comoSeVe }} />
        </Seccion>
      </div>
      <div>
        <Text strong style={{ display: 'block', margin: '4px 0 8px', color: colors.admin }}>TRACCIÓN · cómo llegamos</Text>
        <Seccion titulo="Plan a 1 año" vacio={imagenVacia(uno, uno.metas)}
          ayuda="Lo que logramos este año: ingresos, ganancia, medibles y de 3 a 7 metas.">
          <Imagen v={uno} comoSeVe={{ titulo: 'Metas del año', items: uno.metas }} />
        </Seccion>
        <Card size="small" title="Rocks abiertos" style={{ marginBottom: 12, borderTop: `3px solid ${colors.admin}` }}
          extra={<Link to="/admin/ops/rocks">Ver Rocks</Link>}>
          {rocks === null && <Text type="warning">No se pudieron cargar los rocks. Ábrelos en Rocks.</Text>}
          {rocks && (rocks.length
            ? rocks.map(r => (
              <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 6 }}>
                <EtiquetaNeutra>{r.trimestre}</EtiquetaNeutra>
                <span style={{ flex: 1 }}>{r.titulo}</span>
                <EstadoPunto tono={ESTADO_ROCK[r.estado].tono}>{ESTADO_ROCK[r.estado].texto}</EstadoPunto>
              </div>
            ))
            : <Text type="secondary">No hay rocks abiertos.</Text>)}
        </Card>
        <Card size="small" title="Issues de largo plazo" style={{ marginBottom: 12, borderTop: `3px solid ${colors.admin}` }}
          extra={<Link to="/admin/ops/issues">Ver Issues</Link>}>
          {issues === null && <Text type="warning">No se pudieron cargar los issues. Ábrelos en Issues.</Text>}
          {issues && (issues.length
            ? <Renglones items={issues.map(i => i.titulo)} />
            : (
              <Text type="secondary">
                Ningún issue marcado de largo plazo.{issuesAbiertos ? ` Hay ${issuesAbiertos} abiertos en Issues.` : ''}
              </Text>
            ))}
        </Card>
      </div>
    </div>
  )
}

// ── Editor ───────────────────────────────────────────────────────────────────

function EditorVision() {
  return (
    <div style={DOS_COLUMNAS}>
      <div>
        <Card size="small" title="Valores centrales" style={{ marginBottom: 12 }}>
          <Form.List name="valores">
            {(campos, { add, remove }) => (
              <>
                {campos.map(c => (
                  <div key={c.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <Form.Item name={[c.name, 'nombre']} style={{ flex: 1, marginBottom: 8 }}>
                      <Input placeholder="Valor" maxLength={300} />
                    </Form.Item>
                    <Form.Item name={[c.name, 'descripcion']} style={{ flex: 2, marginBottom: 8 }}>
                      <Input placeholder="Qué significa en el día a día" maxLength={2000} />
                    </Form.Item>
                    <Button type="text" icon={<DeleteOutlined />} onClick={() => remove(c.name)} aria-label="Quitar valor" />
                  </div>
                ))}
                {campos.length < 20 && <Button size="small" icon={<PlusOutlined />} onClick={() => add({ nombre: '', descripcion: '' })}>Agregar valor</Button>}
              </>
            )}
          </Form.List>
        </Card>
        <Card size="small" title="Enfoque central" style={{ marginBottom: 12 }}>
          <Form.Item name="proposito" label="Propósito"><TextArea autoSize maxLength={2000} /></Form.Item>
          <Form.Item name="nicho" label="Nicho" style={{ marginBottom: 0 }}><TextArea autoSize maxLength={2000} /></Form.Item>
        </Card>
        <Card size="small" title="Meta a 10 años" style={{ marginBottom: 12 }}>
          <Form.Item name="meta10Fecha" label="Fecha"><DatePicker format="DD/MM/YYYY" /></Form.Item>
          <Form.Item name="meta10Texto" label="Meta" style={{ marginBottom: 0 }}><TextArea autoSize maxLength={2000} /></Form.Item>
        </Card>
        <Card size="small" title="Estrategia de marketing" style={{ marginBottom: 12 }}>
          <Form.Item name="mercado" label="Mercado objetivo"><TextArea autoSize maxLength={2000} /></Form.Item>
          <Form.Item name="diferenciadores" label="Diferenciadores (uno por línea)"><TextArea autoSize={{ minRows: 3 }} /></Form.Item>
          <Form.Item name="proceso" label="Proceso probado"><TextArea autoSize maxLength={2000} /></Form.Item>
          <Form.Item name="garantia" label="Garantía" style={{ marginBottom: 0 }}><TextArea autoSize maxLength={2000} /></Form.Item>
        </Card>
        <Card size="small" title="Imagen a 3 años" style={{ marginBottom: 12 }}>
          <div style={TRES}>
            <Form.Item name="tresFecha" label="Fecha"><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="tresIngresos" label="Ingresos"><Input maxLength={300} /></Form.Item>
            <Form.Item name="tresGanancia" label="Ganancia"><Input maxLength={300} /></Form.Item>
          </div>
          <Form.Item name="tresMedibles" label="Medibles (uno por línea)"><TextArea autoSize={{ minRows: 3 }} /></Form.Item>
          <Form.Item name="tresComoSeVe" label="Cómo se ve (uno por línea)" style={{ marginBottom: 0 }}><TextArea autoSize={{ minRows: 4 }} /></Form.Item>
        </Card>
      </div>
      <div>
        <Card size="small" title="Plan a 1 año" style={{ marginBottom: 12 }}>
          <div style={TRES}>
            <Form.Item name="unoFecha" label="Fecha"><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="unoIngresos" label="Ingresos"><Input maxLength={300} /></Form.Item>
            <Form.Item name="unoGanancia" label="Ganancia"><Input maxLength={300} /></Form.Item>
          </div>
          <Form.Item name="unoMedibles" label="Medibles (uno por línea)"><TextArea autoSize={{ minRows: 3 }} /></Form.Item>
          <Form.Item name="unoMetas" label="Metas del año (una por línea)" style={{ marginBottom: 0 }}><TextArea autoSize={{ minRows: 4 }} /></Form.Item>
        </Card>
        <Alert
          type="info"
          showIcon
          message="Rocks e issues se toman solos"
          description="La Visión muestra los rocks abiertos y los issues de largo plazo tal como están en sus pantallas. Se editan allí."
        />
      </div>
    </div>
  )
}

/** El formulario con su propio store: cada contenido nuevo (key) empieza limpio. */
function FormularioEditor({ inicial, formRef }: { inicial: FormularioVision; formRef: MutableRefObject<FormInstance<FormularioVision> | null> }) {
  const [form] = Form.useForm<FormularioVision>()
  useEffect(() => {
    formRef.current = form
    return () => { if (formRef.current === form) formRef.current = null }
  }, [form, formRef])
  return <Form form={form} layout="vertical" size="small" initialValues={inicial}><EditorVision /></Form>
}

/**
 * Admin › EOS › Visión (V/TO): hacia dónde va GLL y cómo llega. El equipo con
 * Ops System la lee; un Super Admin la edita. El contenido vive en el backend:
 * nada del plan de GLL va en este código.
 */
export default function VisionPage() {
  const esSuperAdmin = useAuthStore(s => !!s.user?.isSuperAdmin)
  const [datos, setDatos] = useState<RespuestaVision | null>(null)
  const [rocks, setRocks] = useState<Rock[] | null>([])
  const [issues, setIssues] = useState<Issue[] | null>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [inicial, setInicial] = useState<FormularioVision | null>(null)
  const [version, setVersion] = useState(0)
  const [deplantilla, setDeplantilla] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const formRef = useRef<FormInstance<FormularioVision> | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [v, r, i] = await Promise.all([
        opsEosApi.vision.ver(),
        opsEosApi.rocks.listar().catch(() => null),
        opsEosApi.issues.listar({ estado: 'abierto' }).catch(() => null),
      ])
      setDatos(v)
      setRocks(r)
      setIssues(i)
    } catch (e) {
      setError(getApiError(e, 'No se pudo cargar la visión'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const abiertos = useMemo(() => (rocks ? rocksAbiertos(rocks) : null), [rocks])
  const largoPlazo = useMemo(() => (issues ? issues.filter(i => i.plazo === 'largo') : null), [issues])

  const editando = inicial !== null

  // Cada contenido nuevo monta un formulario nuevo (version), con su propio
  // store: así la plantilla no se mezcla con lo que había en el editor.
  const abrirEditor = (f: FormularioVision) => {
    setInicial(f)
    setVersion(n => n + 1)
  }

  const empezarEdicion = (v: VisionGll) => abrirEditor(aFormulario(v))

  const llenarConPlantilla = async () => {
    try {
      const [p] = await opsEosApi.vision.plantillas()
      if (!p) { message.info('No hay contenido preparado para llenar la visión'); return }
      const aplicar = () => {
        abrirEditor(aFormulario(p.vision))
        setDeplantilla(p.titulo)
      }
      if (editando || (datos && !datos.vacia)) {
        Modal.confirm({
          title: 'Reemplazar lo escrito en el editor',
          content: `Se pone en el editor la visión de «${p.titulo}». Nada se guarda hasta que presiones Guardar.`,
          okText: 'Poner en el editor',
          cancelText: 'Cancelar',
          onOk: aplicar,
        })
      } else aplicar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo traer el contenido del plan'))
    }
  }

  const guardar = async () => {
    setGuardando(true)
    try {
      const r = await opsEosApi.vision.guardar(deFormulario(formRef.current?.getFieldsValue(true) ?? inicial ?? {}))
      setDatos(r)
      setInicial(null)
      setDeplantilla(null)
      message.success('Visión guardada')
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar la visión'))
    } finally {
      setGuardando(false)
    }
  }

  const cancelar = () => { setInicial(null); setDeplantilla(null) }

  const acciones = esSuperAdmin && datos && !cargando
    ? (editando
      ? (
        <Space>
          <Button icon={<FileTextOutlined />} onClick={llenarConPlantilla}>Llenar con el Plan 2027</Button>
          <Button onClick={cancelar}>Cancelar</Button>
          <Button type="primary" loading={guardando} onClick={guardar}>Guardar</Button>
        </Space>
      )
      : <Button icon={<EditOutlined />} onClick={() => empezarEdicion(datos.vision)}>Editar</Button>)
    : undefined

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <EncabezadoEos
        icono={<AimOutlined />}
        titulo="Visión (V/TO)"
        ayuda="Hacia dónde va GLL y cómo vamos a llegar, en una sola hoja que todo el equipo comparte."
        acciones={acciones}
      />
      {datos?.actualizadoAt && !editando && (
        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
          Actualizada el {dayjs(datos.actualizadoAt).format('DD/MM/YYYY')}{datos.actualizadoPor ? ` por ${datos.actualizadoPor}` : ''}
        </Text>
      )}
      <div style={{ marginTop: 16 }}>
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
        {cargando && <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>}

        {!cargando && datos && inicial && (
          <>
            {deplantilla && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message={`Lleno con «${deplantilla}»`}
                description="Revísalo y ajusta lo que haga falta. Nada se guarda hasta que presiones Guardar."
              />
            )}
            <FormularioEditor key={version} inicial={inicial} formRef={formRef} />
          </>
        )}

        {!cargando && datos && !editando && datos.vacia && (
          <Card>
            <Empty description={esSuperAdmin
              ? 'Todavía no hay visión escrita. Puedes escribirla desde cero o llenarla con la del Plan 2027 y ajustarla.'
              : 'Todavía no hay visión escrita. Un Super Admin la puede escribir.'}>
              {esSuperAdmin && (
                <Space>
                  <Button type="primary" icon={<FileTextOutlined />} onClick={llenarConPlantilla}>Llenar con el Plan 2027</Button>
                  <Button icon={<EditOutlined />} onClick={() => empezarEdicion(datos.vision)}>Escribirla</Button>
                </Space>
              )}
            </Empty>
          </Card>
        )}

        {!cargando && datos && !editando && !datos.vacia && (
          <VistaVision v={datos.vision} rocks={abiertos} issues={largoPlazo} issuesAbiertos={issues?.length ?? 0} />
        )}
      </div>
    </div>
  )
}
