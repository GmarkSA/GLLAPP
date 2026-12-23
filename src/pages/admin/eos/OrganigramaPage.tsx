import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Dropdown, Empty, Form, Input, Modal, Select, Spin, Typography, message } from 'antd'
import { ApartmentOutlined, DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons'
import { opsEosApi, type PersonaEos, type Puesto } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { nombrePersona } from './planImport'
import { EncabezadoEos, Responsables, SelectorResponsables, usePersonas } from './comunes'
import { colors } from '../../../styles/theme'

const { Text, Paragraph } = Typography

interface Formulario {
  nombre: string
  personas: string[]
  padreId?: string | null
  responsabilidades?: string
}

/** Puestos de un primer organigrama de EOS, sin personas: cada quien los ajusta. */
export const BASE_EOS: Array<{ nombre: string; responsabilidades: string[]; padre?: string }> = [
  { nombre: 'Visionario', responsabilidades: ['Ideas y visión a largo plazo', 'Relaciones clave y grandes clientes', 'Cultura', 'Resolver los problemas grandes'] },
  { nombre: 'Integrador', padre: 'Visionario', responsabilidades: ['Dirigir y coordinar al equipo', 'Rendición de cuentas', 'Plan de negocio y resultados', 'Resolver issues entre divisiones'] },
  { nombre: 'Consultoría SAP', padre: 'Integrador', responsabilidades: [] },
  { nombre: 'Desarrollo Zoho', padre: 'Integrador', responsabilidades: [] },
  { nombre: 'Contabilidades', padre: 'Integrador', responsabilidades: [] },
  { nombre: 'Lucía', padre: 'Integrador', responsabilidades: [] },
]

/** Hijos de cada puesto; los que no tienen superior (o cuyo superior ya no existe) van arriba. */
export function arbol(puestos: Puesto[]): { raices: Puesto[]; hijos: Map<string, Puesto[]> } {
  const ids = new Set(puestos.map(p => p.id))
  const hijos = new Map<string, Puesto[]>()
  const raices: Puesto[] = []
  for (const p of puestos) {
    if (p.padreId && ids.has(p.padreId)) hijos.set(p.padreId, [...(hijos.get(p.padreId) ?? []), p])
    else raices.push(p)
  }
  return { raices, hijos }
}

/** El puesto y todos los que le reportan, directa o indirectamente. */
function descendientes(id: string, hijos: Map<string, Puesto[]>): Set<string> {
  const out = new Set<string>([id])
  const pila = [id]
  while (pila.length) {
    for (const h of hijos.get(pila.pop()!) ?? []) {
      if (!out.has(h.id)) { out.add(h.id); pila.push(h.id) }
    }
  }
  return out
}

function Tarjeta({ p, personas, onEditar, onEliminar, onSubpuesto }: {
  p: Puesto
  personas: PersonaEos[]
  onEditar: () => void
  onEliminar: () => void
  onSubpuesto: () => void
}) {
  const nombres = p.personas.map(id => personas.find(x => x.id === id)).filter((x): x is PersonaEos => !!x).map(nombrePersona)
  return (
    <Card
      size="small"
      style={{ width: 240, borderTop: `3px solid ${colors.border}` }}
      title={<span style={{ whiteSpace: 'normal' }}>{p.nombre}</span>}
      extra={(
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
              { key: 'sub', icon: <PlusOutlined />, label: 'Agregar puesto que le reporta' },
              { type: 'divider' },
              { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
            ],
            onClick: ({ key }) => { if (key === 'editar') onEditar(); if (key === 'sub') onSubpuesto(); if (key === 'eliminar') onEliminar() },
          }}
        >
          <Button type="text" size="small" icon={<MoreOutlined />} aria-label={`Acciones de ${p.nombre}`} />
        </Dropdown>
      )}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        {p.personas.length ? <Responsables ids={p.personas} personas={personas} /> : null}
        <Text type={nombres.length ? undefined : 'warning'} style={{ fontSize: 12 }}>
          {nombres.length ? nombres.join(' y ') : 'Vacante'}
        </Text>
      </div>
      {p.responsabilidades.length > 0
        ? <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>{p.responsabilidades.map(r => <li key={r}>{r}</li>)}</ul>
        : <Text type="secondary" style={{ fontSize: 12 }}>Sin responsabilidades escritas</Text>}
    </Card>
  )
}

/**
 * Admin › EOS › Organigrama (Accountability Chart): los puestos que necesita
 * GLL, quién ocupa cada uno, sus 3 a 5 responsabilidades y a quién reporta.
 * Primero la estructura correcta, luego las personas.
 */
export default function OrganigramaPage() {
  const { personas } = usePersonas()
  const [puestos, setPuestos] = useState<Puesto[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState<Puesto | 'nuevo' | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [creandoBase, setCreandoBase] = useState(false)
  const [form] = Form.useForm<Formulario>()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try { setPuestos(await opsEosApi.organigrama.listar()) } catch (e) { setError(getApiError(e, 'No se pudo cargar el organigrama')) } finally { setCargando(false) }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const { raices, hijos } = useMemo(() => arbol(puestos), [puestos])
  const noPuedeSerSuperior = useMemo(
    () => (editando && editando !== 'nuevo' ? descendientes(editando.id, hijos) : new Set<string>()),
    [editando, hijos],
  )

  const abrir = (p: Puesto | 'nuevo', padreId?: string | null) => {
    setEditando(p)
    form.setFieldsValue(p === 'nuevo'
      ? { nombre: '', personas: [], padreId: padreId ?? null, responsabilidades: '' }
      : { nombre: p.nombre, personas: p.personas, padreId: p.padreId, responsabilidades: p.responsabilidades.join('\n') })
  }

  const guardar = async () => {
    const v = await form.validateFields()
    setGuardando(true)
    try {
      const datos = {
        nombre: v.nombre,
        personas: v.personas ?? [],
        padreId: v.padreId ?? null,
        responsabilidades: (v.responsabilidades ?? '').split('\n').map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean),
      }
      if (editando === 'nuevo') await opsEosApi.organigrama.crear(datos)
      else if (editando) await opsEosApi.organigrama.editar(editando.id, datos)
      message.success('Puesto guardado')
      setEditando(null)
      void cargar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar el puesto'))
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = (p: Puesto) => Modal.confirm({
    title: `¿Eliminar el puesto «${p.nombre}»?`,
    content: (hijos.get(p.id)?.length ?? 0) > 0 ? 'Los puestos que le reportan se quedan, sin superior.' : undefined,
    okText: 'Eliminar', okButtonProps: { danger: true }, cancelText: 'Cancelar',
    onOk: async () => {
      try { await opsEosApi.organigrama.eliminar(p.id); void cargar() } catch (e) { message.error(getApiError(e, 'No se pudo eliminar')) }
    },
  })

  const crearBase = async () => {
    setCreandoBase(true)
    try {
      const ids = new Map<string, string>()
      for (const b of BASE_EOS) {
        const p = await opsEosApi.organigrama.crear({
          nombre: b.nombre, responsabilidades: b.responsabilidades, personas: [], padreId: b.padre ? ids.get(b.padre) ?? null : null,
        })
        ids.set(b.nombre, p.id)
      }
      message.success('Listo. Ahora asigna a cada persona y ajusta las responsabilidades.')
      void cargar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo crear la estructura'))
      void cargar()
    } finally {
      setCreandoBase(false)
    }
  }

  const rama = (p: Puesto) => {
    const suyos = hijos.get(p.id) ?? []
    return (
      <div key={p.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Tarjeta
          p={p}
          personas={personas}
          onEditar={() => abrir(p)}
          onEliminar={() => eliminar(p)}
          onSubpuesto={() => abrir('nuevo', p.id)}
        />
        {suyos.length > 0 && (
          <>
            <div style={{ width: 2, height: 16, background: colors.borderStrong }} />
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', borderTop: suyos.length > 1 ? `2px solid ${colors.borderStrong}` : undefined, paddingTop: 16 }}>
              {suyos.map(rama)}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EncabezadoEos
        icono={<ApartmentOutlined />}
        titulo="Organigrama"
        ayuda="Los puestos de GLL, quién los ocupa, sus responsabilidades y a quién reportan."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={() => abrir('nuevo')}>Nuevo puesto</Button>}
      />

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      {cargando && !puestos.length ? <Spin /> : !puestos.length ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={(
              <div style={{ maxWidth: 520, margin: '0 auto' }}>
                <Paragraph>
                  En EOS el organigrama se arma primero con los puestos que la empresa necesita y después se pone a las
                  personas. Cada puesto tiene de 3 a 5 responsabilidades claras y una sola persona que responde por él.
                </Paragraph>
                <Text type="secondary">
                  Puedes empezar con Visionario, Integrador y las cuatro divisiones de GLL, sin personas asignadas.
                </Text>
              </div>
            )}
          >
            <Button type="primary" loading={creandoBase} onClick={() => void crearBase()}>Empezar con esa estructura</Button>
            <Button style={{ marginLeft: 8 }} onClick={() => abrir('nuevo')}>Crear un puesto</Button>
          </Empty>
        </Card>
      ) : (
        <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
          <div style={{ display: 'flex', gap: 24, justifyContent: 'center', minWidth: 'max-content' }}>
            {raices.map(rama)}
          </div>
        </div>
      )}

      <Modal
        open={editando !== null}
        title={editando === 'nuevo' ? 'Nuevo puesto' : 'Editar puesto'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardar()}
        onCancel={() => setEditando(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="nombre" label="Puesto" rules={[{ required: true, whitespace: true, message: 'Escribe el nombre del puesto' }]}>
            <Input maxLength={150} placeholder="Por ejemplo: Contabilidades" />
          </Form.Item>
          <Form.Item name="personas" label="Quién lo ocupa" extra="Vacío si está vacante. Lo ideal es una sola persona por puesto.">
            <SelectorResponsables personas={personas} />
          </Form.Item>
          <Form.Item name="padreId" label="Reporta a">
            <Select
              allowClear
              placeholder="Nadie (puesto de arriba)"
              options={puestos.filter(p => !noPuedeSerSuperior.has(p.id)).map(p => ({ value: p.id, label: p.nombre }))}
            />
          </Form.Item>
          <Form.Item name="responsabilidades" label="Responsabilidades" extra="Una por línea, de 3 a 5.">
            <Input.TextArea rows={5} placeholder={'Cierres mensuales a tiempo\nLibros fiscales al día\nRutina del Cliente'} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
