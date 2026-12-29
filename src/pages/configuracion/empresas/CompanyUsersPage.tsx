import { useState, useEffect, useCallback } from 'react'
import {
  Table, Button, Modal, Select, Space, Popconfirm,
  message, Typography, Avatar, Tooltip,
} from 'antd'
import { PlusOutlined, DeleteOutlined, UserOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import { useParams } from 'react-router-dom'
import { companiesApi } from '../../../api/companies'
import { getUsers, type TenantUser } from '../../../api/usuarios'
import { useCompanyStore } from '../../../store/companyStore'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const { Title } = Typography

const COMPANY_ROLES = [
  { value: 'admin',    label: 'Administrador Empresa', color: colors.action },
  { value: 'contador', label: 'Contador',              color: colors.muted },
  { value: 'usuario',  label: 'Usuario',               color: 'default' },
  { value: 'consulta', label: 'Consulta',              color: 'cyan' },
]

const roleLabel = (roleIds: string[]) => {
  const id = roleIds?.[0]
  return COMPANY_ROLES.find(r => r.value === id) ?? null
}

interface CompanyUser {
  id:        string
  userId:    string
  companyId: string
  roleIds:   string[]
  isActive:  boolean
}

export default function CompanyUsersPage() {
  const { id: urlCompanyId }  = useParams<{ id: string }>()
  const activeCompany         = useCompanyStore(s => s.activeCompany)
  const companyId             = urlCompanyId ?? activeCompany?.id ?? null
  const companyName           = activeCompany?.id === companyId
    ? (activeCompany?.legalName ?? companyId)
    : companyId

  const [assignments, setAssignments] = useState<CompanyUser[]>([])
  const [tenantUsers, setTenantUsers] = useState<TenantUser[]>([])
  const [loading, setLoading]         = useState(false)
  const [modal, setModal]             = useState(false)
  const [selectedUser, setSelectedUser] = useState<string | null>(null)
  const [saving, setSaving]           = useState(false)
  const [updatingRole, setUpdatingRole] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const [users, all] = await Promise.all([
        companiesApi.getCompanyUsers(companyId),
        getUsers(),
      ])
      setAssignments(Array.isArray(users) ? users : [])
      setTenantUsers(Array.isArray(all) ? all : [])
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron cargar los usuarios'))
    } finally {
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => { load() }, [load])

  const getUser = (userId: string) => tenantUsers.find(u => u.id === userId)

  const handleAssign = async () => {
    if (!companyId || !selectedUser) return
    setSaving(true)
    try {
      await companiesApi.assignUser(companyId, { userId: selectedUser })
      message.success('Usuario asignado correctamente')
      setModal(false)
      setSelectedUser(null)
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo asignar usuario'))
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async (userId: string) => {
    if (!companyId) return
    try {
      await companiesApi.removeCompanyUser(companyId, userId)
      message.success('Acceso revocado')
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo revocar acceso'))
    }
  }

  const handleRoleChange = async (userId: string, newRole: string) => {
    if (!companyId) return
    setUpdatingRole(userId)
    try {
      await companiesApi.updateCompanyUser(companyId, userId, { roleIds: [newRole] })
      message.success('Rol actualizado')
      load()
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo actualizar rol'))
    } finally {
      setUpdatingRole(null)
    }
  }

  const assignedIds = new Set(assignments.map(a => a.userId))
  const availableUsers = tenantUsers.filter(u => !assignedIds.has(u.id))

  const columns: ColumnsType<CompanyUser> = [
    {
      title: 'Usuario',
      key: 'user',
      render: (_: any, r: CompanyUser) => {
        const u = getUser(r.userId)
        if (!u) return <span style={{ color: colors.muted2 }}>{r.userId.slice(0, 8)}…</span>
        const initials = `${u.firstName?.[0] ?? ''}${u.lastName?.[0] ?? ''}`.toUpperCase()
        return (
          <Space>
            <Avatar size={28} style={{ background: colors.action, fontSize: 11 }}>{initials || <UserOutlined />}</Avatar>
            <div>
              <div style={{ fontWeight: 500, fontSize: 13 }}>{u.firstName} {u.lastName}</div>
              <div style={{ fontSize: 11, color: colors.muted }}>{u.email}</div>
            </div>
          </Space>
        )
      },
    },
    {
      title: 'Estado',
      key: 'status',
      width: 100,
      render: (_: any, r: CompanyUser) => {
        const u = getUser(r.userId)
        return u
          ? <Etiqueta color={u.status === 'active' ? 'success' : 'default'}>{u.status}</Etiqueta>
          : null
      },
    },
    {
      title: 'Rol en empresa',
      key: 'role',
      width: 210,
      render: (_: any, r: CompanyUser) => {
        const u = getUser(r.userId)
        if (u?.isSuperAdmin) {
          return <Etiqueta color={colors.danger}>Super Admin</Etiqueta>
        }
        const current = roleLabel(r.roleIds)
        return (
          <Select
            size="small"
            style={{ width: 190 }}
            value={current?.value ?? 'usuario'}
            loading={updatingRole === r.userId}
            onChange={(val: string) => handleRoleChange(r.userId, val)}
            options={COMPANY_ROLES.map(role => ({
              value: role.value,
              label: (
                <Space size={4}>
                  <Etiqueta color={role.color} style={{ margin: 0, fontSize: 11 }}>{role.label}</Etiqueta>
                </Space>
              ),
            }))}
          />
        )
      },
    },
    {
      title: '',
      width: 60,
      render: (_: any, r: CompanyUser) => (
        <Tooltip title="Revocar acceso">
          <Popconfirm title="¿Revocar acceso de este usuario?" onConfirm={() => handleRemove(r.userId)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Tooltip>
      ),
    },
  ]

  if (!companyId) {
    return <div style={{ padding: 24, color: colors.muted2 }}>Seleccione una empresa para gestionar sus usuarios.</div>
  }

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            <UserOutlined style={{ marginRight: 8, color: colors.action }} />
            Usuarios — {companyName}
          </Title>
          <div style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
            {assignments.length} usuario{assignments.length !== 1 ? 's' : ''} con acceso
          </div>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setModal(true)}
          disabled={availableUsers.length === 0}
        >
          Asignar usuario
        </Button>
      </div>

      <ResponsiveTable
        scroll={{ y: 'calc(100vh - 330px)' }}
        rowKey="userId"
        columns={columns}
        dataSource={assignments}
        loading={loading}
        size="small"
        pagination={false}
        locale={{ emptyText: 'Ningún usuario asignado a esta empresa' }}
        mobileEmptyText="Ningún usuario asignado a esta empresa"
        renderMobileCard={(r: CompanyUser) => {
          const u = getUser(r.userId)
          const actual = roleLabel(r.roleIds)
          return (
            <MobileCard
              chevron={false}
              title={u ? `${u.firstName} ${u.lastName}` : `${r.userId.slice(0, 8)}…`}
              subtitle={u?.email}
              status={u ? <Etiqueta color={u.status === 'active' ? 'success' : 'default'}>{u.status}</Etiqueta> : null}
              extra={
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {/* El rol se cambia aquí mismo, como en la tabla; un Super
                      Admin no se toca. */}
                  {u?.isSuperAdmin
                    ? <Etiqueta color={colors.danger} style={{ margin: 0 }}>Super Admin</Etiqueta>
                    : (
                      <Select
                        size="small"
                        style={{ flex: 1, minWidth: 0 }}
                        value={actual?.value ?? 'usuario'}
                        loading={updatingRole === r.userId}
                        onChange={(val: string) => handleRoleChange(r.userId, val)}
                        options={COMPANY_ROLES.map(role => ({ value: role.value, label: role.label }))}
                      />
                    )}
                  <Popconfirm title="¿Revocar acceso de este usuario?" onConfirm={() => handleRemove(r.userId)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </div>
              }
            />
          )
        }}
      />

      <Modal
        title="Asignar usuario a empresa"
        open={modal}
        onCancel={() => { setModal(false); setSelectedUser(null) }}
        onOk={handleAssign}
        confirmLoading={saving}
        okText="Asignar"
        okButtonProps={{ disabled: !selectedUser }}
      >
        <div style={{ marginTop: 16 }}>
          <Select
            style={{ width: '100%' }}
            placeholder="Seleccionar usuario..."
            showSearch
            optionFilterProp="label"
            value={selectedUser}
            onChange={setSelectedUser}
            options={availableUsers.map(u => ({
              value: u.id,
              label: `${u.firstName} ${u.lastName} (${u.email})`,
            }))}
          />
          {availableUsers.length === 0 && (
            <div style={{ marginTop: 8, color: colors.muted, fontSize: 12 }}>
              Todos los usuarios del tenant ya tienen acceso a esta empresa.
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}
