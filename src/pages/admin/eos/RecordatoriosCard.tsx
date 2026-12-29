import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, Modal, Switch, Typography, message } from 'antd'
import { MailOutlined } from '@ant-design/icons'
import { opsEosApi, type EstadoRecordatorios } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { useAuthStore } from '../../../store/authStore'
import { colors } from '../../../styles/theme'

const { Text, Paragraph } = Typography

/**
 * Recordatorios diarios por correo del EOS. Solo un Super Admin los enciende o
 * apaga, porque mandan correo a todo el equipo. Cualquiera puede mandarse una
 * prueba a sí mismo para ver cómo llega.
 */
export default function RecordatoriosCard() {
  const esSuperAdmin = useAuthStore(s => !!s.user?.isSuperAdmin)
  const [estado, setEstado] = useState<EstadoRecordatorios | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cambiando, setCambiando] = useState(false)
  const [probando, setProbando] = useState(false)

  const cargar = useCallback(async () => {
    setError(null)
    try { setEstado(await opsEosApi.recordatorios.estado()) } catch (e) { setError(getApiError(e, 'No se pudo leer el estado de los recordatorios')) }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const cambiar = (activo: boolean) => {
    const hacer = async () => {
      setCambiando(true)
      try {
        setEstado(await opsEosApi.recordatorios.cambiar(activo))
        message.success(activo ? 'Recordatorios encendidos' : 'Recordatorios apagados')
      } catch (e) {
        message.error(getApiError(e, 'No se pudo cambiar'))
      } finally {
        setCambiando(false)
      }
    }
    if (!activo) { void hacer(); return }
    Modal.confirm({
      title: '¿Encender los recordatorios por correo?',
      content: (
        <div>
          <Paragraph>
            Desde mañana, cada día hábil a las {estado?.hora ?? '07:00'}, cada persona recibe un correo con sus prioridades:
            to-dos e issues de hoy o vencidos, formularios de clientes por vencer y las empresas a su cargo que no están al
            día. Los Super Admin ven además cómo van todos los clientes. Si no tiene nada, no le llega nada.
          </Paragraph>
          <Text strong>Lo recibirían:</Text>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {(estado?.destinatarios ?? []).map(d => <li key={d.id}>{d.nombre} · {d.email}</li>)}
          </ul>
        </div>
      ),
      okText: 'Encender',
      cancelText: 'Cancelar',
      onOk: hacer,
    })
  }

  const probar = async () => {
    setProbando(true)
    try {
      const r = await opsEosApi.recordatorios.prueba()
      if (r.enviado) message.success(`Te mandé la prueba a ${r.email}${r.tenia ? '' : ' (hoy no tienes pendientes)'}`)
      else message.warning('No se pudo mandar la prueba: revisa que el correo esté configurado en el servidor')
    } catch (e) {
      message.error(getApiError(e, 'No se pudo mandar la prueba'))
    } finally {
      setProbando(false)
    }
  }

  return (
    <Card size="small" title={<span><MailOutlined style={{ color: colors.muted, marginRight: 8 }} aria-hidden="true" />Recordatorios por correo</span>}>
      {error && <Alert type="error" showIcon message={error} />}
      {estado && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Switch
              checked={estado.activo}
              loading={cambiando}
              disabled={!esSuperAdmin}
              onChange={cambiar}
              aria-label="Recordatorios por correo"
            />
            <Text>
              {estado.activo
                ? `Encendidos: cada día hábil a las ${estado.hora}, a quien tenga to-dos o issues de hoy o vencidos, formularios por vencer o clientes por atender.`
                : 'Apagados. Al encenderlos, cada persona recibe en la mañana sus prioridades: to-dos, issues, formularios y clientes por atender.'}
            </Text>
          </div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            No llegan los fines de semana, en feriados de Guatemala ni a quien está de vacaciones o con permiso.
            {!esSuperAdmin && ' Solo un Super Admin puede encenderlos o apagarlos.'}
          </Text>
          {!estado.correoConfigurado && (
            <Alert type="warning" showIcon message="El correo saliente no está configurado en el servidor: no saldría ningún recordatorio." />
          )}
          <div>
            <Button size="small" loading={probando} onClick={() => void probar()}>Mandarme una prueba</Button>
          </div>
        </div>
      )}
    </Card>
  )
}
