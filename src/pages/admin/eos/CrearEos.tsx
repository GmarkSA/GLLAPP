import { useEffect, useState } from 'react'
import { Button, Dropdown } from 'antd'
import { CheckSquareOutlined, FlagOutlined, IssuesCloseOutlined, PlusOutlined } from '@ant-design/icons'
import { opsEosApi, type ClientesEos, type Issue, type PersonaEos, type Rock } from '../../../api/opsEos'
import { useAuthStore } from '../../../store/authStore'
import { FormularioIssue, FormularioRock, FormularioTodo } from './formularios'
import { useCrearEos } from './estadoCrear'

/**
 * El botón Crear de la barra de Admin: un rock, un issue o un to-do desde
 * cualquier pantalla, sin salir de lo que se está viendo. Es lo más rápido
 * para anotar algo en plena reunión.
 */
export function BotonCrearEos({ compacto }: { compacto?: boolean }) {
  const abrir = useCrearEos(s => s.abrir)
  const yo = useAuthStore(s => s.user?.id)
  const mios = yo ? { responsables: [yo] } : {}
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        items: [
          { key: 'todo', icon: <CheckSquareOutlined />, label: 'To-do' },
          { key: 'issue', icon: <IssuesCloseOutlined />, label: 'Issue' },
          { key: 'rock', icon: <FlagOutlined />, label: 'Rock' },
        ],
        onClick: ({ key }) => abrir(key as 'rock' | 'issue' | 'todo', mios),
      }}
    >
      <Button icon={<PlusOutlined />} data-testid="crear-eos">{!compacto && 'Crear'}</Button>
    </Dropdown>
  )
}

/** Los formularios que abre el botón Crear (y los atajos de las listas). */
export function CrearEosHost() {
  const { tipo, inicial, cerrar, cambio } = useCrearEos()
  const [personas, setPersonas] = useState<PersonaEos[]>([])
  const [clientes, setClientes] = useState<ClientesEos>({ lucia: [], otros: [] })
  const [rocks, setRocks] = useState<Rock[]>([])
  const [issues, setIssues] = useState<Issue[]>([])

  // Lo que piden los formularios se carga al abrir uno, no al entrar a Admin.
  useEffect(() => {
    if (!tipo) return
    void opsEosApi.personas().then(setPersonas).catch(() => setPersonas([]))
    if (tipo !== 'rock') void opsEosApi.clientes().then(setClientes).catch(() => undefined)
    if (tipo === 'todo') {
      void opsEosApi.rocks.listar().then(setRocks).catch(() => setRocks([]))
      void opsEosApi.issues.listar().then(setIssues).catch(() => setIssues([]))
    }
  }, [tipo])

  const listo = () => { cerrar(); cambio() }

  return (
    <>
      <FormularioRock abierto={tipo === 'rock' ? 'nuevo' : null} inicial={inicial} personas={personas} onCerrar={cerrar} onGuardado={listo} />
      <FormularioIssue abierto={tipo === 'issue' ? 'nuevo' : null} inicial={inicial} personas={personas} clientes={clientes} onCerrar={cerrar} onGuardado={listo} />
      <FormularioTodo
        abierto={tipo === 'todo' ? 'nuevo' : null}
        inicial={inicial}
        personas={personas}
        clientes={clientes}
        rocks={rocks}
        issues={issues}
        onCerrar={cerrar}
        onGuardado={listo}
      />
    </>
  )
}
