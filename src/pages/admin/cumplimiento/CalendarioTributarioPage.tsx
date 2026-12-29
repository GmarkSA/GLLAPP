import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, DatePicker, Form, Input, InputNumber, Modal, Popover, Select, Switch, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { CalendarOutlined, CheckOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  formulariosSatApi, textoRegla, type CalendarioMes, type FilaCalendario, type FormularioSat, type TipoRegla,
} from '../../../api/formulariosSat'
import { EstadoPunto, EtiquetaNeutra, TablaLista, mensajeDeError } from '../../../components/ui'
import { EncabezadoEos, TarjetaEos, fechaCorta, nombreDe, usePersonas } from '../eos/comunes'
import { SelectorMes, SelectorPersona, mesDeHoy, nombreMes } from './comunes'

const { Text } = Typography

const REGLAS: Array<{ value: TipoRegla; label: string }> = [
  { value: 'fin_mes_siguiente', label: 'Último día del mes siguiente' },
  { value: 'dias_habiles',      label: 'N días hábiles después del cierre' },
  { value: 'dia_mes_siguiente', label: 'Un día fijo del mes siguiente' },
  { value: 'fecha_anual',       label: 'Una fecha fija del año siguiente' },
]

/**
 * Admin › Calendario tributario: los vencimientos de cada mes. Lucía los
 * calcula con la regla de cada formulario y los feriados de Guatemala; cada mes
 * alguien del equipo los compara con el portal de la SAT, corrige los que la
 * SAT haya movido y confirma el mes. Abajo están las reglas, que también se
 * confirman una vez.
 */
export default function CalendarioTributarioPage() {
  const { personas } = usePersonas()
  const [mes, setMes] = useState(mesDeHoy)
  const [cal, setCal] = useState<CalendarioMes | null>(null)
  const [catalogo, setCatalogo] = useState<FormularioSat[]>([])
  const [responsable, setResponsable] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [editandoRegla, setEditandoRegla] = useState<FormularioSat | 'nuevo' | null>(null)

  // Mes en pantalla: una respuesta que llega tarde de otro mes no lo pisa.
  const mesVisible = useRef(mes)
  useEffect(() => { mesVisible.current = mes }, [mes])

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [c, f, conf] = await Promise.all([
        formulariosSatApi.calendario.ver(mes), formulariosSatApi.catalogo.listar(), formulariosSatApi.config.ver(),
      ])
      if (mesVisible.current !== mes) return
      setCal(c); setCatalogo(f); setResponsable(conf.responsableCalendarioId)
    } catch (e) {
      if (mesVisible.current === mes) setError(mensajeDeError(e, 'No se pudo cargar el calendario tributario'))
    } finally {
      if (mesVisible.current === mes) setCargando(false)
    }
  }, [mes])

  useEffect(() => { void cargar() }, [cargar])

  /** true si se guardó: la corrección solo cierra su ventana entonces. */
  const confirmar = async (fila: FilaCalendario, fecha?: string, nota?: string): Promise<boolean> => {
    setTrabajando(true)
    try {
      const c = await formulariosSatApi.calendario.confirmar({ formularioId: fila.formularioId, periodo: fila.periodo, fecha, nota })
      setCal(prev => (!prev || prev.mes === c.mes ? c : prev))
      return true
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo confirmar la fecha'))
      return false
    } finally {
      setTrabajando(false)
    }
  }

  const confirmarMes = async () => {
    setTrabajando(true)
    try {
      const c = await formulariosSatApi.calendario.confirmarMes(mes)
      setCal(prev => (!prev || prev.mes === c.mes ? c : prev))
      message.success(`Calendario de ${nombreMes(mes).toLowerCase()} confirmado`)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo confirmar el mes'))
    } finally {
      setTrabajando(false)
    }
  }

  const cambiarResponsable = async (id: string | null) => {
    const antes = responsable
    setResponsable(id)
    try {
      await formulariosSatApi.config.cambiar(id)
    } catch (e) {
      setResponsable(antes)
      message.error(mensajeDeError(e, 'No se pudo cambiar quién confirma el calendario'))
    }
  }

  const cambiarFormulario = async (f: FormularioSat, datos: Partial<FormularioSat>) => {
    try {
      const nuevo = await formulariosSatApi.catalogo.editar(f.id, datos)
      setCatalogo(prev => prev.map(x => (x.id === f.id ? nuevo : x)))
      if (datos.activo !== undefined) void cargar()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el formulario'))
    }
  }

  const estadoFila = (f: FilaCalendario) => (f.confirmada
    ? <EstadoPunto tono="bien">Confirmada{f.confirmadoPor ? ` por ${nombreDe(personas, f.confirmadoPor)}` : ''}</EstadoPunto>
    : <EstadoPunto tono="atencion">Por confirmar</EstadoPunto>)

  const accionesFila = (f: FilaCalendario) => (
    <div style={{ display: 'flex', gap: 6 }}>
      {!f.confirmada && (
        <Button size="small" icon={<CheckOutlined />} loading={trabajando} onClick={() => void confirmar(f, f.fecha, f.nota ?? undefined)}>
          Confirmar
        </Button>
      )}
      <CorregirFecha fila={f} onGuardar={(fecha, nota) => confirmar(f, fecha, nota)} />
    </div>
  )

  const columnas: ColumnsType<FilaCalendario> = [
    {
      title: 'Vence', key: 'fecha', width: 150,
      render: (_, f) => (
        <div>
          <div style={{ fontWeight: 600 }}>{fechaCorta(f.fecha)}</div>
          {f.corregida && <Text type="secondary" style={{ fontSize: 12 }}>Calculada: {fechaCorta(f.calculada)}</Text>}
        </div>
      ),
    },
    {
      title: 'Formulario', key: 'formulario',
      render: (_, f) => (
        <div>
          <div><span style={{ fontWeight: 600 }}>{f.codigo}</span> · {f.nombre}</div>
          {!f.reglaConfirmada && <Text type="secondary" style={{ fontSize: 12 }}>La regla de este formulario todavía no está confirmada</Text>}
          {f.nota && <div style={{ fontSize: 12 }}>{f.nota}</div>}
        </div>
      ),
    },
    { title: 'Período', key: 'periodo', width: 170, render: (_, f) => f.etiqueta },
    { title: 'Estado', key: 'estado', width: 200, render: (_, f) => estadoFila(f) },
    { title: '', key: 'acciones', width: 220, render: (_, f) => accionesFila(f) },
  ]

  const tarjeta = (f: FilaCalendario) => (
    <TarjetaEos
      titulo={`${fechaCorta(f.fecha)} · ${f.codigo}`}
      detalle={`${f.nombre} · ${f.etiqueta}`}
      pie={estadoFila(f)}
      acciones={accionesFila(f)}
    />
  )

  const columnasReglas: ColumnsType<FormularioSat> = [
    { title: 'Formulario', key: 'f', render: (_, f) => <div><span style={{ fontWeight: 600 }}>{f.codigo}</span> · {f.nombre}</div> },
    { title: 'Cada cuánto', key: 'p', width: 120, render: (_, f) => <EtiquetaNeutra>{f.periodicidad}</EtiquetaNeutra> },
    {
      title: 'Vencimiento', key: 'r',
      render: (_, f) => (
        <div>
          <div>{textoRegla(f)}</div>
          {f.notas && <Text type="secondary" style={{ fontSize: 12 }}>{f.notas}</Text>}
        </div>
      ),
    },
    {
      title: 'Regla confirmada', key: 'c', width: 150,
      render: (_, f) => <Switch checked={f.confirmada} onChange={v => void cambiarFormulario(f, { confirmada: v })} aria-label={`Regla de ${f.codigo} confirmada`} />,
    },
    {
      title: 'En uso', key: 'a', width: 90,
      render: (_, f) => <Switch checked={f.activo} onChange={v => void cambiarFormulario(f, { activo: v })} aria-label={`${f.codigo} en uso`} />,
    },
    { title: '', key: 'e', width: 60, render: (_, f) => <Button size="small" type="text" icon={<EditOutlined />} aria-label={`Editar ${f.codigo}`} onClick={() => setEditandoRegla(f)} /> },
  ]

  const pendientes = cal ? cal.total - cal.confirmados : 0
  const reglasSinConfirmar = catalogo.filter(f => f.activo && !f.confirmada).length

  return (
    <div>
      <EncabezadoEos
        icono={<CalendarOutlined />}
        titulo="Calendario tributario"
        ayuda="Vencimientos del mes calculados con la regla de cada formulario y los feriados. Compáralos con el portal de la SAT y confirma el mes."
        acciones={(
          <Button type="primary" icon={<CheckOutlined />} disabled={!pendientes} loading={trabajando} onClick={() => void confirmarMes()}>
            Confirmar el mes
          </Button>
        )}
      />

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <SelectorMes value={mes} onChange={setMes} />
        {cal && (
          cal.total === 0
            ? <Text type="secondary">No hay vencimientos en {nombreMes(mes).toLowerCase()}.</Text>
            : pendientes === 0
              ? <EstadoPunto tono="bien">Las {cal.total} fechas del mes están confirmadas</EstadoPunto>
              : <EstadoPunto tono="atencion">{pendientes} de {cal.total} fechas por confirmar</EstadoPunto>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text type="secondary">Confirma cada mes</Text>
          <SelectorPersona personas={personas} value={responsable} onChange={v => void cambiarResponsable(v)} placeholder="Nadie asignado" />
        </div>
      </div>

      {!responsable && !cargando && (
        <Alert
          type="info" showIcon style={{ marginBottom: 16 }}
          message="Elige quién confirma el calendario: el primer día hábil de cada mes le llega un to-do para revisarlo contra el portal de la SAT."
        />
      )}
      {reglasSinConfirmar > 0 && (
        <Alert
          type="warning" showIcon style={{ marginBottom: 16 }}
          message={`${reglasSinConfirmar} regla${reglasSinConfirmar === 1 ? '' : 's'} de vencimiento sin confirmar`}
          description="Son la lectura inicial de cada plazo. Revisa cada una abajo y márcala como confirmada cuando esté bien."
        />
      )}
      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<FilaCalendario>
        vacio={{ titulo: `No hay vencimientos en ${nombreMes(mes).toLowerCase()}` }}
        rowKey={f => `${f.formularioId}|${f.periodo}`}
        loading={cargando && !cal}
        dataSource={cal?.filas ?? []}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={false}
        scroll={{ x: 900 }}
      />

      {cal && cal.feriados.length > 0 && (
        <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Text type="secondary">Feriados del mes:</Text>
          {cal.feriados.map(f => (
            <EtiquetaNeutra key={f.fecha}>{fechaCorta(f.fecha)} {f.nombre}{f.medioDia ? ' (medio día)' : ''}</EtiquetaNeutra>
          ))}
        </div>
      )}

      <Card
        size="small"
        style={{ marginTop: 24 }}
        title="Reglas de cada formulario"
        extra={<Button size="small" icon={<PlusOutlined />} onClick={() => setEditandoRegla('nuevo')}>Nuevo formulario</Button>}
      >
        <TablaLista<FormularioSat>
          rowKey="id"
          dataSource={catalogo}
          columns={columnasReglas}
          pagination={false}
          scroll={{ x: 800 }}
          renderMobileCard={f => (
            <TarjetaEos
              titulo={`${f.codigo} · ${f.nombre}`}
              detalle={textoRegla(f)}
              pie={<Switch checked={f.confirmada} onChange={v => void cambiarFormulario(f, { confirmada: v })} checkedChildren="Confirmada" unCheckedChildren="Sin confirmar" />}
              acciones={<Button size="small" type="text" icon={<EditOutlined />} aria-label={`Editar ${f.codigo}`} onClick={() => setEditandoRegla(f)} />}
            />
          )}
        />
      </Card>

      <EditarRegla
        abierto={editandoRegla}
        onCerrar={() => setEditandoRegla(null)}
        onGuardado={() => { setEditandoRegla(null); void cargar() }}
      />
    </div>
  )
}

/** Corregir una fecha que la SAT movió: elige la fecha y deja una nota; queda confirmada. */
function CorregirFecha({ fila, onGuardar }: { fila: FilaCalendario; onGuardar: (fecha: string, nota?: string) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false)
  const [fecha, setFecha] = useState(fila.fecha)
  const [nota, setNota] = useState(fila.nota ?? '')
  return (
    <Popover
      open={abierto}
      onOpenChange={v => { setAbierto(v); if (v) { setFecha(fila.fecha); setNota(fila.nota ?? '') } }}
      trigger="click"
      title="Corregir la fecha"
      content={(
        <div style={{ display: 'grid', gap: 8, width: 260 }}>
          <DatePicker value={dayjs(fecha)} onChange={v => v && setFecha(v.format('YYYY-MM-DD'))} format="DD/MM/YYYY" allowClear={false} />
          <Input.TextArea rows={2} value={nota} onChange={e => setNota(e.target.value)} maxLength={1000} placeholder="Por qué cambió (opcional)" />
          <Button type="primary" onClick={() => { void onGuardar(fecha, nota.trim() || undefined).then(ok => { if (ok) setAbierto(false) }) }}>
            Guardar y confirmar
          </Button>
        </div>
      )}
    >
      <Button size="small" icon={<EditOutlined />}>Corregir</Button>
    </Popover>
  )
}

/** Alta o edición de un formulario del catálogo y su regla de vencimiento. */
function EditarRegla({ abierto, onCerrar, onGuardado }: {
  abierto: FormularioSat | 'nuevo' | null
  onCerrar: () => void
  onGuardado: () => void
}) {
  const [form] = Form.useForm()
  const [guardando, setGuardando] = useState(false)
  const tipo: TipoRegla | undefined = Form.useWatch('reglaTipo', form)
  const editando = abierto && abierto !== 'nuevo' ? abierto : null

  useEffect(() => {
    if (!abierto) return
    form.setFieldsValue(editando
      ? { codigo: editando.codigo, nombre: editando.nombre, periodicidad: editando.periodicidad, reglaTipo: editando.reglaTipo,
          reglaValor: editando.reglaValor, reglaMes: editando.reglaMes, notas: editando.notas }
      : { codigo: '', nombre: '', periodicidad: 'mensual', reglaTipo: 'fin_mes_siguiente', reglaValor: null, reglaMes: null, notas: '' })
  }, [abierto, editando, form])

  const guardar = async () => {
    const v = await form.validateFields()
    const datos: Partial<FormularioSat> = {
      codigo: v.codigo, nombre: v.nombre, periodicidad: v.periodicidad, reglaTipo: v.reglaTipo,
      reglaValor: v.reglaValor ?? null, reglaMes: v.reglaMes ?? null, notas: v.notas?.trim() || null,
    }
    setGuardando(true)
    try {
      if (editando) await formulariosSatApi.catalogo.editar(editando.id, datos)
      else await formulariosSatApi.catalogo.crear(datos)
      message.success('Formulario guardado')
      onGuardado()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el formulario'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      open={!!abierto}
      title={editando ? `Editar ${editando.codigo}` : 'Nuevo formulario'}
      onCancel={onCerrar}
      onOk={() => void guardar()}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={guardando}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" size="small" requiredMark={false}>
        <Form.Item name="codigo" label="Código" rules={[{ required: true, message: 'Escribe el código, por ejemplo SAT-2237' }]}>
          <Input maxLength={30} />
        </Form.Item>
        <Form.Item name="nombre" label="Nombre" rules={[{ required: true, message: 'Escribe el nombre' }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="periodicidad" label="Cada cuánto se presenta">
          <Select options={[{ value: 'mensual', label: 'Mensual' }, { value: 'trimestral', label: 'Trimestral' }, { value: 'anual', label: 'Anual' }]} />
        </Form.Item>
        <Form.Item name="reglaTipo" label="Cómo se calcula el vencimiento" extra="Si cae en día inhábil, pasa al siguiente día hábil.">
          <Select options={REGLAS} />
        </Form.Item>
        {tipo === 'fecha_anual' && (
          <Form.Item name="reglaMes" label="Mes" rules={[{ required: true, message: 'Elige el mes' }]}>
            <Select options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: dayjs().month(i).format('MMMM') }))} />
          </Form.Item>
        )}
        {(tipo === 'dias_habiles' || tipo === 'dia_mes_siguiente' || tipo === 'fecha_anual') && (
          <Form.Item
            name="reglaValor"
            label={tipo === 'dias_habiles' ? 'Días hábiles' : 'Día'}
            rules={[{ required: true, message: 'Escribe el número' }]}
          >
            <InputNumber min={1} max={31} style={{ width: '100%' }} />
          </Form.Item>
        )}
        <Form.Item name="notas" label="Notas">
          <Input.TextArea rows={2} maxLength={1000} placeholder="Por ejemplo, el artículo de la ley" />
        </Form.Item>
      </Form>
      {editando?.confirmada && (
        <Text type="secondary">Si cambias la regla, quedará sin confirmar hasta que la revises de nuevo.</Text>
      )}
    </Modal>
  )
}
