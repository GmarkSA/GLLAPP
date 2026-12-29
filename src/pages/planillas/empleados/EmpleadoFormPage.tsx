import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert, Button, Card, Collapse, DatePicker, Form, Input, InputNumber, Modal,
  Popconfirm, Select, Space, Spin, Table, Typography, message,
} from 'antd'
import {
  ArrowLeftOutlined, SaveOutlined, DollarOutlined, UserDeleteOutlined,
  FileTextOutlined, SolutionOutlined, PlusOutlined, EditOutlined, DeleteOutlined,
  CalculatorOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import SelectorDimensionesAnaliticas from '../../../components/SelectorDimensionesAnaliticas'
import { GUATE_ACH_BANKS, ACCOUNT_FORMAT_RULES } from '../../../constants/guateAchBanks'
import {
  getEmpleado, crearEmpleado, actualizarEmpleado, cambiarSalario, darDeBajaEmpleado,
  descargarContratoLaboral, descargarConstanciaLaboral, getCentrosTrabajo,
  getAusenciasEmpleado, guardarAusenciaEmpleado, eliminarAusenciaEmpleado,
  getGocesVacaciones, guardarGoceVacaciones, eliminarGoceVacaciones,
  nombreCompleto, type EmpleadoDetalle, type ContratoLaboral, type CentroTrabajo, type AusenciaEmpleado, type GoceVacaciones,
} from '../../../api/planillas-empleados'
import { getParametroFiscal } from '../../../api/planillas'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Text, Title } = Typography
const fmtQ = (n: number) => `Q ${Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`

const MOTIVO_LABEL: Record<string, string> = {
  ALTA: 'Alta', AUMENTO: 'Aumento', AJUSTE: 'Ajuste', CAMBIO_PUESTO: 'Cambio de puesto', OTRO: 'Otro',
}

const TIPO_CONTRATO_LABORAL_LABEL: Record<string, string> = {
  INDEFINIDO: 'Plazo indefinido', PLAZO_FIJO: 'Plazo fijo', POR_OBRA: 'Por obra determinada',
}

export default function EmpleadoFormPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const esNuevo = !id || id === 'nuevo'
  const [form] = Form.useForm()
  const [salarioForm] = Form.useForm()
  const [empleado, setEmpleado] = useState<EmpleadoDetalle | null>(null)
  const [centros, setCentros] = useState<CentroTrabajo[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [modalSalario, setModalSalario] = useState(false)
  const [modalBaja, setModalBaja] = useState(false)
  const [bajando, setBajando] = useState(false)
  const [bajaForm] = Form.useForm()
  const [ausencias, setAusencias] = useState<AusenciaEmpleado[]>([])
  const [modalAusencia, setModalAusencia] = useState(false)
  const [ausenciaEditando, setAusenciaEditando] = useState<AusenciaEmpleado | null>(null)
  const [ausenciaForm] = Form.useForm()
  const [goces, setGoces] = useState<GoceVacaciones[]>([])
  const [modalGoce, setModalGoce] = useState(false)
  const [goceEditando, setGoceEditando] = useState<GoceVacaciones | null>(null)
  const [goceForm] = Form.useForm()
  // Bonificación incentivo de ley (Parámetros fiscales) — para mostrar el total
  // resultante y que no se confunda el extra con el monto completo pactado.
  const [bonifDeLey, setBonifDeLey] = useState<number | null>(null)

  useEffect(() => {
    getCentrosTrabajo().then(setCentros).catch(() => {})
    getParametroFiscal(dayjs().year())
      .then(p => setBonifDeLey(p ? Number(p.montoBonificacionIncentivo) : null))
      .catch(() => setBonifDeLey(null))
  }, [])

  /** "Q 250.00 de ley + Q 500.00 = Q 750.00 al mes" */
  const ayudaBonificacion = (extra: number | null | undefined) => {
    if (bonifDeLey == null) return 'Monto que se le paga POR ENCIMA de la bonificación de ley. Dejar en 0 si solo lleva la de ley.'
    const e = Number(extra) || 0
    return e > 0
      ? `${fmtQ(bonifDeLey)} de ley + ${fmtQ(e)} = ${fmtQ(bonifDeLey + e)} al mes`
      : `Solo la de ley: ${fmtQ(bonifDeLey)} al mes`
  }

  const cargarAusencias = () => {
    if (esNuevo) return
    getAusenciasEmpleado(id!).then(setAusencias).catch(() => {})
  }

  useEffect(cargarAusencias, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const cargarGoces = () => {
    if (esNuevo) return
    getGocesVacaciones(id!).then(setGoces).catch(() => {})
  }

  useEffect(cargarGoces, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const cargar = () => {
    if (esNuevo) return
    setLoading(true)
    getEmpleado(id!)
      .then(e => {
        setEmpleado(e)
        form.setFieldsValue({
          ...e,
          fechaAlta: e.fechaAlta ? dayjs(e.fechaAlta) : null,
          fechaNacimiento: e.fechaNacimiento ? dayjs(e.fechaNacimiento) : null,
          fechaAntiguedad: e.fechaAntiguedad ? dayjs(e.fechaAntiguedad) : null,
          dimensiones: { centroCostoId: e.centroCostoId, centroBeneficioId: e.centroBeneficioId },
        })
      })
      .catch(() => message.error('Error cargando empleado'))
      .finally(() => setLoading(false))
  }

  useEffect(cargar, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async () => {
    try {
      const vals = await form.validateFields()
      setSaving(true)
      const dto: any = {
        ...vals,
        fechaAlta: vals.fechaAlta?.format('YYYY-MM-DD'),
        fechaNacimiento: vals.fechaNacimiento?.format('YYYY-MM-DD') ?? null,
        fechaAntiguedad: vals.fechaAntiguedad?.format('YYYY-MM-DD') ?? null,
        fechaFinPactada: vals.fechaFinPactada?.format('YYYY-MM-DD') ?? null,
        centroCostoId: vals.dimensiones?.centroCostoId ?? null,
        centroBeneficioId: vals.dimensiones?.centroBeneficioId ?? null,
        bancoNombre: vals.bancoCodigo
          ? GUATE_ACH_BANKS.find(b => b.bankCodeGTQ === vals.bancoCodigo)?.name ?? null
          : null,
      }
      delete dto.dimensiones

      if (esNuevo) {
        const creado = await crearEmpleado(dto)
        if (creado.advertenciaSalarioMinimo) {
          Modal.warning({ title: 'Advertencia de salario mínimo', content: creado.advertenciaSalarioMinimo })
        }
        message.success('Empleado creado')
        navigate(`/planillas/empleados/${creado.id}`, { replace: true })
      } else {
        delete dto.salarioInicial
        await actualizarEmpleado(id!, dto)
        message.success('Empleado actualizado')
        cargar()
      }
    } catch (e: any) {
      if (e?.errorFields) return
      message.error(mensajeDeError(e, 'No se pudo guardar'))
    } finally {
      setSaving(false)
    }
  }

  /** Abre el modal con la vigencia actual cargada, para no perder lo ya pactado */
  const abrirCambioSalario = () => {
    const vigente = empleado?.historialSalarios.find(h => h.fechaFin == null)
    salarioForm.setFieldsValue({
      salarioOrdinarioMensual: vigente ? Number(vigente.salarioOrdinarioMensual) : undefined,
      bonificacionAdicional: Number(vigente?.bonificacionAdicional) || 0,
      tipoContratoLaboral: vigente?.tipoContrato ?? 'INDEFINIDO',
      fechaFinPactada: vigente?.fechaFinPactada ? dayjs(vigente.fechaFinPactada) : null,
      horarioTrabajo: vigente?.horarioTrabajo ?? null,
    })
    setModalSalario(true)
  }

  const aplicarCambioSalario = async () => {
    try {
      const vals = await salarioForm.validateFields()
      const r = await cambiarSalario(id!, {
        salarioOrdinarioMensual: vals.salarioOrdinarioMensual,
        bonificacionAdicional: vals.bonificacionAdicional ?? 0,
        fechaInicio: vals.fechaInicio.format('YYYY-MM-DD'),
        motivoCambio: vals.motivoCambio,
        notas: vals.notas,
        tipoContratoLaboral: vals.tipoContratoLaboral,
        fechaFinPactada: vals.fechaFinPactada?.format('YYYY-MM-DD') ?? null,
        horarioTrabajo: vals.horarioTrabajo,
      })
      if (r.advertenciaSalarioMinimo) {
        Modal.warning({ title: 'Advertencia de salario mínimo', content: r.advertenciaSalarioMinimo })
      }
      message.success('Salario actualizado — vigencia anterior cerrada')
      setModalSalario(false)
      salarioForm.resetFields()
      cargar()
    } catch (e: any) {
      if (e?.errorFields) return
      message.error(mensajeDeError(e, 'No se pudo cambiar el salario'))
    }
  }

  const abrirBaja = () => {
    bajaForm.setFieldsValue({ fechaBaja: dayjs() })
    setModalBaja(true)
  }

  /**
   * Baja directa: solo fecha de baja. Deja al empleado en estado BAJA para que
   * no genere más movimientos (no entra en las siguientes planillas). El
   * finiquito —cálculo de prestaciones— se hace aparte y después; hay un mes.
   */
  const aplicarBaja = async () => {
    try {
      const vals = await bajaForm.validateFields()
      setBajando(true)
      await darDeBajaEmpleado(id!, vals.fechaBaja.format('YYYY-MM-DD'))
      message.success('Empleado dado de baja. Ya no generará movimientos en planilla. El finiquito se calcula aparte.')
      setModalBaja(false)
      bajaForm.resetFields()
      cargar()
    } catch (e: any) {
      if (e?.errorFields) return
      message.error(mensajeDeError(e, 'No se pudo dar de baja'))
    } finally {
      setBajando(false)
    }
  }

  const descargarContrato = async () => {
    try {
      await descargarContratoLaboral(id!, empleado!.codigo)
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo generar el contrato laboral'))
    }
  }

  const descargarConstancia = async () => {
    try {
      await descargarConstanciaLaboral(id!, empleado!.codigo)
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo generar la constancia laboral'))
    }
  }

  const abrirNuevaAusencia = () => {
    setAusenciaEditando(null)
    ausenciaForm.resetFields()
    ausenciaForm.setFieldsValue({ tipo: 'LICENCIA' })
    setModalAusencia(true)
  }

  const abrirEditarAusencia = (a: AusenciaEmpleado) => {
    setAusenciaEditando(a)
    ausenciaForm.setFieldsValue({
      tipo: a.tipo, motivo: a.motivo,
      fechaInicio: dayjs(a.fechaInicio), fechaFin: dayjs(a.fechaFin),
    })
    setModalAusencia(true)
  }

  const guardarAusencia = async () => {
    try {
      const vals = await ausenciaForm.validateFields()
      await guardarAusenciaEmpleado(id!, {
        id: ausenciaEditando?.id,
        tipo: vals.tipo,
        fechaInicio: vals.fechaInicio.format('YYYY-MM-DD'),
        fechaFin: vals.fechaFin.format('YYYY-MM-DD'),
        motivo: vals.motivo,
      })
      message.success(ausenciaEditando ? 'Ausencia actualizada' : 'Ausencia registrada')
      setModalAusencia(false)
      cargarAusencias()
    } catch (e: any) {
      if (e?.errorFields) return
      message.error(mensajeDeError(e, 'No se pudo guardar la ausencia'))
    }
  }

  const eliminarAusencia = async (ausenciaId: string) => {
    try {
      await eliminarAusenciaEmpleado(id!, ausenciaId)
      message.success('Ausencia eliminada')
      cargarAusencias()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo eliminar'))
    }
  }

  const ausenciasColumns = [
    {
      title: 'Tipo', dataIndex: 'tipo', width: 110,
      render: (v: string) => <Etiqueta color={v === 'LICENCIA' ? 'blue' : 'orange'}>{v === 'LICENCIA' ? 'Licencia' : 'Suspensión'}</Etiqueta>,
    },
    { title: 'Desde', dataIndex: 'fechaInicio', width: 110, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    { title: 'Hasta', dataIndex: 'fechaFin', width: 110, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    { title: 'Motivo', dataIndex: 'motivo', render: (v: string | null) => <Text style={{ fontSize: 12 }}>{v ?? ''}</Text> },
    {
      title: '', key: 'acciones', width: 70,
      render: (_: any, a: AusenciaEmpleado) => (
        <Space size={0}>
          <Button type="text" size="small" icon={<EditOutlined />} onClick={() => abrirEditarAusencia(a)} />
          <Popconfirm title="¿Eliminar esta ausencia?" okText="Eliminar" cancelText="Cancelar" onConfirm={() => eliminarAusencia(a.id)}>
            <Button type="text" size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const abrirNuevoGoce = () => {
    setGoceEditando(null)
    goceForm.resetFields()
    setModalGoce(true)
  }

  const abrirEditarGoce = (g: GoceVacaciones) => {
    setGoceEditando(g)
    goceForm.setFieldsValue({
      diasGozados: g.diasGozados, notas: g.notas,
      fechaInicio: dayjs(g.fechaInicio), fechaFin: dayjs(g.fechaFin),
    })
    setModalGoce(true)
  }

  const guardarGoce = async () => {
    try {
      const vals = await goceForm.validateFields()
      await guardarGoceVacaciones(id!, {
        id: goceEditando?.id,
        fechaInicio: vals.fechaInicio.format('YYYY-MM-DD'),
        fechaFin: vals.fechaFin.format('YYYY-MM-DD'),
        diasGozados: vals.diasGozados,
        notas: vals.notas,
      })
      message.success(goceEditando ? 'Goce actualizado' : 'Goce de vacaciones registrado')
      setModalGoce(false)
      cargarGoces()
    } catch (e: any) {
      if (e?.errorFields) return
      message.error(mensajeDeError(e, 'No se pudo guardar el goce de vacaciones'))
    }
  }

  const eliminarGoce = async (goceId: string) => {
    try {
      await eliminarGoceVacaciones(id!, goceId)
      message.success('Goce eliminado')
      cargarGoces()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo eliminar'))
    }
  }

  const gocesColumns = [
    { title: 'Desde', dataIndex: 'fechaInicio', width: 110, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    { title: 'Hasta', dataIndex: 'fechaFin', width: 110, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    { title: 'Días gozados', dataIndex: 'diasGozados', width: 110, align: 'right' as const },
    { title: 'Notas', dataIndex: 'notas', render: (v: string | null) => <Text style={{ fontSize: 12 }}>{v ?? ''}</Text> },
    {
      title: '', key: 'acciones', width: 70,
      render: (_: any, g: GoceVacaciones) => (
        <Space size={0}>
          <Button type="text" size="small" icon={<EditOutlined />} onClick={() => abrirEditarGoce(g)} />
          <Popconfirm title="¿Eliminar este goce?" okText="Eliminar" cancelText="Cancelar" onConfirm={() => eliminarGoce(g.id)}>
            <Button type="text" size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const historialColumns = [
    { title: 'Vigencia desde', dataIndex: 'fechaInicio', width: 120, render: (v: string) => dayjs(v).format('DD/MM/YYYY') },
    {
      title: 'Hasta', dataIndex: 'fechaFin', width: 120,
      render: (v: string | null) => v ? dayjs(v).format('DD/MM/YYYY') : <Etiqueta color={colors.success} style={{ fontSize: 10 }}>vigente</Etiqueta>,
    },
    {
      title: 'Salario mensual', dataIndex: 'salarioOrdinarioMensual', width: 140, align: 'right' as const,
      render: (v: number) => <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{fmtQ(v)}</Text>,
    },
    {
      title: 'Bonif. adicional', dataIndex: 'bonificacionAdicional', width: 130, align: 'right' as const,
      render: (v: number) => Number(v) > 0
        ? <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{fmtQ(v)}</Text>
        : <Text type="secondary" style={{ fontSize: 12 }}>—</Text>,
    },
    { title: 'Motivo', dataIndex: 'motivoCambio', width: 130, render: (v: string) => MOTIVO_LABEL[v] ?? v },
    { title: 'Tipo de contrato', dataIndex: 'tipoContrato', width: 140, render: (v: string) => TIPO_CONTRATO_LABORAL_LABEL[v] ?? v },
    { title: 'Notas', dataIndex: 'notas', render: (v: string | null) => <Text style={{ fontSize: 12 }}>{v ?? ''}</Text> },
  ]

  return (
    <div style={{ maxWidth: 1000 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <Space align="start">
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/planillas/empleados')} style={{ marginTop: 2 }} />
          <div>
            <Title level={4} style={{ margin: 0, color: colors.ink }}>
              {esNuevo ? 'Nuevo empleado' : empleado ? nombreCompleto(empleado) : 'Empleado'}
            </Title>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {esNuevo
                ? 'Alta con salario inicial y saldos de adopción'
                : `Código ${empleado?.codigo ?? ''} · ${empleado?.estado ?? ''}`}
            </Text>
          </div>
        </Space>
        <Space wrap>
          {!esNuevo && empleado && (
            <>
              <Button icon={<FileTextOutlined />} onClick={descargarContrato}>Contrato laboral</Button>
              <Button icon={<SolutionOutlined />} onClick={descargarConstancia}>Constancia laboral</Button>
            </>
          )}
          {!esNuevo && empleado?.estado === 'ACTIVO' && (
            <>
              <Button icon={<DollarOutlined />} onClick={abrirCambioSalario}>Cambiar salario o bonificación</Button>
              <Button danger icon={<UserDeleteOutlined />} onClick={abrirBaja}>
                Dar de baja
              </Button>
            </>
          )}
          {/* El finiquito se calcula antes o DESPUÉS de la baja (hay un mes), así
              que sigue disponible cuando el empleado ya está en BAJA. */}
          {!esNuevo && (empleado?.estado === 'ACTIVO' || empleado?.estado === 'BAJA') && (
            <Button icon={<CalculatorOutlined />} onClick={() => navigate(`/planillas/finiquitos/nuevo/${id}`)}>
              Finiquito
            </Button>
          )}
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={guardar}>
            {esNuevo ? 'Crear empleado' : 'Guardar cambios'}
          </Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        <Form form={form} layout="vertical" size="small" labelWrap
          initialValues={{
            tipoActividadEconomica: 'NO_AGRICOLA',
            circunscripcionEconomica: 'CE1',
            tipoJornada: 'DIURNA',
            tipoContrato: 'TIEMPO_COMPLETO',
            tipoContratoLaboral: 'INDEFINIDO',
            metodoPago: 'INSTITUCION_FINANCIERA',
            monedaCuenta: 'GTQ',
            ingresosAcumuladosInicial: 0,
            isrRetenidoInicial: 0,
            igssLaboralInicial: 0,
            vacacionesDiasPendientesInicial: 0,
          }}>

          <Card size="small" title={<Text strong>Identificación</Text>} style={{ borderRadius: 8, marginBottom: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0 12px' }}>
              <Form.Item name="codigo" label="Código" rules={[{ required: true, message: 'Requerido' }]}>
                <Input placeholder="EMP-001" />
              </Form.Item>
              <Form.Item name="primerNombre" label="Primer nombre" rules={[{ required: true, message: 'Requerido' }]}>
                <Input />
              </Form.Item>
              <Form.Item name="segundoNombre" label="Segundo nombre">
                <Input />
              </Form.Item>
              <Form.Item name="fechaNacimiento" label="Fecha de nacimiento">
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
              </Form.Item>
              <Form.Item name="primerApellido" label="Primer apellido" rules={[{ required: true, message: 'Requerido' }]}>
                <Input />
              </Form.Item>
              <Form.Item name="segundoApellido" label="Segundo apellido">
                <Input />
              </Form.Item>
              <Form.Item name="apellidoCasada" label="Apellido de casada"
                tooltip="El archivo IGSS lo pide como campo separado">
                <Input />
              </Form.Item>
              <Form.Item name="dpi" label="DPI">
                <Input />
              </Form.Item>
              <Form.Item name="nit" label="NIT">
                <Input />
              </Form.Item>
              <Form.Item name="telefono" label="Teléfono">
                <Input />
              </Form.Item>
              <Form.Item name="email" label="Correo electrónico" rules={[{ type: 'email', message: 'Correo inválido' }]}>
                <Input />
              </Form.Item>
              <Form.Item name="direccion" label="Dirección">
                <Input />
              </Form.Item>
            </div>
          </Card>

          <Card size="small" title={<Text strong>Datos laborales</Text>} style={{ borderRadius: 8, marginBottom: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0 12px' }}>
              <Form.Item name="puesto" label="Puesto">
                <Input />
              </Form.Item>
              <Form.Item name="tipoJornada" label="Tipo de jornada"
                tooltip="Arts. 116-117 CT — Diurna 8h/día, Nocturna 6h, Mixta 7h. Define el divisor del valor-hora.">
                <Select options={[
                  { value: 'DIURNA', label: 'Diurna (06:00–18:00)' },
                  { value: 'NOCTURNA', label: 'Nocturna (18:00–06:00)' },
                  { value: 'MIXTA', label: 'Mixta' },
                ]} />
              </Form.Item>
              <Form.Item name="tipoContrato" label="Tipo de contrato">
                <Select options={[
                  { value: 'TIEMPO_COMPLETO', label: 'Tiempo completo' },
                  { value: 'TIEMPO_PARCIAL', label: 'Tiempo parcial' },
                ]} />
              </Form.Item>
              <Form.Item name="fechaAlta" label="Fecha de alta" rules={[{ required: true, message: 'Requerido' }]}>
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
              </Form.Item>
              <Form.Item name="tipoActividadEconomica" label="Actividad económica"
                tooltip="Determina el salario mínimo aplicable (AG 256-2025)">
                <Select options={[
                  { value: 'NO_AGRICOLA', label: 'No agrícola' },
                  { value: 'AGRICOLA', label: 'Agrícola' },
                  { value: 'EXPORTACION_MAQUILA', label: 'Exportación / maquila' },
                ]} />
              </Form.Item>
              <Form.Item name="circunscripcionEconomica" label="Circunscripción"
                tooltip="CE1 = Departamento de Guatemala · CE2 = resto del país">
                <Select options={[
                  { value: 'CE1', label: 'CE1 — Depto. Guatemala' },
                  { value: 'CE2', label: 'CE2 — Resto del país' },
                ]} />
              </Form.Item>
              <Form.Item name="numeroAfiliadoIGSS" label="No. afiliado IGSS">
                <Input />
              </Form.Item>
              <Form.Item name="codigoOcupacionIGSS" label="Código ocupación IGSS">
                <Input />
              </Form.Item>
              <Form.Item name="centroTrabajoId" label="Centro de trabajo IGSS"
                tooltip="Requerido para el archivo de planilla electrónica IGSS">
                <Select allowClear placeholder="Seleccionar centro"
                  options={centros.map(c => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))} />
              </Form.Item>
            </div>
            {esNuevo && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0 12px', borderTop: '1px dashed rgba(10,10,10,0.08)', paddingTop: 12 }}>
                <Form.Item name="salarioInicial" label="Salario ordinario mensual (Q)"
                  tooltip="Crea la primera vigencia del historial salarial. Los cambios posteriores se hacen con 'Cambiar salario' para no perder trazabilidad."
                  rules={[{ required: true, message: 'Requerido' }]}>
                  <InputNumber style={{ width: '100%' }} min={0.01} precision={2} />
                </Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, cur) => prev.bonificacionAdicional !== cur.bonificacionAdicional}>
                  {({ getFieldValue }) => (
                    <Form.Item name="bonificacionAdicional" label="Bonificación adicional (Q/mes)"
                      tooltip="Lo que se le paga POR ENCIMA de la bonificación incentivo de ley, que está en Parámetros fiscales. Si el bono pactado es Q750, aquí van Q500."
                      extra={<Text type="secondary" style={{ fontSize: 11 }}>{ayudaBonificacion(getFieldValue('bonificacionAdicional'))}</Text>}>
                      <InputNumber style={{ width: '100%' }} min={0} precision={2} placeholder="0.00" />
                    </Form.Item>
                  )}
                </Form.Item>
                <Form.Item name="tipoContratoLaboral" label="Tipo de contrato laboral"
                  tooltip="Para el contrato laboral imprimible — plazo indefinido, plazo fijo u obra determinada">
                  <Select options={Object.entries(TIPO_CONTRATO_LABORAL_LABEL).map(([value, label]) => ({ value, label }))} />
                </Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, cur) => prev.tipoContratoLaboral !== cur.tipoContratoLaboral}>
                  {({ getFieldValue }) => getFieldValue('tipoContratoLaboral') !== 'INDEFINIDO' && (
                    <Form.Item name="fechaFinPactada" label="Fecha fin pactada"
                      rules={[{ required: true, message: 'Requerido' }]}>
                      <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                    </Form.Item>
                  )}
                </Form.Item>
                <Form.Item name="horarioTrabajo" label="Horario de trabajo"
                  tooltip="Texto libre para el contrato, ej. 'Lunes a viernes de 8:00 a 17:00 horas'">
                  <Input />
                </Form.Item>
              </div>
            )}
          </Card>

          {!esNuevo && empleado && (
            <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }} styles={{ body: { padding: 0 } }}
              title={<Text strong>Salario y bonificación vigentes</Text>}
              extra={
                <Space size={14} wrap>
                  {empleado.salarioVigente != null && (
                    <Text style={{ fontSize: 12 }}>
                      Salario: <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtQ(empleado.salarioVigente)}</Text>
                    </Text>
                  )}
                  <Text style={{ fontSize: 12 }}>
                    Bonificación adicional:{' '}
                    <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {fmtQ(Number(empleado.bonificacionAdicionalVigente) || 0)}
                    </Text>
                    {bonifDeLey != null && (
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        {' '}· {fmtQ(bonifDeLey + (Number(empleado.bonificacionAdicionalVigente) || 0))} al mes con la de ley
                      </Text>
                    )}
                  </Text>
                  {empleado.estado === 'ACTIVO' && (
                    <Button size="small" icon={<DollarOutlined />} onClick={abrirCambioSalario}>Cambiar</Button>
                  )}
                </Space>
              }>
              <Table
                size="small" rowKey="id" pagination={false}
                dataSource={empleado.historialSalarios} columns={historialColumns}
              />
            </Card>
          )}

          {!esNuevo && empleado && (
            <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }} styles={{ body: { padding: 0 } }}
              title={<Text strong>Licencias y suspensiones (IGSS)</Text>}
              extra={<Button size="small" icon={<PlusOutlined />} onClick={abrirNuevaAusencia}>Registrar</Button>}>
              <Table
                size="small" rowKey="id" pagination={false}
                dataSource={ausencias} columns={ausenciasColumns}
                locale={{ emptyText: 'Sin licencias ni suspensiones registradas' }}
              />
            </Card>
          )}

          {!esNuevo && empleado && (
            <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }} styles={{ body: { padding: 0 } }}
              title={<Text strong>Goces de vacaciones</Text>}
              extra={<Button size="small" icon={<PlusOutlined />} onClick={abrirNuevoGoce}>Registrar</Button>}>
              <Table
                size="small" rowKey="id" pagination={false}
                dataSource={goces} columns={gocesColumns}
                locale={{ emptyText: 'Sin goces de vacaciones registrados — el saldo pendiente se acumula automáticamente' }}
              />
            </Card>
          )}

          <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }}
            title={<Text strong>Pago de planilla</Text>}
            extra={<Text type="secondary" style={{ fontSize: 11 }}>Alimenta el lote de pagos que se sube al banco de la empresa</Text>}>
            <Form.Item name="metodoPago" label="Método de pago">
              <Select options={[
                { value: 'INSTITUCION_FINANCIERA', label: 'Institución financiera (depósito a cuenta)' },
                { value: 'CHEQUE', label: 'Cheque' },
                { value: 'BILLETERA_ELECTRONICA', label: 'Billetera electrónica' },
                { value: 'OTRO', label: 'Otro' },
              ]} />
            </Form.Item>
            <Form.Item noStyle shouldUpdate={(prev, cur) =>
              prev.metodoPago !== cur.metodoPago ||
              prev.bancoCodigo !== cur.bancoCodigo ||
              prev.tipoCuentaBancaria !== cur.tipoCuentaBancaria}>
              {({ getFieldValue }) => {
                if (getFieldValue('metodoPago') !== 'INSTITUCION_FINANCIERA') return null
                const banco = GUATE_ACH_BANKS.find(b => b.bankCodeGTQ === getFieldValue('bancoCodigo'))
                const tipo = String(getFieldValue('tipoCuentaBancaria') ?? '').toLowerCase()
                const regla = banco && ACCOUNT_FORMAT_RULES.find(r =>
                  r.bankName === banco.name && (r.productType === tipo || r.productType === 'todas'))
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 2fr', gap: '0 12px' }}>
                    <Form.Item name="bancoCodigo" label="Institución financiera"
                      rules={[{ required: true, message: 'Requerido' }]}>
                      <Select showSearch optionFilterProp="label" placeholder="Seleccionar banco"
                        options={GUATE_ACH_BANKS.map(b => ({ value: b.bankCodeGTQ, label: b.name }))} />
                    </Form.Item>
                    <Form.Item name="tipoCuentaBancaria" label="Tipo"
                      rules={[{ required: true, message: 'Requerido' }]}>
                      <Select options={[
                        { value: 'MONETARIA', label: 'Monetaria' },
                        { value: 'AHORRO', label: 'Ahorro' },
                      ]} />
                    </Form.Item>
                    <Form.Item name="monedaCuenta" label="Moneda"
                      rules={[{ required: true, message: 'Requerido' }]}>
                      <Select options={[
                        { value: 'GTQ', label: 'GTQ' },
                        { value: 'USD', label: 'USD' },
                      ]} />
                    </Form.Item>
                    <Form.Item name="numeroCuentaBancaria" label="Número de cuenta"
                      tooltip="Se guarda como texto: conserva ceros a la izquierda y guiones (p.ej. G&T usa agencia-cuenta-dígito)"
                      rules={[{ required: true, message: 'Requerido' }]}
                      extra={regla
                        ? <span style={{ fontSize: 11 }}>{banco!.shortName} {tipo || ''}: {regla.length} dígitos{regla.prefix !== 'N/A' ? ` · ${regla.prefix}` : ''}{regla.notes ? ` · ${regla.notes}` : ''}</span>
                        : undefined}>
                      <Input placeholder="Solo números, con ceros y guiones si aplica" />
                    </Form.Item>
                  </div>
                )
              }}
            </Form.Item>
          </Card>

          <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }}
            title={<Text strong>Dimensiones analíticas por defecto</Text>}
            extra={<Text type="secondary" style={{ fontSize: 11 }}>Se heredan en cada corrida de planilla; se pueden sobreescribir por período</Text>}>
            <Form.Item name="dimensiones" noStyle>
              <SelectorDimensionesAnaliticas layout="form" size="small" />
            </Form.Item>
          </Card>

          <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }}
            title={<Text strong>Retención de ISR</Text>}
            extra={<Text type="secondary" style={{ fontSize: 11 }}>Solo se usa si la planilla se corre con «ISR proyectado»</Text>}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0 12px' }}>
              <Form.Item name="isrProyectadoMensual" label="ISR proyectado mensual (Q)"
                tooltip="El monto que registraste en RetenISR del SAT para este empleado, calculado sobre lo que recibió al cierre del año anterior. Si la corrida usa ISR proyectado, se le descuenta este monto fijo todos los meses, sin recalcular."
                extra={<Text type="secondary" style={{ fontSize: 11 }}>
                  Q 0.00 = sin proyección registrada en SAT
                </Text>}>
                <InputNumber style={{ width: '100%' }} min={0} precision={2} placeholder="0.00" />
              </Form.Item>
            </div>
          </Card>

          <Collapse
            style={{ marginBottom: 16 }}
            items={[{
              key: 'saldos',
              label: <Text strong style={{ fontSize: 13 }}>Saldos iniciales — adopción del módulo a mitad de año</Text>,
              children: (
                <>
                  <Alert type="info" showIcon style={{ marginBottom: 12 }}
                    message="Solo si el empleado ya trabajaba antes de usar este módulo."
                    description="Estos acumulados permiten que la proyección de ISR, las vacaciones y la antigüedad para prestaciones sean correctas desde la primera planilla." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0 12px' }}>
                    <Form.Item name="fechaAntiguedad" label="Fecha real de inicio laboral"
                      tooltip="Si es anterior al alta en el sistema. Base para antigüedad de indemnización y vacaciones.">
                      <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                    </Form.Item>
                    <Form.Item name="saldosInicialesAnio" label="Año de los acumulados">
                      <InputNumber style={{ width: '100%' }} min={2020} max={2100} precision={0} placeholder={String(dayjs().year())} />
                    </Form.Item>
                    <Form.Item name="vacacionesDiasPendientesInicial" label="Días de vacaciones pendientes">
                      <InputNumber style={{ width: '100%' }} min={0} precision={2} />
                    </Form.Item>
                    <Form.Item name="ingresosAcumuladosInicial" label="Ingresos gravados acumulados (Q)"
                      tooltip="Lo ya pagado en el año fiscal antes de la primera planilla en el sistema — insumo de la proyección de ISR.">
                      <InputNumber style={{ width: '100%' }} min={0} precision={2} />
                    </Form.Item>
                    <Form.Item name="isrRetenidoInicial" label="ISR ya retenido (Q)">
                      <InputNumber style={{ width: '100%' }} min={0} precision={2} />
                    </Form.Item>
                    <Form.Item name="igssLaboralInicial" label="IGSS laboral ya pagado (Q)"
                      tooltip="Deducible de la renta imponible en la proyección de ISR.">
                      <InputNumber style={{ width: '100%' }} min={0} precision={2} />
                    </Form.Item>
                  </div>
                </>
              ),
            }]}
          />

          <Form.Item name="notas" label="Notas">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Spin>

      <Modal
        title={goceEditando ? 'Editar goce de vacaciones' : 'Registrar goce de vacaciones'}
        open={modalGoce} onCancel={() => setModalGoce(false)}
        onOk={guardarGoce} okText="Guardar" cancelText="Cancelar"
        destroyOnHidden
      >
        <Form form={goceForm} layout="vertical" size="small">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
            <Form.Item name="fechaInicio" label="Desde" rules={[{ required: true, message: 'Requerido' }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
            <Form.Item name="fechaFin" label="Hasta" rules={[{ required: true, message: 'Requerido' }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
          </div>
          <Form.Item name="diasGozados" label="Días gozados" rules={[{ required: true, message: 'Requerido' }]}>
            <InputNumber style={{ width: '100%' }} min={0.5} precision={2} />
          </Form.Item>
          <Form.Item name="notas" label="Notas">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={ausenciaEditando ? 'Editar ausencia' : 'Registrar licencia o suspensión'}
        open={modalAusencia} onCancel={() => setModalAusencia(false)}
        onOk={guardarAusencia} okText="Guardar" cancelText="Cancelar"
        destroyOnHidden
      >
        <Form form={ausenciaForm} layout="vertical" size="small">
          <Form.Item name="tipo" label="Tipo" rules={[{ required: true, message: 'Requerido' }]}>
            <Select options={[
              { value: 'LICENCIA', label: 'Licencia' },
              { value: 'SUSPENSION', label: 'Suspensión' },
            ]} />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
            <Form.Item name="fechaInicio" label="Desde" rules={[{ required: true, message: 'Requerido' }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
            <Form.Item name="fechaFin" label="Hasta" rules={[{ required: true, message: 'Requerido' }]}>
              <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
            </Form.Item>
          </div>
          <Form.Item name="motivo" label="Motivo">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Cambiar salario o bonificación"
        open={modalSalario}
        onCancel={() => setModalSalario(false)}
        onOk={aplicarCambioSalario}
        okText="Aplicar cambio" cancelText="Cancelar"
        destroyOnHidden
      >
        <Alert type="info" showIcon style={{ marginBottom: 12 }}
          message="La vigencia actual se cierra el día anterior y se abre una nueva."
          description="El historial completo se conserva para calcular aguinaldo y Bono 14 proporcionales con el salario correcto de cada mes." />
        <Form form={salarioForm} layout="vertical" size="small"
          initialValues={{ motivoCambio: 'AUMENTO', fechaInicio: dayjs() }}>
          <Form.Item name="salarioOrdinarioMensual" label="Nuevo salario ordinario mensual (Q)"
            rules={[{ required: true, message: 'Requerido' }]}>
            <InputNumber style={{ width: '100%' }} min={0.01} precision={2} />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.bonificacionAdicional !== cur.bonificacionAdicional}>
            {({ getFieldValue }) => (
              <Form.Item name="bonificacionAdicional" label="Bonificación adicional (Q/mes)"
                tooltip="Lo que se le paga por encima de la bonificación incentivo de ley. Si solo cambia el salario, déjala como está."
                extra={<Text type="secondary" style={{ fontSize: 11 }}>{ayudaBonificacion(getFieldValue('bonificacionAdicional'))}</Text>}>
                <InputNumber style={{ width: '100%' }} min={0} precision={2} placeholder="0.00" />
              </Form.Item>
            )}
          </Form.Item>
          <Form.Item name="fechaInicio" label="Vigente desde" rules={[{ required: true, message: 'Requerido' }]}>
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="motivoCambio" label="Motivo">
            <Select options={Object.entries(MOTIVO_LABEL).filter(([k]) => k !== 'ALTA')
              .map(([value, label]) => ({ value, label }))} />
          </Form.Item>
          <Form.Item name="tipoContratoLaboral" label="Tipo de contrato laboral">
            <Select options={Object.entries(TIPO_CONTRATO_LABORAL_LABEL).map(([value, label]) => ({ value, label }))} />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.tipoContratoLaboral !== cur.tipoContratoLaboral}>
            {({ getFieldValue }) => getFieldValue('tipoContratoLaboral') !== 'INDEFINIDO' && (
              <Form.Item name="fechaFinPactada" label="Fecha fin pactada" rules={[{ required: true, message: 'Requerido' }]}>
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
              </Form.Item>
            )}
          </Form.Item>
          <Form.Item name="horarioTrabajo" label="Horario de trabajo">
            <Input />
          </Form.Item>
          <Form.Item name="notas" label="Notas">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Dar de baja al empleado"
        open={modalBaja}
        onCancel={() => setModalBaja(false)}
        onOk={aplicarBaja}
        okText="Guardar baja" cancelText="Cancelar"
        okButtonProps={{ danger: true, loading: bajando }}
        destroyOnHidden
      >
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message="El empleado quedará inactivo y no generará más movimientos."
          description="A partir de la fecha de baja ya no entra en las planillas. El finiquito (cálculo de indemnización, vacaciones, Bono 14 y aguinaldo) se hace aparte y puede registrarse después." />
        <Form form={bajaForm} layout="vertical" size="small">
          <Form.Item name="fechaBaja" label="Fecha de baja"
            rules={[{ required: true, message: 'Indica la fecha de baja' }]}>
            <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
