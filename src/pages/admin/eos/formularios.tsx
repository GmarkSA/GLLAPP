import { useEffect, useState } from 'react'
import { DatePicker, Form, Input, InputNumber, Radio, Select, Switch, Typography, message } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import {
  opsEosApi, type ClientesEos, type Issue, type Medible, type PersonaEos, type PlazoIssue, type Prioridad, type ReglaMedible,
  type Rock, type Todo, type UnidadMedible,
} from '../../../api/opsEos'
import { mensajeDeError } from '../../../components/ui'
import { CampoCliente, OPCIONES_PRIORIDAD, SelectorResponsables, clienteParaGuardar, useVeEmpresa } from './comunes'
import { PanelEos } from './PanelEos'
import { REGLAS, UNIDADES } from './scorecard'
import { nombrePersona } from './planImport'

const { Paragraph, Text } = Typography

/** Trimestre «Q1-2027» de una fecha. */
export const trimestreDe = (f: Dayjs) => `Q${Math.floor(f.month() / 3) + 1}-${f.year()}`

const dosColumnas = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', columnGap: 16 } as const

/** Lo que el formulario recibe para arrancar: un elemento existente o valores de partida. */
type Abierto<T> = T | 'nuevo' | null

/**
 * «De empresa»: solo para super admins. Al prenderlo, quita de los
 * responsables a quien no sea super admin, porque el staff no lo verá.
 */
function CampoEmpresa({ personas }: { personas: PersonaEos[] }) {
  const form = Form.useFormInstance()
  return (
    <Form.Item
      name="empresa"
      label="De empresa"
      valuePropName="checked"
      extra="Solo lo ven los super admins. El staff no lo ve."
    >
      <Switch
        size="small"
        onChange={on => {
          if (!on) return
          const actuales: string[] = form.getFieldValue('responsables') ?? []
          form.setFieldValue('responsables', actuales.filter(id => personas.find(p => p.id === id)?.esSuperAdmin))
        }}
      />
    </Form.Item>
  )
}

// ── Rock ─────────────────────────────────────────────────────────────────────

interface FormRock { titulo: string; descripcion?: string; responsables: string[]; fechaLimite?: Dayjs | null; empresa?: boolean }

export function FormularioRock({ abierto, inicial, personas, onCerrar, onGuardado }: {
  abierto: Abierto<Rock>
  inicial?: Partial<{ titulo: string; descripcion: string; responsables: string[]; empresa: boolean }>
  personas: PersonaEos[]
  onCerrar: () => void
  onGuardado: (r: Rock) => void
}) {
  const [form] = Form.useForm<FormRock>()
  const [guardando, setGuardando] = useState(false)
  const fechaElegida = Form.useWatch('fechaLimite', form)
  const empresa = Form.useWatch('empresa', form)
  const veEmpresa = useVeEmpresa()

  useEffect(() => {
    if (abierto === null) return
    form.setFieldsValue(abierto === 'nuevo'
      ? {
          titulo: inicial?.titulo ?? '', descripcion: inicial?.descripcion ?? '', responsables: inicial?.responsables ?? [],
          fechaLimite: null, empresa: inicial?.empresa ?? false,
        }
      : {
          titulo: abierto.titulo, descripcion: abierto.descripcion ?? '', responsables: abierto.responsables,
          fechaLimite: abierto.fechaLimite ? dayjs(abierto.fechaLimite) : null, empresa: abierto.empresa ?? false,
        })
  }, [abierto, inicial, form])

  const guardar = async () => {
    const v = await form.validateFields()
    const datos = {
      titulo: v.titulo,
      descripcion: v.descripcion ?? '',
      responsables: v.responsables ?? [],
      fechaLimite: v.fechaLimite ? v.fechaLimite.format('YYYY-MM-DD') : null,
      ...(veEmpresa ? { empresa: !!v.empresa } : {}),
    }
    setGuardando(true)
    try {
      const r = abierto === 'nuevo' ? await opsEosApi.rocks.crear(datos) : await opsEosApi.rocks.editar((abierto as Rock).id, datos)
      message.success('Rock guardado')
      onGuardado(r)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el rock'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <PanelEos abierto={abierto !== null} titulo={abierto === 'nuevo' ? 'Nuevo rock' : 'Editar rock'} onCerrar={onCerrar} onGuardar={() => void guardar()} guardando={guardando}>
      <Form form={form} layout="vertical" size="small" preserve={false} onFinish={() => void guardar()}>
        <Form.Item name="titulo" label="Rock" rules={[{ required: true, whitespace: true, message: 'Escribe el rock' }]}>
          <Input maxLength={300} placeholder="Algo concreto y medible para los próximos 90 días" autoFocus />
        </Form.Item>
        <Form.Item name="descripcion" label="Detalle">
          <Input.TextArea rows={4} maxLength={8000} placeholder="Cómo sabremos que está hecho" />
        </Form.Item>
        <Form.Item name="responsables" label="Responsables">
          <SelectorResponsables personas={personas} soloSuperAdmin={!!empresa} />
        </Form.Item>
        <Form.Item
          name="fechaLimite"
          label="Fecha límite"
          extra={fechaElegida ? `Queda en el trimestre ${trimestreDe(fechaElegida)}` : 'Sin fecha, queda en el trimestre actual'}
        >
          <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
        </Form.Item>
        {veEmpresa && <CampoEmpresa personas={personas} />}
      </Form>
    </PanelEos>
  )
}

// ── Issue ────────────────────────────────────────────────────────────────────

interface FormIssue {
  titulo: string
  descripcion?: string
  responsables: string[]
  plazo: PlazoIssue
  prioridad: Prioridad
  fechaLimite: Dayjs
  cliente?: string | null
  empresa?: boolean
}

export function FormularioIssue({ abierto, inicial, personas, clientes, onCerrar, onGuardado }: {
  abierto: Abierto<Issue>
  inicial?: Partial<{ titulo: string; descripcion: string; responsables: string[]; plazo: PlazoIssue; prioridad: Prioridad; cliente: string; empresa: boolean }>
  personas: PersonaEos[]
  clientes: ClientesEos
  onCerrar: () => void
  onGuardado: (i: Issue) => void
}) {
  const [form] = Form.useForm<FormIssue>()
  const [guardando, setGuardando] = useState(false)
  const empresa = Form.useWatch('empresa', form)
  const veEmpresa = useVeEmpresa()

  useEffect(() => {
    if (abierto === null) return
    form.setFieldsValue(abierto === 'nuevo'
      ? {
          titulo: inicial?.titulo ?? '', descripcion: inicial?.descripcion ?? '', responsables: inicial?.responsables ?? [],
          plazo: inicial?.plazo ?? 'corto', prioridad: inicial?.prioridad ?? 2, fechaLimite: dayjs().add(7, 'day'),
          cliente: inicial?.cliente ?? '', empresa: inicial?.empresa ?? false,
        }
      : {
          titulo: abierto.titulo, descripcion: abierto.descripcion ?? '', responsables: abierto.responsables, plazo: abierto.plazo,
          prioridad: abierto.prioridad, fechaLimite: dayjs(abierto.fechaLimite), cliente: abierto.clienteNombre ?? '',
          empresa: abierto.empresa ?? false,
        })
  }, [abierto, inicial, form])

  const guardar = async () => {
    const v = await form.validateFields()
    const { cliente, fechaLimite, empresa: deEmpresa, ...resto } = v
    const datos = {
      ...resto,
      descripcion: v.descripcion ?? '',
      responsables: v.responsables ?? [],
      fechaLimite: fechaLimite.format('YYYY-MM-DD'),
      ...clienteParaGuardar(cliente, clientes),
      ...(veEmpresa ? { empresa: !!deEmpresa } : {}),
    }
    setGuardando(true)
    try {
      const i = abierto === 'nuevo' ? await opsEosApi.issues.crear(datos) : await opsEosApi.issues.editar((abierto as Issue).id, datos)
      message.success('Issue guardado')
      onGuardado(i)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el issue'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <PanelEos abierto={abierto !== null} titulo={abierto === 'nuevo' ? 'Nuevo issue' : 'Editar issue'} onCerrar={onCerrar} onGuardar={() => void guardar()} guardando={guardando}>
      <Form form={form} layout="vertical" size="small" preserve={false} onFinish={() => void guardar()}>
        <Form.Item name="titulo" label="Issue" rules={[{ required: true, whitespace: true, message: 'Escribe el issue' }]}>
          <Input maxLength={300} placeholder="El tema en una línea" autoFocus />
        </Form.Item>
        <Form.Item name="descripcion" label="Identificar">
          <Input.TextArea rows={4} maxLength={8000} placeholder={'¿Por qué es importante?\n¿Quién debe participar?'} />
        </Form.Item>
        <Form.Item name="responsables" label="Responsables">
          <SelectorResponsables personas={personas} soloSuperAdmin={!!empresa} />
        </Form.Item>
        <div style={dosColumnas}>
          <Form.Item name="plazo" label="Plazo">
            <Radio.Group options={[{ value: 'corto', label: 'Corto' }, { value: 'largo', label: 'Largo' }]} optionType="button" />
          </Form.Item>
          <Form.Item name="prioridad" label="Prioridad">
            <Radio.Group options={OPCIONES_PRIORIDAD} optionType="button" />
          </Form.Item>
        </div>
        <Form.Item name="fechaLimite" label="Fecha de vencimiento" rules={[{ required: true, message: 'Elige la fecha de vencimiento' }]}>
          <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="cliente" label="Cliente">
          <CampoCliente clientes={clientes} />
        </Form.Item>
        {veEmpresa && <CampoEmpresa personas={personas} />}
      </Form>
    </PanelEos>
  )
}

// ── To-Do ────────────────────────────────────────────────────────────────────

interface FormTodo {
  titulo: string
  descripcion?: string
  responsables: string[]
  fechaLimite: Dayjs
  prioridad: Prioridad
  cliente?: string | null
  rockId?: string | null
  issueId?: string | null
}

export function FormularioTodo({ abierto, inicial, personas, clientes, rocks, issues, onCerrar, onGuardado }: {
  abierto: Abierto<Todo>
  inicial?: Partial<{ titulo: string; responsables: string[]; prioridad: Prioridad; cliente: string; rockId: string; issueId: string }>
  personas: PersonaEos[]
  clientes: ClientesEos
  rocks: Rock[]
  issues: Issue[]
  onCerrar: () => void
  onGuardado: (t: Todo) => void
}) {
  const [form] = Form.useForm<FormTodo>()
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (abierto === null) return
    form.setFieldsValue(abierto === 'nuevo'
      ? {
          titulo: inicial?.titulo ?? '', descripcion: '', responsables: inicial?.responsables ?? [], fechaLimite: dayjs().add(7, 'day'),
          prioridad: inicial?.prioridad ?? 2, cliente: inicial?.cliente ?? '', rockId: inicial?.rockId ?? null, issueId: inicial?.issueId ?? null,
        }
      : {
          titulo: abierto.titulo, descripcion: abierto.descripcion ?? '', responsables: abierto.responsables,
          fechaLimite: dayjs(abierto.fechaLimite), prioridad: abierto.prioridad ?? 2,
          cliente: abierto.clienteNombre ?? '', rockId: abierto.rockId, issueId: abierto.issueId,
        })
  }, [abierto, inicial, form])

  const guardar = async () => {
    const v = await form.validateFields()
    const datos = {
      titulo: v.titulo,
      descripcion: v.descripcion ?? '',
      responsables: v.responsables ?? [],
      fechaLimite: v.fechaLimite.format('YYYY-MM-DD'),
      prioridad: v.prioridad ?? 2,
      ...clienteParaGuardar(v.cliente, clientes),
      rockId: v.rockId ?? null,
      issueId: v.issueId ?? null,
    }
    setGuardando(true)
    try {
      const t = abierto === 'nuevo' ? await opsEosApi.todos.crear(datos) : await opsEosApi.todos.editar((abierto as Todo).id, datos)
      message.success('To-do guardado')
      onGuardado(t)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el to-do'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <PanelEos abierto={abierto !== null} titulo={abierto === 'nuevo' ? 'Nuevo to-do' : 'Editar to-do'} onCerrar={onCerrar} onGuardar={() => void guardar()} guardando={guardando}>
      <Form form={form} layout="vertical" size="small" preserve={false} onFinish={() => void guardar()}>
        <Form.Item name="titulo" label="To-do" rules={[{ required: true, whitespace: true, message: 'Escribe el to-do' }]}>
          <Input maxLength={300} placeholder="Una acción concreta" autoFocus />
        </Form.Item>
        <Form.Item name="descripcion" label="Detalle">
          <Input.TextArea rows={3} maxLength={8000} />
        </Form.Item>
        <Form.Item name="responsables" label="Responsables">
          <SelectorResponsables personas={personas} />
        </Form.Item>
        <div style={dosColumnas}>
          <Form.Item name="fechaLimite" label="Fecha de vencimiento" rules={[{ required: true, message: 'Elige la fecha de vencimiento' }]}>
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear={false} />
          </Form.Item>
          <Form.Item name="prioridad" label="Prioridad">
            <Radio.Group options={OPCIONES_PRIORIDAD} optionType="button" />
          </Form.Item>
        </div>
        <Form.Item name="cliente" label="Cliente">
          <CampoCliente clientes={clientes} />
        </Form.Item>
        <Form.Item name="rockId" label="Viene de un rock (opcional)">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            options={rocks.filter(r => r.estado !== 'descartada').map(r => ({ value: r.id, label: r.titulo }))}
          />
        </Form.Item>
        <Form.Item name="issueId" label="Viene de un issue (opcional)">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            options={issues.filter(i => i.estado === 'abierto' || i.id === form.getFieldValue('issueId')).map(i => ({ value: i.id, label: i.titulo }))}
          />
        </Form.Item>
      </Form>
    </PanelEos>
  )
}

// ── Resolver un issue ────────────────────────────────────────────────────────

interface FormResolver {
  solucion?: string
  todoTitulo?: string
  todoResponsables?: string[]
  todoFecha?: Dayjs
}

/**
 * Resolver un issue y, en el mismo paso, dejar el to-do con lo que sigue. Así
 * el issue no se cierra sin su acción, que es lo que cierra el ciclo de IDS.
 */
export function PanelResolverIssue({ issue, personas, onCerrar, onResuelto }: {
  issue: Issue | null
  personas: PersonaEos[]
  onCerrar: () => void
  onResuelto: (issue: Issue, todo: Todo | null) => void
}) {
  const [form] = Form.useForm<FormResolver>()
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!issue) return
    form.setFieldsValue({ solucion: issue.solucion ?? '', todoTitulo: '', todoResponsables: issue.responsables, todoFecha: dayjs().add(7, 'day') })
  }, [issue, form])

  const guardar = async () => {
    if (!issue) return
    const v = await form.validateFields()
    setGuardando(true)
    try {
      const resuelto = await opsEosApi.issues.editar(issue.id, { estado: 'resuelto', solucion: v.solucion?.trim() || null })
      let todo: Todo | null = null
      const titulo = v.todoTitulo?.trim()
      if (titulo) {
        try {
          todo = await opsEosApi.todos.crear({
            titulo,
            descripcion: '',
            responsables: v.todoResponsables ?? [],
            fechaLimite: (v.todoFecha ?? dayjs().add(7, 'day')).format('YYYY-MM-DD'),
            prioridad: issue.prioridad,
            clienteTenantId: issue.clienteTenantId,
            clienteNombre: issue.clienteTenantId ? null : issue.clienteNombre,
            rockId: null,
            issueId: issue.id,
          })
        } catch (e) {
          message.error(mensajeDeError(e, 'El issue quedó resuelto, pero no se pudo crear el to-do'))
        }
      }
      onResuelto(resuelto, todo)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo resolver el issue'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <PanelEos abierto={issue !== null} titulo="Resolver issue" textoGuardar="Marcar resuelto" onCerrar={onCerrar} onGuardar={() => void guardar()} guardando={guardando}>
      <Paragraph strong>{issue?.titulo}</Paragraph>
      <Form form={form} layout="vertical" size="small" preserve={false}>
        <Form.Item name="solucion" label="¿Qué decidimos?">
          <Input.TextArea rows={4} maxLength={8000} autoFocus />
        </Form.Item>
        <Text strong>Siguiente paso (opcional)</Text>
        <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 12 }}>
          Si hace falta una acción, se crea como to-do ligado a este issue.
        </Paragraph>
        <Form.Item name="todoTitulo" label="To-do">
          <Input maxLength={300} placeholder="Una acción concreta" />
        </Form.Item>
        <div style={dosColumnas}>
          <Form.Item name="todoResponsables" label="Responsables">
            <SelectorResponsables personas={personas} />
          </Form.Item>
          <Form.Item name="todoFecha" label="Fecha de vencimiento">
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear={false} />
          </Form.Item>
        </div>
      </Form>
    </PanelEos>
  )
}

// ── Medible del Scorecard ────────────────────────────────────────────────────

interface FormMedible {
  titulo: string
  descripcion?: string
  responsable?: string | null
  unidad: UnidadMedible
  regla: ReglaMedible
  meta: number
}

export function FormularioMedible({ abierto, inicial, personas, onCerrar, onGuardado }: {
  abierto: Abierto<Medible>
  inicial?: Partial<{ responsable: string }>
  personas: PersonaEos[]
  onCerrar: () => void
  onGuardado: (m: Medible) => void
}) {
  const [form] = Form.useForm<FormMedible>()
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (abierto === null) return
    form.setFieldsValue(abierto === 'nuevo'
      ? { titulo: '', descripcion: '', responsable: inicial?.responsable ?? null, unidad: 'numero', regla: 'mayor_igual', meta: undefined }
      : {
          titulo: abierto.titulo, descripcion: abierto.descripcion ?? '', responsable: abierto.responsable,
          unidad: abierto.unidad, regla: abierto.regla, meta: abierto.meta,
        })
  }, [abierto, inicial, form])

  const guardar = async () => {
    const v = await form.validateFields()
    const datos = { ...v, descripcion: v.descripcion ?? '', responsable: v.responsable ?? null }
    setGuardando(true)
    try {
      const m = abierto === 'nuevo' ? await opsEosApi.medibles.crear(datos) : await opsEosApi.medibles.editar((abierto as Medible).id, datos)
      message.success('Medible guardado')
      onGuardado(m)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el medible'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <PanelEos abierto={abierto !== null} titulo={abierto === 'nuevo' ? 'Nuevo medible' : 'Editar medible'} onCerrar={onCerrar} onGuardar={() => void guardar()} guardando={guardando}>
      <Form form={form} layout="vertical" size="small" preserve={false} onFinish={() => void guardar()}>
        <Form.Item name="titulo" label="Medible" rules={[{ required: true, whitespace: true, message: 'Escribe el medible' }]}>
          <Input maxLength={200} placeholder="Un número de la semana, como «Facturas emitidas»" autoFocus />
        </Form.Item>
        <Form.Item name="descripcion" label="Cómo se cuenta">
          <Input.TextArea rows={3} maxLength={2000} placeholder="De dónde sale el número y qué entra en él" />
        </Form.Item>
        <Form.Item name="responsable" label="Responsable" extra="Quien trae el número cada semana.">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Elige una persona"
            options={personas.filter(p => p.enEquipo).map(p => ({ value: p.id, label: nombrePersona(p) }))}
          />
        </Form.Item>
        <Form.Item name="unidad" label="Unidad">
          <Radio.Group options={UNIDADES} optionType="button" />
        </Form.Item>
        <div style={dosColumnas}>
          <Form.Item name="regla" label="Va bien cuando es">
            <Select options={REGLAS.map(r => ({ value: r.value, label: r.label }))} />
          </Form.Item>
          <Form.Item name="meta" label="Meta" rules={[{ required: true, message: 'Escribe la meta' }]}>
            <InputNumber style={{ width: '100%' }} decimalSeparator="." />
          </Form.Item>
        </div>
      </Form>
    </PanelEos>
  )
}
