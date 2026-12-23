import { useMemo, useState } from 'react'
import { Alert, Button, DatePicker, Input, Modal, Select, Space, Table, Typography, Upload } from 'antd'
import type { Dayjs } from 'dayjs'
import { InboxOutlined } from '@ant-design/icons'
import { opsEosApi, type PersonaEos, type ResultadoImportacion } from '../../../api/opsEos'
import { getApiError, getApiErrorBody } from '../../../api/axios'
import {
  conteoPorTipo, emparejar, filasParaCargar, leerPlan, nombrePersona, nombresDelPlan, origenDeArchivo, sinFecha, type FilaLeida,
} from './planImport'
import { EtiquetaNeutra } from '../../../components/ui'

const { Text, Paragraph } = Typography

const conteoTexto = (c: { rocks: number; issues: number; todos: number }) =>
  `${c.rocks} rocas, ${c.issues} issues y ${c.todos} to-dos`

/**
 * Carga de un plan (por ejemplo el Plan 2027) desde un CSV con las columnas
 * tipo, responsable, titulo y fecha_limite.
 *
 * Pasos: elegir el archivo, emparejar cada nombre con una persona del equipo,
 * revisar qué se va a crear y cargar. La carga es todo o nada, y repetirla con
 * el mismo nombre de carga no duplica nada.
 */
export default function ImportarPlanModal({ open, personas, onClose, onCargado }: {
  open: boolean
  personas: PersonaEos[]
  onClose: () => void
  onCargado: () => void
}) {
  const [filas, setFilas] = useState<FilaLeida[]>([])
  const [archivo, setArchivo] = useState<string | null>(null)
  const [origen, setOrigen] = useState('')
  const [mapa, setMapa] = useState<Record<string, string | null>>({})
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null)
  const [errores, setErrores] = useState<string[]>([])
  const [vistaPrevia, setVistaPrevia] = useState<ResultadoImportacion | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [fechaVacios, setFechaVacios] = useState<Dayjs | null>(null)

  const nombres = useMemo(() => nombresDelPlan(filas), [filas])
  const sinPersona = nombres.filter(n => !mapa[n])
  const faltanFecha = useMemo(() => sinFecha(filas).length, [filas])
  const equipo = personas.filter(p => p.enEquipo)

  const reiniciar = () => {
    setFilas([]); setArchivo(null); setOrigen(''); setMapa({}); setErrorArchivo(null)
    setErrores([]); setVistaPrevia(null); setResultado(null); setFechaVacios(null)
  }

  const cerrar = () => { reiniciar(); onClose() }

  const leer = async (file: File) => {
    reiniciar()
    try {
      const leidas = leerPlan(await file.text())
      if (!leidas.length) throw new Error('El archivo no tiene filas')
      setFilas(leidas)
      setArchivo(file.name)
      setOrigen(origenDeArchivo(file.name))
      setMapa(Object.fromEntries(nombresDelPlan(leidas).map(n => [n, emparejar(n, personas)])))
    } catch (e: any) {
      setErrorArchivo(e?.message ?? 'No se pudo leer el archivo')
    }
  }

  const enviar = async (simular: boolean) => {
    setTrabajando(true)
    setErrores([])
    try {
      const r = await opsEosApi.importar(origen, filasParaCargar(filas, mapa, fechaVacios?.format('YYYY-MM-DD')), simular)
      if (simular) setVistaPrevia(r)
      else { setResultado(r); onCargado() }
    } catch (e) {
      const cuerpo = getApiErrorBody(e)
      setErrores(Array.isArray(cuerpo?.errores) && cuerpo.errores.length ? cuerpo.errores : [getApiError(e, 'No se pudo cargar el plan')])
    } finally {
      setTrabajando(false)
    }
  }

  const porTipo = conteoPorTipo(filas)
  const listoParaRevisar = filas.length > 0 && sinPersona.length === 0 && /^[a-z0-9][a-z0-9-]{1,59}$/.test(origen)
    && (faltanFecha === 0 || !!fechaVacios)

  const pie = resultado
    ? [<Button key="ok" type="primary" onClick={cerrar}>Listo</Button>]
    : [
        <Button key="cancelar" onClick={cerrar}>Cancelar</Button>,
        vistaPrevia
          ? <Button key="cargar" type="primary" loading={trabajando} onClick={() => void enviar(false)}
              disabled={vistaPrevia.nuevos.rocks + vistaPrevia.nuevos.issues + vistaPrevia.nuevos.todos === 0}>
              Cargar al EOS
            </Button>
          : <Button key="revisar" type="primary" loading={trabajando} disabled={!listoParaRevisar} onClick={() => void enviar(true)}>
              Revisar antes de cargar
            </Button>,
      ]

  return (
    <Modal open={open} title="Cargar un plan al EOS" onCancel={cerrar} footer={pie} width={720} destroyOnHidden>
      {resultado ? (
        <Alert
          type="success"
          showIcon
          message="Plan cargado"
          description={
            <>
              <div>Se crearon {conteoTexto(resultado.nuevos)}.</div>
              {resultado.yaEstaban.rocks + resultado.yaEstaban.issues + resultado.yaEstaban.todos > 0 && (
                <div>Ya estaban y no se duplicaron: {conteoTexto(resultado.yaEstaban)}.</div>
              )}
            </>
          }
        />
      ) : (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Upload.Dragger accept=".csv,text/csv" multiple={false} showUploadList={false} beforeUpload={f => { void leer(f); return false }}>
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p className="ant-upload-text">{archivo ?? 'Arrastra el archivo CSV o haz clic para elegirlo'}</p>
            <p className="ant-upload-hint">Columnas: tipo, responsable, titulo, fecha_limite. El tipo es Roca, Issue o To-do.</p>
          </Upload.Dragger>

          {errorArchivo && <Alert type="error" showIcon message={errorArchivo} />}

          {filas.length > 0 && (
            <>
              <div>
                <Text strong>{filas.length} líneas: </Text>
                {Object.entries(porTipo).map(([t, n]) => <EtiquetaNeutra key={t}>{n} {t}</EtiquetaNeutra>)}
              </div>

              <div>
                <Text strong>¿Quién es quién?</Text>
                <Paragraph type="secondary" style={{ marginBottom: 8 }}>
                  Cada nombre del archivo va con una persona del equipo GLL. Algo de dos personas queda como de las dos.
                  Si alguien no aparece en la lista, márcalo como staff en Panel de plataforma › Equipo GLL.
                </Paragraph>
                <Table
                  size="small"
                  rowKey="nombre"
                  pagination={false}
                  dataSource={nombres.map(n => ({ nombre: n }))}
                  columns={[
                    { title: 'En el archivo', dataIndex: 'nombre', key: 'nombre', width: 200 },
                    {
                      title: 'Persona en Lucía', key: 'persona',
                      render: (_, { nombre }) => (
                        <Select
                          value={mapa[nombre] ?? undefined}
                          status={mapa[nombre] ? undefined : 'warning'}
                          placeholder="Elige a la persona"
                          style={{ width: '100%' }}
                          options={equipo.map(p => ({ value: p.id, label: `${nombrePersona(p)} · ${p.email}` }))}
                          onChange={v => { setMapa(m => ({ ...m, [nombre]: v ?? null })); setVistaPrevia(null) }}
                        />
                      ),
                    },
                  ]}
                />
              </div>

              {faltanFecha > 0 && (
                <div>
                  <Text strong>Fecha para lo que viene sin fecha</Text>
                  <Paragraph type="secondary" style={{ marginBottom: 8 }}>
                    {faltanFecha} {faltanFecha === 1 ? 'issue o to-do viene' : 'issues y to-dos vienen'} sin fecha, y siempre
                    llevan una. Elige cuál les pongo; después cada quien la ajusta.
                  </Paragraph>
                  <DatePicker
                    value={fechaVacios}
                    onChange={v => { setFechaVacios(v); setVistaPrevia(null) }}
                    format="DD/MM/YYYY"
                    status={fechaVacios ? undefined : 'warning'}
                  />
                </div>
              )}

              <div>
                <Text strong>Nombre de la carga</Text>
                <Input
                  value={origen}
                  onChange={e => { setOrigen(e.target.value.toLowerCase()); setVistaPrevia(null) }}
                  style={{ marginTop: 4 }}
                  maxLength={60}
                />
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Con el mismo nombre, volver a cargar el archivo no repite lo que ya está.
                </Text>
              </div>

              {vistaPrevia && (
                <Alert
                  type="info"
                  showIcon
                  message={`Se van a crear ${conteoTexto(vistaPrevia.nuevos)}.`}
                  description={vistaPrevia.yaEstaban.rocks + vistaPrevia.yaEstaban.issues + vistaPrevia.yaEstaban.todos > 0
                    ? `Ya estaban y se dejan como están: ${conteoTexto(vistaPrevia.yaEstaban)}.`
                    : undefined}
                />
              )}
            </>
          )}

          {errores.length > 0 && (
            <Alert
              type="error"
              showIcon
              message="No se cargó nada"
              description={<ul style={{ margin: 0, paddingLeft: 18 }}>{errores.map(e => <li key={e}>{e}</li>)}</ul>}
            />
          )}
        </Space>
      )}
    </Modal>
  )
}
