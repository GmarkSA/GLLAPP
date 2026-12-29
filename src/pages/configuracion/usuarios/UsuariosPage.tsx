import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Table, Button, Avatar, Space, Typography, Modal, Form,
  Input, Select, Tooltip, Badge, Popconfirm, message, Checkbox,
  Tabs, Divider, Empty, Spin, Collapse, Switch, Alert,
} from 'antd'
import {
  PlusOutlined, EditOutlined, UserOutlined, CrownOutlined,
  TeamOutlined, BankOutlined, KeyOutlined, DeleteOutlined,
  LockOutlined, SettingOutlined, SaveOutlined, UnlockOutlined,
} from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'
import {
  getUsers, getRoles, getPermissions, createUser, updateUser, deleteUser,
  resetUserPassword, bloquearUser, desbloquearUser,
  createRole, updateRolePermissions, deleteRole,
  type TenantUser, type RoleSummary, type PermissionSummary,
} from '../../../api/usuarios'
import { nivelPorPermisos, nivelEfectivo, opcionesRecorte, valorSelector, NIVEL_LABEL } from '../../../auth/nivelModulo'
import { getApiError, getApiErrorBody } from '../../../api/axios'
import { companiesApi } from '../../../api/companies'
import { getBillingState } from '../../../api/billing'
import type { Company } from '../../../store/authStore'
import { useAuthStore } from '../../../store/authStore'
import SoporteGllCard from './SoporteGllCard'
import { colors } from '../../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../../components/ui'

const ROLE_ORDER = ['superadmin', 'admin', 'contador', 'ventas', 'compras', 'planillas', 'tesoreria', 'cajero', 'lector', 'inventario']
const sortRoles = (list: RoleSummary[]) =>
  [...list].sort((a, b) => {
    const ai = ROLE_ORDER.indexOf(a.name.toLowerCase())
    const bi = ROLE_ORDER.indexOf(b.name.toLowerCase())
    if (ai === -1 && bi === -1) return a.name.localeCompare(b.name)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })

const { Title, Text } = Typography

// ── Labels de acciones ──────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  read:    'Ver',
  create:  'Crear',
  update:  'Editar',
  delete:  'Eliminar',
  export:  'Exportar',
  approve: 'Aprobar',
  send:    'Enviar',
  import:  'Importar',
}

const MODULE_LABELS: Record<string, string> = {
  ventas:        'Ventas',
  compras:       'Compras',
  bancos:        'Bancos y Tesorería',
  contabilidad:  'Contabilidad',
  inventario:    'Inventario',
  planillas:     'Planillas',
  proyectos:     'Proyectos',
  reportes:      'Reportes',
  configuracion: 'Configuración',
  automatizacion:'Automatización',
  fel:           'FEL',
  platform:      'Plataforma',
}

// Etiquetas genéricas por submodulo (aplica en todos los módulos)
const SUBMODULE_LABELS: Record<string, string> = {
  '_': 'General',
  // ventas
  clientes:              'Clientes',
  estimaciones:          'Cotizaciones',
  facturas:              'Facturas',
  'facturas-recurrentes': 'Facturas recurrentes',
  'notas-credito':       'Notas de crédito',
  pagos:                 'Pagos',
  'dte-sat':             'DTE SAT',
  // compras
  proveedores:           'Proveedores',
  oc:                    'Órdenes de compra',
  anticipos:             'Anticipos a proveedores',
  gastos:                'Gastos',
  // bancos
  cuentas:               'Cuentas bancarias',
  'pagos-realizados':    'Pagos a proveedores',
  'lote-cheques':        'Lote de cheques',
  config:                'Config. cheques y ACH',
  conciliacion:          'Conciliación',
  transferencias:        'Transferencias',
  // contabilidad
  catalogo:              'Catálogo de cuentas',
  asientos:              'Diarios manuales',
  'diarios-recurrentes': 'Diarios recurrentes',
  'activos-fijos':       'Activos fijos',
  'clases-activo-fijo':  'Clases de activo fijo',
  presupuesto:           'Presupuestos',
  'ajuste-moneda':       'Ajustes de moneda',
  'bloqueo-transacciones': 'Bloqueo de transacciones',
  'centros-costo':       'Centros de costo',
  'centros-beneficio':   'Centros de beneficio',
  // inventario
  articulos:             'Artículos',
  grupos:                'Grupos de artículos',
  almacenes:             'Almacenes',
  entregas:              'Entregas',
  expedientes:           'Expediente de importación',
  produccion:            'Producción',
  ubicaciones:           'Ubicación / POS',
  movimientos:           'Movimientos MIGO',
  // planillas
  corridas:              'Corridas de planilla',
  empleados:             'Empleados',
  finiquitos:            'Finiquitos',
  'parametros-fiscales': 'Parámetros fiscales',
  'datos-patrono':       'Datos del patrono',
  'cuentas-contables':   'Cuentas contables',
  'centros-trabajo':     'Centros de trabajo',
  // proyectos
  tareas:                'Tareas',
  // reportes
  'balance-general':     'Balance General',
  'estado-resultados':   'Estado de Resultados',
  'flujo-efectivo':      'Flujo de Caja',
  'tasas-rendimiento':   'Tasas de Rendimiento',
  'movimiento-capital':  'Movimiento de Capital',
  balanza:               'Balanza de Comprobación',
  'libro-diario':        'Libro Diario',
  'libro-compras':       'Libro de Compras',
  'libro-ventas':        'Libro de Ventas',
  'ap-aging':            'AP Aging (CxP)',
  'ar-aging':            'AR Aging (CxC)',
  'proyectado-pagos':    'Proyectado de Pagos',
  // configuracion
  general:               'General',
  empresas:              'Empresas',
  sucursales:            'Sucursales',
  series:                'Series de documentos',
  'facturacion-electronica': 'Facturación Electrónica',
  'bancos-perfiles':     'Perfiles bancarios',
  'unidades-medida':     'Unidades de medida',
  monedas:               'Monedas',
  integraciones:         'Integraciones',
  apikeys:               'API Keys',
  impuestos:             'Impuestos',
  // reportes nuevos (sep-2026)
  dashboard:             'Dashboard ejecutivo',
  'tipos-cambio':        'Tipos de cambio',
  'libro-mayor':         'Libro Mayor',
  'declaracion-iva':     'Declaración IVA',
  'declaracion-isr':     'ISR Opcional Mensual (1311)',
  'declaracion-iso':     'ISO Trimestral (1608)',
  'estados-financieros': 'Estados Financieros',
  'integraciones-contables': 'Integraciones contables',
  consolidacion:         'Consolidación',
  // inventario nuevos
  ajustes:               'Ajustes de inventario',
  importaciones:         'Importaciones',
  recepciones:           'Recepciones de compra',
  // bancos
  reglas:                'Reglas bancarias',
  // automatizacion
  blueprints:            'Blueprints',
  webhooks:              'Webhooks',
  workflows:             'Workflows',
  // platform
  tenants:               'Tenants',
  planes:                'Planes',
  suscripciones:         'Suscripciones',
}

// Etiquetas módulo:submodulo para resolver ambigüedades (mismo submodulo en varios módulos)
const MODULE_SUBMODULE_LABELS: Record<string, string> = {
  'ventas:pagos':          'Pagos recibidos',
  'ventas:dte-sat':        'DTE SAT Emitidos',
  'ventas:notas-credito':  'Notas de crédito cliente',
  'compras:pagos':         'Pagos a proveedores',
  'compras:dte-sat':       'DTE SAT Recibidos',
  'compras:notas-credito': 'Notas de crédito proveedor',
  'reportes:activos-fijos':     'Reporte Activos fijos',
  'reportes:centros-beneficio': 'Rentabilidad C. Beneficio',
  'reportes:centros-costo':     'Ejecución C. Costo',
  'reportes:inventario':        'Reporte de Inventario',
  'inventario:centros':         'Centros de inventario',
  'inventario:transferencias':  'Transferencias entre almacenes',
  'bancos:transferencias':      'Transferencias bancarias',
}

// Orden de acciones en columnas (las primeras 5 son fijas; el resto son "otros")
const MAIN_ACTIONS  = ['read', 'create', 'update', 'delete', 'export']
const EXTRA_ACTIONS = ['approve', 'send', 'import', 'manage', 'certify', 'cancel', 'write', 'admin']

// Orden de módulos y submodulos — coincide con el sidebar
const MODULE_ORDER: Record<string, string[]> = {
  ventas:        ['clientes', 'estimaciones', 'facturas', 'facturas-recurrentes', 'notas-credito', 'pagos', 'dte-sat'],
  compras:       ['proveedores', 'oc', 'facturas', 'notas-credito', 'dte-sat', 'anticipos', 'pagos', 'gastos'],
  bancos:        ['cuentas', 'pagos-realizados', 'lote-cheques', 'config', 'conciliacion', 'transferencias', 'reglas'],
  contabilidad:  ['catalogo', 'asientos', 'diarios-recurrentes', 'activos-fijos', 'clases-activo-fijo', 'presupuesto', 'ajuste-moneda', 'bloqueo-transacciones', 'centros-costo', 'centros-beneficio', '_'],
  inventario:    ['articulos', 'grupos', 'almacenes', 'entregas', 'expedientes', 'importaciones', 'produccion', 'ubicaciones', 'movimientos', 'recepciones', 'transferencias', 'ajustes', 'centros'],
  planillas:     ['corridas', 'empleados', 'finiquitos', 'parametros-fiscales', 'datos-patrono', 'cuentas-contables', 'centros-trabajo'],
  proyectos:     ['_', 'tareas'],
  // Mismo orden que el hub de Reportes: financieros · libros SAT · cartera · analíticos · impuestos · inventario · cierre
  reportes:      ['dashboard', 'balance-general', 'estado-resultados', 'flujo-efectivo', 'tipos-cambio', 'tasas-rendimiento', 'movimiento-capital',
                  'balanza', 'libro-diario', 'libro-mayor', 'libro-compras', 'libro-ventas',
                  'ap-aging', 'ar-aging', 'proyectado-pagos', 'activos-fijos', 'centros-beneficio', 'centros-costo',
                  'declaracion-iva', 'declaracion-isr', 'declaracion-iso', 'inventario', 'estados-financieros', 'integraciones-contables', 'consolidacion', '_'],
  configuracion: ['general', 'empresas', 'sucursales', 'series', 'facturacion-electronica', 'bancos-perfiles', 'unidades-medida', 'impuestos', 'monedas', 'integraciones', 'apikeys'],
  automatizacion:['blueprints', 'webhooks', 'workflows'],
  fel:           ['_'],
}

// ── Tipos internos ──────────────────────────────────────────────────────────

interface ModuleGroup {
  module:      string
  submodules:  SubmoduleRow[]
}

interface SubmoduleRow {
  submodule: string
  // action -> slug
  perms: Record<string, string>
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function buildMatrix(allPermissions: PermissionSummary[]): ModuleGroup[] {
  const map: Record<string, Record<string, Record<string, string>>> = {}
  for (const p of allPermissions) {
    if (!map[p.module]) map[p.module] = {}
    if (!map[p.module][p.submodule]) map[p.module][p.submodule] = {}
    map[p.module][p.submodule][p.action] = p.slug
  }
  const moduleOrder = Object.keys(MODULE_ORDER)
  return Object.entries(map)
    .sort(([a], [b]) => {
      const ia = moduleOrder.indexOf(a), ib = moduleOrder.indexOf(b)
      if (ia === -1 && ib === -1) return a.localeCompare(b)
      if (ia === -1) return 1
      if (ib === -1) return -1
      return ia - ib
    })
    .map(([module, subs]) => {
      const subOrder = MODULE_ORDER[module] ?? []
      const sorted = Object.entries(subs).sort(([a], [b]) => {
        const ia = subOrder.indexOf(a), ib = subOrder.indexOf(b)
        if (ia === -1 && ib === -1) return a.localeCompare(b)
        if (ia === -1) return 1
        if (ib === -1) return -1
        return ia - ib
      })
      return { module, submodules: sorted.map(([submodule, perms]) => ({ submodule, perms })) }
    })
}

// ── Componente principal ────────────────────────────────────────────────────

const bloqueoTemporal = (r: TenantUser) => !!r.lockedUntil && new Date(r.lockedUntil).getTime() > Date.now()
const minutosBloqueo   = (r: TenantUser) => Math.max(1, Math.ceil((new Date(r.lockedUntil as string).getTime() - Date.now()) / 60000))

export default function UsuariosPage() {
  const soySuperAdmin = !!useAuthStore(s => s.user?.isSuperAdmin)
  const me = useAuthStore(s => s.user)
  // Administran usuarios el Super Admin de plataforma y los roles admin/superadmin del
  // tenant (el backend exige lo mismo). Los roles llegan como string[] tras el login y
  // como objetos {id, name} tras /auth/me (recarga): normalizar como MainLayout, si no el
  // Admin del tenant quedaba bloqueado en cuanto recargaba la página.
  const getRoleName = (r: any): string => (typeof r === 'string' ? r : (r?.name ?? '')).toLowerCase()
  const esAdmin = soySuperAdmin || (me?.roles ?? []).map(getRoleName).some(n => ['superadmin', 'admin'].includes(n))
  const [users, setUsers]         = useState<TenantUser[]>([])
  const [roles, setRoles]         = useState<RoleSummary[]>([])
  const [allPerms, setAllPerms]   = useState<PermissionSummary[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [maxUsers, setMaxUsers]   = useState<number>(Infinity)
  const [loading, setLoading]     = useState(false)
  const [saving, setSaving]       = useState(false)
  const [modal, setModal]         = useState<'create' | 'edit' | 'companies' | 'newRole' | 'password' | null>(null)
  const [selected, setSelected]   = useState<TenantUser | null>(null)
  const [form] = Form.useForm()
  const [pwForm] = Form.useForm()
  const [roleForm] = Form.useForm()

  // Asignación de empresas
  const [assignedCompanyIds, setAssignedCompanyIds] = useState<string[]>([])
  const [loadingAssigned, setLoadingAssigned]       = useState(false)
  // moduleOverrides por empresa: companyId → { module: 'full'|'read'|'none' }
  const [companyOverrides, setCompanyOverrides] = useState<Record<string, Record<string, 'full' | 'read' | 'none'>>>({})
  /** Asignaciones por empresa de TODOS los usuarios (company_users): userId → [{ empresa, rol por empresa }].
   *  Con ellas la lista y el editor muestran el rol general y el rol por empresa juntos, sin contradecirse. */
  type AsignacionEmpresa = { companyId: string; legalName: string; roleId?: string }
  const [asignaciones, setAsignaciones] = useState<Record<string, AsignacionEmpresa[]>>({})
  const loadAsignaciones = useCallback(async (cs: Company[]) => {
    const porUsuario: Record<string, AsignacionEmpresa[]> = {}
    await Promise.all(cs.map(async c => {
      const cu: any[] = await companiesApi.getCompanyUsers(c.id).catch(() => [])
      for (const a of cu) {
        if (a?.isActive === false) continue
        ;(porUsuario[a.userId] ??= []).push({ companyId: c.id, legalName: c.legalName, roleId: (a.roleIds ?? [])[0] })
      }
    }))
    setAsignaciones(porUsuario)
  }, [])
  const [savingOverride, setSavingOverride]     = useState<string | null>(null) // companyId saving
  // Rol por empresa (company_users.roleIds): companyId → roleId. Dentro de esa empresa el
  // usuario actúa con ese rol; sin rol por empresa rige su rol general.
  const [companyRoleIds, setCompanyRoleIds] = useState<Record<string, string | undefined>>({})

  // Dropdown de roles (se cierra tras cada selección)
  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false)

  // Editor de permisos de rol
  const [editingRole, setEditingRole]     = useState<RoleSummary | null>(null)
  const [checkedSlugs, setCheckedSlugs]   = useState<Set<string>>(new Set())
  const [savingPerms, setSavingPerms]     = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [u, c, r, p] = await Promise.all([
        getUsers(),
        companiesApi.getAll(),
        getRoles().catch(() => []),
        getPermissions().catch(() => []),
      ])
      setUsers(Array.isArray(u) ? u : [])
      setCompanies(Array.isArray(c) ? c : [])
      setRoles(Array.isArray(r) ? r : [])
      setAllPerms(Array.isArray(p) ? p : [])
      loadAsignaciones(Array.isArray(c) ? c : []).catch(() => {})
    } catch (e) { message.error(mensajeDeError(e, 'No se pudieron cargar los datos')) }
    finally { setLoading(false) }
    getBillingState()
      .then(b => {
        const pc = b.plans.find(pl => pl.plan === b.tenant.plan)
        if (pc?.maxUsers) setMaxUsers(Number(pc.maxUsers))
      })
      .catch(() => {})
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (roles.length > 0 && !editingRole) {
      const first = roles[0]
      setEditingRole(first)
      setCheckedSlugs(new Set(first.permissions.map(p => p.slug)))
    }
  }, [roles, editingRole])

  const matrix = useMemo(() => buildMatrix(allPerms), [allPerms])

  // ── Handlers de usuarios ──────────────────────────────────────────────────

  const openCreate = () => {
    setSelected(null)
    form.resetFields()
    setModal('create')
  }

  const openEdit = (u: TenantUser) => {
    setSelected(u)
    form.setFieldsValue({
      firstName: u.firstName,
      lastName:  u.lastName,
      status:    u.status,
      roleIds:   u.roles?.map(r => r.id) ?? [],
      isSuperAdmin: u.isSuperAdmin,
    })
    setModal('edit')
  }

  const openCompanies = async (u: TenantUser) => {
    setSelected(u)
    setModal('companies')
    setLoadingAssigned(true)
    setCompanyOverrides({})
    setCompanyRoleIds({})
    try {
      const results = await Promise.all(
        companies.map(async c => {
          const cu: any[] = await companiesApi.getCompanyUsers(c.id).catch(() => [])
          const entry = cu.find((a: any) => a.userId === u.id)
          if (entry) {
            setCompanyOverrides(prev => ({ ...prev, [c.id]: entry.moduleOverrides ?? {} }))
            setCompanyRoleIds(prev => ({ ...prev, [c.id]: (entry.roleIds ?? [])[0] }))
            return c.id
          }
          return null
        }),
      )
      setAssignedCompanyIds(results.filter(Boolean) as string[])
    } catch { setAssignedCompanyIds([]) }
    finally { setLoadingAssigned(false) }
  }

  /**
   * Empresas a las que accede (y rol dentro de cada una) en el mismo alta:
   * un usuario no administrador solo ve/opera las empresas asignadas.
   */
  const asignarEmpresas = async (userId: string, accesos: Record<string, { on?: boolean; roleId?: string }>) => {
    const fallidas: string[] = []
    for (const [companyId, a] of Object.entries(accesos ?? {})) {
      if (!a?.on) continue
      await companiesApi.assignUser(companyId, { userId, roleIds: a.roleId ? [a.roleId] : [] })
        .catch(() => fallidas.push(companies.find(c => c.id === companyId)?.legalName ?? companyId))
    }
    if (fallidas.length) message.warning(`Usuario guardado, pero no se pudo asignar: ${fallidas.join(', ')}`)
  }

  const cerrarAlta = () => { setModal(null); form.resetFields(); load() }

  const handleCreate = async () => {
    const vals = await form.validateFields()
    setSaving(true)
    const invitar = vals.invitar !== false
    const datos = {
      firstName: vals.firstName,
      lastName:  vals.lastName,
      email:     vals.email,
      ...(invitar ? { sendInvitation: true } : { password: vals.password }),
      roleIds:   vals.roleIds ?? [],
      ...(soySuperAdmin ? { isSuperAdmin: vals.isSuperAdmin ?? false } : {}),
    }
    try {
      const creado = await createUser(datos)
      await asignarEmpresas(creado.id, vals.accesos)
      message.success(invitar ? 'Invitación enviada por correo' : 'Usuario creado')
      cerrarAlta()
    } catch (e: any) {
      const data = getApiErrorBody(e)
      // El correo ya tiene cuenta en Lucía, pero en otra empresa cliente: en vez de
      // dejar el alta trabada, se ofrece darle acceso a esta sin crear otro usuario.
      if (data?.code === 'usuario_existe_en_otra_cuenta') {
        setSaving(false)
        // Se nombran las empresas marcadas: es lo único que realmente cambia para
        // ese usuario, porque su cuenta ya existe y no se le toca nada más.
        const marcadas = Object.entries((vals.accesos ?? {}) as Record<string, { on?: boolean }>)
          .filter(([, a]) => a?.on)
          .map(([id]) => companies.find(c => c.id === id)?.legalName ?? id)
        Modal.confirm({
          title: 'Ese correo ya tiene una cuenta en Lucía',
          content: marcadas.length
            ? `${data.message} Se le asignarán las empresas que marcaste: ${marcadas.join(', ')}.`
            : `${data.message} ¿Le damos acceso a esta cuenta?`,
          okText: 'Sí, darle acceso',
          cancelText: 'Cancelar',
          onOk: async () => {
            const usuario = await createUser({ ...datos, vincularExistente: true })
            await asignarEmpresas(usuario.id, vals.accesos)
            message.success('Listo: ese usuario ya tiene acceso a esta cuenta')
            cerrarAlta()
          },
        })
        return
      }
      message.error(getApiError(e, 'Error al crear usuario'))
    } finally { setSaving(false) }
  }

  const handleEdit = async () => {
    const vals = await form.validateFields()
    if (!selected) return
    setSaving(true)
    try {
      await updateUser(selected.id, {
        firstName: vals.firstName,
        lastName:  vals.lastName,
        status:    vals.status,
        roleIds:   vals.roleIds ?? [],
        ...(soySuperAdmin ? { isSuperAdmin: vals.isSuperAdmin ?? false } : {}),
      })
      message.success('Usuario actualizado')
      setModal(null)
      load()
    } catch (e: any) {
      message.error(getApiError(e, 'Error al actualizar'))
    } finally { setSaving(false) }
  }

  const handleBloquear = async (id: string) => {
    try { await bloquearUser(id); message.success('Usuario bloqueado — sus sesiones fueron cerradas'); load() }
    catch (e: any) { message.error(getApiError(e, 'No se pudo bloquear'), 6) }
  }

  const handleDesbloquear = async (id: string) => {
    try { await desbloquearUser(id); message.success('Usuario desbloqueado'); load() }
    catch (e: any) { message.error(getApiError(e, 'No se pudo desbloquear'), 6) }
  }

  const openResetPassword = (u: TenantUser) => { setSelected(u); pwForm.resetFields(); setModal('password') }

  const handleResetPassword = async () => {
    try {
      const vals = await pwForm.validateFields()
      setSaving(true)
      await resetUserPassword(selected!.id, vals.newPassword)
      message.success('Contraseña temporal asignada — el usuario deberá cambiarla al entrar y sus sesiones fueron cerradas', 6)
      setModal(null); load()
    } catch (e: any) {
      const raw = getApiErrorBody(e)?.message
      message.error(Array.isArray(raw) ? raw.join(' · ') : String(raw ?? 'No se pudo asignar la contraseña'), 6)
    } finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    try {
      await deleteUser(id)
      message.success('Usuario eliminado')
      load()
    } catch (e) { message.error(mensajeDeError(e, 'No se pudo eliminar usuario')) }
  }

  const handleToggleCompany = async (companyId: string, assign: boolean) => {
    if (!selected) return
    try {
      if (assign) {
        const roleId = companyRoleIds[companyId]
        await companiesApi.assignUser(companyId, { userId: selected.id, roleIds: roleId ? [roleId] : [] })
        setAssignedCompanyIds(prev => [...prev, companyId])
        setCompanyOverrides(prev => ({ ...prev, [companyId]: {} }))
        message.success('Empresa asignada')
        loadAsignaciones(companies).catch(() => {})
      } else {
        await companiesApi.removeCompanyUser(companyId, selected.id)
        setAssignedCompanyIds(prev => prev.filter(id => id !== companyId))
        setCompanyOverrides(prev => { const n = { ...prev }; delete n[companyId]; return n })
        setCompanyRoleIds(prev => { const n = { ...prev }; delete n[companyId]; return n })
        message.success('Empresa removida')
        loadAsignaciones(companies).catch(() => {})
      }
    } catch (e: any) {
      message.error(getApiError(e, 'Error al actualizar empresas'))
    }
  }

  // Rol del usuario DENTRO de una empresa (company_users.roleIds). Vacío = rige su rol general.
  const handleSaveCompanyRole = async (companyId: string, roleId?: string) => {
    if (!selected) return
    setCompanyRoleIds(prev => ({ ...prev, [companyId]: roleId }))
    setSavingOverride(companyId)
    try {
      await companiesApi.updateCompanyUser(companyId, selected.id, { roleIds: roleId ? [roleId] : [] })
      message.success(roleId ? 'Rol por empresa guardado' : 'Rol por empresa quitado (rige el rol general)')
      loadAsignaciones(companies).catch(() => {})
    } catch (e: any) {
      message.error(getApiError(e, 'Error al guardar el rol por empresa'))
    } finally { setSavingOverride(null) }
  }

  const handleSaveModuleOverride = async (companyId: string, mod: string, val: 'full' | 'read' | 'none') => {
    if (!selected) return
    const updated = { ...(companyOverrides[companyId] ?? {}), [mod]: val }
    setCompanyOverrides(prev => ({ ...prev, [companyId]: updated }))
    setSavingOverride(companyId)
    try {
      await companiesApi.updateCompanyUser(companyId, selected.id, { moduleOverrides: updated })
    } catch (e: any) {
      message.error(getApiError(e, 'Error al guardar permiso'))
    } finally { setSavingOverride(null) }
  }

  // ── Handlers de roles ─────────────────────────────────────────────────────

  const selectRole = (role: RoleSummary) => {
    setEditingRole(role)
    setCheckedSlugs(new Set(role.permissions.map(p => p.slug)))
  }

  const handleSavePerms = async () => {
    if (!editingRole) return
    setSavingPerms(true)
    try {
      const updated = await updateRolePermissions(editingRole.id, Array.from(checkedSlugs))
      message.success('Permisos guardados')
      setRoles(prev => prev.map(r => r.id === updated.id ? updated : r))
      setEditingRole(updated)
    } catch (e: any) {
      message.error(getApiError(e, 'Error al guardar permisos'))
    } finally { setSavingPerms(false) }
  }

  const handleCreateRole = async () => {
    const vals = await roleForm.validateFields()
    setSaving(true)
    try {
      // Clonar de un rol existente (del sistema o propio) evita marcar los
      // ~379 permisos a mano cuando lo que se quiere es "como Contador, pero
      // con dos ajustes" — los roles del sistema no se pueden editar
      // directo (son compartidos por toda la plataforma), así que esta es
      // la forma de partir de ellos sin empezar de cero.
      const origen = roles.find(r => r.id === vals.clonarDeId)
      await createRole({
        name: vals.name,
        description: vals.description,
        permissionSlugs: origen?.permissions.map(p => p.slug),
      })
      message.success('Rol creado')
      setModal(null)
      roleForm.resetFields()
      load()
    } catch (e: any) {
      message.error(getApiError(e, 'Error al crear rol'))
    } finally { setSaving(false) }
  }

  const handleDeleteRole = async (id: string) => {
    try {
      await deleteRole(id)
      message.success('Rol eliminado')
      load()
    } catch (e: any) {
      message.error(getApiError(e, 'No se puede eliminar este rol'))
    }
  }

  // ── Checkbox helpers ──────────────────────────────────────────────────────

  const toggleSlug = (slug: string, checked: boolean) => {
    setCheckedSlugs(prev => {
      const next = new Set(prev)
      if (checked) next.add(slug); else next.delete(slug)
      return next
    })
  }

  const toggleSubmodule = (row: SubmoduleRow, checked: boolean) => {
    setCheckedSlugs(prev => {
      const next = new Set(prev)
      Object.values(row.perms).forEach(slug => checked ? next.add(slug) : next.delete(slug))
      return next
    })
  }

  const toggleModule = (group: ModuleGroup, checked: boolean) => {
    setCheckedSlugs(prev => {
      const next = new Set(prev)
      group.submodules.forEach(row =>
        Object.values(row.perms).forEach(slug => checked ? next.add(slug) : next.delete(slug)),
      )
      return next
    })
  }

  const isSubmoduleComplete = (row: SubmoduleRow) =>
    Object.values(row.perms).every(slug => checkedSlugs.has(slug))

  const isSubmodulePartial = (row: SubmoduleRow) => {
    const vals = Object.values(row.perms)
    const checked = vals.filter(slug => checkedSlugs.has(slug)).length
    return checked > 0 && checked < vals.length
  }

  const isModuleComplete = (group: ModuleGroup) =>
    group.submodules.every(row => isSubmoduleComplete(row))

  const isModulePartial = (group: ModuleGroup) => {
    const complete = group.submodules.filter(r => isSubmoduleComplete(r)).length
    const partial  = group.submodules.some(r => isSubmodulePartial(r))
    return (complete > 0 && complete < group.submodules.length) || partial
  }

  // ── Columns ───────────────────────────────────────────────────────────────

  const userColumns: ColumnsType<TenantUser> = [
    {
      title: 'Usuario',
      render: (_, r) => (
        <Space>
          <Avatar style={{ background: colors.action, fontSize: 12 }} size={34}>
            {r.firstName?.[0]}{r.lastName?.[0]}
          </Avatar>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{r.firstName} {r.lastName}</div>
            <Text type="secondary" style={{ fontSize: 12 }}>{r.email}</Text>
          </div>
        </Space>
      ),
    },
    {
      title: 'Rol',
      width: 300,
      // Rol general (lápiz) + rol por empresa (icono de empresa): dentro de una empresa asignada
      // manda el rol por empresa; el general rige solo donde no hay asignación.
      render: (_, r) => {
        const porEmpresa = asignaciones[r.id] ?? []
        const general = r.roles?.length
          ? r.roles.map(role => <Etiqueta key={role.id} color={colors.action} icon={<TeamOutlined />}>{role.name}</Etiqueta>)
          : r.isSuperAdmin
            ? <Etiqueta color={colors.danger} icon={<CrownOutlined />}>Super Admin</Etiqueta>
            : <Etiqueta color="default">Sin rol</Etiqueta>
        if (porEmpresa.length === 0) return general
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Tooltip title="Rol general: rige en las empresas sin asignación propia">
              <span>{general}</span>
            </Tooltip>
            {porEmpresa.map(a => {
              const rol = a.roleId ? roles.find(x => x.id === a.roleId)?.name : undefined
              return (
                <Text key={a.companyId} type="secondary" style={{ fontSize: 11 }}>
                  <BankOutlined style={{ marginRight: 4 }} />{a.legalName}: <b>{rol ?? 'rol general'}</b>
                </Text>
              )
            })}
          </div>
        )
      },
    },
    {
      title: 'Estado',
      dataIndex: 'status',
      width: 190,
      render: (v: string, r) => {
        if (v === 'suspended') return <Etiqueta color="error" style={{ fontSize: 11 }}>🚫 Bloqueado por admin</Etiqueta>
        if (bloqueoTemporal(r)) return (
          <Tooltip title={`${r.failedLoginAttempts ?? 0} intento(s) fallido(s) — se desbloquea solo o con el botón`}>
            <Etiqueta color="warning" style={{ fontSize: 11 }}>🔒 Bloqueado · {minutosBloqueo(r)} min</Etiqueta>
          </Tooltip>
        )
        return (
          <Space size={4}>
            <Badge
              status={v === 'active' ? 'success' : v === 'pending_verification' ? 'warning' : 'default'}
              text={v === 'active' ? 'Activo' : v === 'pending_verification' ? 'Pendiente' : 'Inactivo'}
            />
            {r.mustChangePassword && (
              <Tooltip title="Tiene una clave temporal asignada por el admin; deberá cambiarla al entrar">
                <Etiqueta color="processing" style={{ fontSize: 10 }}>Clave temporal</Etiqueta>
              </Tooltip>
            )}
          </Space>
        )
      },
    },
    {
      title: 'Último acceso',
      dataIndex: 'lastLoginAt',
      width: 140,
      render: (v?: string) => v
        ? <Text type="secondary" style={{ fontSize: 12 }}>{new Date(v).toLocaleDateString('es-GT')}</Text>
        : <Text type="secondary" style={{ fontSize: 12 }}>—</Text>,
    },
    {
      title: 'Acciones',
      width: 120,
      render: (_, r) => (
        <Space>
          <Tooltip title="Editar usuario">
            <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
          </Tooltip>
          <Tooltip title="Empresas asignadas">
            <Button size="small" icon={<BankOutlined />} onClick={() => openCompanies(r)} />
          </Tooltip>
          <Tooltip title="Cambiar contraseña (queda como temporal)">
            <Button size="small" icon={<KeyOutlined />} onClick={() => openResetPassword(r)} />
          </Tooltip>
          {r.id !== me?.id && r.status !== 'suspended' && !bloqueoTemporal(r) && (
            <Popconfirm
              title="¿Bloquear este usuario?"
              description="No podrá ingresar hasta que lo desbloquees; sus sesiones se cierran de inmediato."
              okText="Bloquear" cancelText="Cancelar" okButtonProps={{ danger: true }}
              onConfirm={() => handleBloquear(r.id)}
            >
              <Tooltip title="Bloquear">
                <Button size="small" icon={<LockOutlined />} />
              </Tooltip>
            </Popconfirm>
          )}
          {(r.status === 'suspended' || bloqueoTemporal(r)) && (
            <Tooltip title="Desbloquear (no cambia la contraseña)">
              <Button size="small" style={{ color: colors.success, borderColor: colors.success }} icon={<UnlockOutlined />} onClick={() => handleDesbloquear(r.id)} />
            </Tooltip>
          )}
          <Tooltip title="Eliminar">
            <Popconfirm title="¿Eliminar este usuario?" onConfirm={() => handleDelete(r.id)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          </Tooltip>
        </Space>
      ),
    },
  ]

  // ── Render ────────────────────────────────────────────────────────────────


  if (!esAdmin) {
    return (
      <div style={{ textAlign: 'center', padding: '48px 16px' }}>
        <LockOutlined style={{ fontSize: 28, color: colors.muted2 }} />
        <Title level={5} style={{ marginTop: 12 }}>Solo un Super Admin puede administrar usuarios</Title>
        <Text type="secondary">Pide a tu administrador que gestione altas, bloqueos y contraseñas.</Text>
      </div>
    )
  }

  return (
    <div>
      <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
        <TeamOutlined style={{ fontSize: 22, color: colors.action }} />
        <div>
          <Title level={4} style={{ margin: 0, color: colors.ink }}>Usuarios y Roles</Title>
          <Text type="secondary">Gestiona quién tiene acceso al tenant y qué puede hacer</Text>
        </div>
      </div>

      <SoporteGllCard />

      <Tabs
        defaultActiveKey="users"
        items={[
          {
            key:   'users',
            label: <Space><UserOutlined />Usuarios</Space>,
            children: (
              <>
                {users.length >= maxUsers && (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 12 }}
                    message={`Límite de usuarios alcanzado (${users.length}/${maxUsers})`}
                    description={
                      <span>
                        Tu plan actual no permite agregar más usuarios.{' '}
                        <a href="/billing/subscription">Actualiza tu suscripción</a> para desbloquear más.
                      </span>
                    }
                  />
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                  <Tooltip title={users.length >= maxUsers ? `Límite de ${maxUsers} usuario${maxUsers !== 1 ? 's' : ''} alcanzado` : undefined}>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}
                      disabled={users.length >= maxUsers}
                      style={{ background: users.length >= maxUsers ? undefined : colors.action }}>
                      Nuevo usuario
                    </Button>
                  </Tooltip>
                </div>
                <ResponsiveTable
                  columns={userColumns}
                  dataSource={users}
                  rowKey="id"
                  loading={loading}
                  pagination={false}
                  size="small"
                  locale={{ emptyText: 'Sin usuarios' }}
                  mobileEmptyText="Sin usuarios"
                  renderMobileCard={(r: TenantUser) => {
                    const porEmpresa = asignaciones[r.id] ?? []
                    return (
                      <MobileCard
                        chevron={false}
                        title={`${r.firstName ?? ''} ${r.lastName ?? ''}`.trim() || r.email}
                        subtitle={
                          <span>
                            {r.email}
                            <br />
                            {r.roles?.length
                              ? r.roles.map(role => role.name).join(', ')
                              : r.isSuperAdmin ? 'Super Admin' : 'Sin rol'}
                            {/* El rol por empresa manda donde hay asignación; el
                                general rige solo donde no la hay. Se ven los dos. */}
                            {porEmpresa.map(a => {
                              const rol = a.roleId ? roles.find(x => x.id === a.roleId)?.name : undefined
                              return (
                                <span key={a.companyId}>
                                  <br />
                                  {a.legalName}: <b>{rol ?? 'rol general'}</b>
                                </span>
                              )
                            })}
                            <br />
                            {r.lastLoginAt
                              ? `Último acceso ${new Date(r.lastLoginAt).toLocaleDateString('es-GT')}`
                              : 'sin accesos'}
                          </span>
                        }
                        status={
                          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                            {r.status === 'suspended'
                              ? <Etiqueta color="error" style={{ margin: 0 }}>Bloqueado por admin</Etiqueta>
                              : bloqueoTemporal(r)
                                ? <Etiqueta color="warning" style={{ margin: 0 }}>Bloqueado · {minutosBloqueo(r)} min</Etiqueta>
                                : <Badge
                                    status={r.status === 'active' ? 'success' : r.status === 'pending_verification' ? 'warning' : 'default'}
                                    text={r.status === 'active' ? 'Activo' : r.status === 'pending_verification' ? 'Pendiente' : 'Inactivo'}
                                  />}
                            {r.mustChangePassword && <Etiqueta color="processing" style={{ margin: 0, fontSize: 10 }}>Clave temporal</Etiqueta>}
                          </span>
                        }
                        extra={
                          <Space wrap size={4}>
                            <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>Editar</Button>
                            <Button size="small" icon={<BankOutlined />} onClick={() => openCompanies(r)}>Empresas</Button>
                            <Button size="small" icon={<KeyOutlined />} onClick={() => openResetPassword(r)}>Clave</Button>
                            {r.id !== me?.id && r.status !== 'suspended' && !bloqueoTemporal(r) && (
                              <Popconfirm
                                title="¿Bloquear este usuario?"
                                description="No podrá ingresar hasta que lo desbloquees; sus sesiones se cierran de inmediato."
                                okText="Bloquear" cancelText="Cancelar" okButtonProps={{ danger: true }}
                                onConfirm={() => handleBloquear(r.id)}
                              >
                                <Button size="small" icon={<LockOutlined />}>Bloquear</Button>
                              </Popconfirm>
                            )}
                            {(r.status === 'suspended' || bloqueoTemporal(r)) && (
                              <Button size="small" style={{ color: colors.success, borderColor: colors.success }}
                                icon={<UnlockOutlined />} onClick={() => handleDesbloquear(r.id)}>Desbloquear</Button>
                            )}
                            <Popconfirm title="¿Eliminar este usuario?" onConfirm={() => handleDelete(r.id)}>
                              <Button size="small" danger icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        }
                      />
                    )
                  }}
                />
              </>
            ),
          },
          {
            key:   'roles',
            label: <Space><LockOutlined />Roles</Space>,
            children: (
              <>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                  <Button type="primary" icon={<PlusOutlined />}
                    onClick={() => { roleForm.resetFields(); setModal('newRole') }}>
                    Nuevo rol
                  </Button>
                </div>
                <Tabs
                  type="card"
                  activeKey={editingRole?.id}
                  onChange={key => { const r = roles.find(x => x.id === key); if (r) selectRole(r) }}
                  items={sortRoles(roles).map(role => {
                    const userCount = users.filter(u => u.roles?.some(ur => ur.id === role.id)).length
                    const isActive  = editingRole?.id === role.id
                    return {
                      key:   role.id,
                      label: (
                        <Space size={4}>
                          <span style={{ textTransform: 'capitalize' }}>{role.name}</span>
                          {role.isSystem
                            ? <Etiqueta color={colors.action} style={{ margin: 0, fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>S</Etiqueta>
                            : <Etiqueta color={colors.success} style={{ margin: 0, fontSize: 10, padding: '0 4px', lineHeight: '16px' }}>C</Etiqueta>}
                        </Space>
                      ),
                      children: (
                        <div>
                          {/* Cabecera del rol */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
                            <div>
                              <Text strong style={{ fontSize: 15, textTransform: 'capitalize' }}>{role.name}</Text>
                              {role.description && (
                                <Text type="secondary" style={{ display: 'block', fontSize: 13, marginTop: 2 }}>{role.description}</Text>
                              )}
                              <Space style={{ marginTop: 6 }}>
                                <Etiqueta color={role.isSystem ? colors.action : colors.success}>{role.isSystem ? 'Sistema' : 'Personalizado'}</Etiqueta>
                                <Text type="secondary" style={{ fontSize: 12 }}>{role.permissions.length} permisos</Text>
                                <Text type="secondary" style={{ fontSize: 12 }}>{userCount} usuario{userCount !== 1 ? 's' : ''}</Text>
                              </Space>
                            </div>
                            <Space>
                              {!role.isSystem && (
                                <Popconfirm title="¿Eliminar este rol?" onConfirm={() => handleDeleteRole(role.id)}>
                                  <Button size="small" danger icon={<DeleteOutlined />}>Eliminar</Button>
                                </Popconfirm>
                              )}
                              {!role.isSystem && (
                                <Button type="primary" size="small" loading={savingPerms} onClick={handleSavePerms}
                                  icon={<SaveOutlined />}>
                                  Guardar permisos
                                </Button>
                              )}
                            </Space>
                          </div>

                          {/* Los roles de Lucía se vuelven a sembrar en cada actualización:
                              antes se podían editar y el cambio se perdía en el siguiente despliegue. */}
                          {role.isSystem && role.name !== 'superadmin' && (
                            <Alert
                              type="info" showIcon style={{ marginBottom: 16 }}
                              message="Rol de Lucía"
                              description="Se restablece en cada actualización del sistema, así que sus permisos no se pueden guardar. Para ajustar permisos, crea un rol propio de tu empresa."
                            />
                          )}

                          {/* Matriz de permisos */}
                          {role.name === 'superadmin' ? (
                            <Empty description="El rol superadmin tiene acceso total y no puede modificarse." />
                          ) : isActive ? (
                            matrix.length === 0 ? <Spin /> : (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 28px' }}>
                            {matrix.map(group => (
                              <div key={group.module} style={{ marginBottom: 20 }}>
                                <div style={{
                                  display: 'flex', alignItems: 'center', gap: 10,
                                  background: colors.neutralSoft, padding: '8px 12px', borderRadius: 6, marginBottom: 4,
                                }}>
                                  <Checkbox
                                    checked={isModuleComplete(group)}
                                    indeterminate={!isModuleComplete(group) && isModulePartial(group)}
                                    onChange={e => toggleModule(group, e.target.checked)}
                                  />
                                  <Text strong style={{ color: colors.action, fontSize: 13 }}>
                                    {MODULE_LABELS[group.module] ?? group.module}
                                  </Text>
                                </div>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                  <thead>
                                    <tr style={{ background: colors.neutralSoft }}>
                                      <th style={thStyle}>Módulo</th>
                                      <th style={{ ...thStyle, width: 56, textAlign: 'center' }}>Todo</th>
                                      {MAIN_ACTIONS.map(a => (
                                        <th key={a} style={{ ...thStyle, width: 72, textAlign: 'center' }}>
                                          {ACTION_LABELS[a]}
                                        </th>
                                      ))}
                                      <th style={{ ...thStyle, minWidth: 120 }}>Otros</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {group.submodules.map((row, idx) => {
                                      const extras = EXTRA_ACTIONS.filter(a => row.perms[a])
                                      return (
                                        <tr key={row.submodule} style={{ background: idx % 2 === 0 ? colors.surface : colors.neutralSoft }}>
                                          <td style={tdStyle}>{MODULE_SUBMODULE_LABELS[`${group.module}:${row.submodule}`] ?? SUBMODULE_LABELS[row.submodule] ?? row.submodule}</td>
                                          <td style={{ ...tdStyle, textAlign: 'center' }}>
                                            <Checkbox
                                              checked={isSubmoduleComplete(row)}
                                              indeterminate={isSubmodulePartial(row)}
                                              onChange={e => toggleSubmodule(row, e.target.checked)}
                                            />
                                          </td>
                                          {MAIN_ACTIONS.map(action => (
                                            <td key={action} style={{ ...tdStyle, textAlign: 'center' }}>
                                              {row.perms[action] ? (
                                                <Checkbox
                                                  checked={checkedSlugs.has(row.perms[action])}
                                                  onChange={e => toggleSlug(row.perms[action], e.target.checked)}
                                                />
                                              ) : <span style={{ color: colors.muted2 }}>—</span>}
                                            </td>
                                          ))}
                                          <td style={tdStyle}>
                                            {extras.length > 0
                                              ? <Space size={4} wrap>
                                                  {extras.map(a => (
                                                    <label key={a} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                                                      <Checkbox
                                                        checked={checkedSlugs.has(row.perms[a])}
                                                        onChange={e => toggleSlug(row.perms[a], e.target.checked)}
                                                      />
                                                      <span style={{ fontSize: 11 }}>{ACTION_LABELS[a]}</span>
                                                    </label>
                                                  ))}
                                                </Space>
                                              : <span style={{ color: colors.muted2, fontSize: 11 }}>—</span>}
                                          </td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                </table>
                                <Divider style={{ margin: '10px 0' }} />
                              </div>
                            ))}
                            </div>)
                          ) : null}
                        </div>
                      ),
                    }
                  })}
                />
              </>
            ),
          },
        ]}
      />

      {/* Modal crear usuario */}
      <Modal
        title={<Space><UserOutlined />Nuevo usuario</Space>}
        open={modal === 'create'}
        onCancel={() => { setModal(null); form.resetFields() }}
        onOk={handleCreate}
        confirmLoading={saving}
        okText="Crear"
        
        width={480}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
            <Form.Item name="firstName" label="Nombre" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="lastName" label="Apellido" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </div>
          <Form.Item name="email" label="Correo electrónico" rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="invitar" valuePropName="checked" initialValue={true} style={{ marginBottom: 8 }}>
            <Checkbox>Enviar invitación por correo — el usuario define su propia contraseña</Checkbox>
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.invitar !== cur.invitar}>
            {({ getFieldValue }) => getFieldValue('invitar') === false ? (
              <Form.Item name="password" label="Contraseña" rules={[{ required: true, min: 8, message: 'Mínimo 8 caracteres' }]}>
                <Input.Password />
              </Form.Item>
            ) : null}
          </Form.Item>
          <Form.Item name="roleIds" label="Rol general"
            tooltip="Rige en las empresas donde el usuario no tenga un rol propio (abajo puedes elegir uno por empresa).">
            <Select mode="multiple" placeholder="Selecciona rol(es)"
              open={roleDropdownOpen}
              onOpenChange={setRoleDropdownOpen}
              onSelect={() => setRoleDropdownOpen(false)}
              options={roles.filter(r => r.name !== 'superadmin').map(r => ({
                value: r.id, label: r.name,
              }))} />
          </Form.Item>
          {/* Acceso por empresa en el mismo alta: el usuario solo ve y opera las empresas
              marcadas; el rol por empresa (opcional) sustituye a su rol general dentro de esa
              empresa. Un administrador SIN empresas marcadas accede a todas; con alguna marcada
              queda limitado a esas (la asignación manda, también para admin). */}
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.roleIds !== cur.roleIds}>
            {({ getFieldValue }) => {
              const esAdminGlobal = (getFieldValue('roleIds') ?? []).some((id: string) => roles.find(r => r.id === id)?.name === 'admin')
              return (
                <>
                  <Divider titlePlacement="left" style={{ fontSize: 12, color: colors.muted, margin: '4px 0 8px' }}>
                    Empresas a las que tendrá acceso
                  </Divider>
                  {esAdminGlobal && (
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                      Sin marcar ninguna, un administrador accede a todas las empresas del plan. Si marcas alguna, solo entrará a esas y dentro de cada una regirá el rol que elijas.
                    </Text>
                  )}
                  {companies.length === 0
                      ? <Text type="secondary" style={{ fontSize: 12 }}>Aún no hay empresas creadas.</Text>
                      : companies.map(c => (
                          <div key={c.id} style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                            <Form.Item name={['accesos', c.id, 'on']} valuePropName="checked" noStyle>
                              <Checkbox><span style={{ fontSize: 13 }}>{c.legalName}</span></Checkbox>
                            </Form.Item>
                            <Form.Item noStyle shouldUpdate={(p, n) => p?.accesos?.[c.id]?.on !== n?.accesos?.[c.id]?.on}>
                              {({ getFieldValue: gv }) => gv(['accesos', c.id, 'on']) ? (
                                <Form.Item name={['accesos', c.id, 'roleId']} noStyle>
                                  <Select size="small" allowClear placeholder="Rol en esta empresa"
                                    options={roles.filter(r => r.name !== 'superadmin').map(r => ({ value: r.id, label: r.name }))} />
                                </Form.Item>
                              ) : <span />}
                            </Form.Item>
                          </div>
                        ))
                  }
                </>
              )
            }}
          </Form.Item>
          {soySuperAdmin && (
            <Form.Item
              name="isSuperAdmin"
              label={<Space><CrownOutlined style={{ color: colors.danger }} />Super Admin de plataforma</Space>}
              valuePropName="checked"
              initialValue={false}
              tooltip="Acceso total a la administración de la plataforma (todos los tenants). Otórgalo solo a personas de confianza."
            >
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Modal editar usuario */}
      <Modal
        title={<Space><EditOutlined />Editar usuario</Space>}
        open={modal === 'edit'}
        onCancel={() => setModal(null)}
        onOk={handleEdit}
        confirmLoading={saving}
        okText="Guardar"
        
        width={480}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
            <Form.Item name="firstName" label="Nombre" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="lastName" label="Apellido" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </div>
          <Form.Item name="status" label="Estado">
            <Select options={[
              { value: 'active',    label: 'Activo' },
              { value: 'inactive',  label: 'Inactivo' },
              { value: 'suspended', label: 'Bloqueado por admin' },
              { value: 'pending_verification', label: 'Pendiente de activación (aún no define su contraseña)', disabled: true },
            ]} />
          </Form.Item>
          <Form.Item name="roleIds" label="Rol general"
            tooltip="Rige en las empresas donde el usuario no tiene un rol propio. El rol por empresa se define desde el icono de empresa de la lista y manda dentro de esa empresa.">
            <Select mode="multiple" placeholder="Selecciona rol(es)"
              open={roleDropdownOpen}
              onOpenChange={setRoleDropdownOpen}
              onSelect={() => setRoleDropdownOpen(false)}
              options={roles.filter(r => r.name !== 'superadmin').map(r => ({
                value: r.id, label: r.name,
              }))} />
          </Form.Item>
          {selected && (asignaciones[selected.id] ?? []).length > 0 && (
            <div style={{ marginTop: -8, marginBottom: 12, fontSize: 12 }}>
              <Text type="secondary">Rol por empresa (se cambia desde <BankOutlined /> Empresas):</Text>
              {(asignaciones[selected.id] ?? []).map(a => (
                <div key={a.companyId} style={{ fontSize: 12 }}>
                  <BankOutlined style={{ marginRight: 4, color: colors.action }} />{a.legalName}: <b>{a.roleId ? (roles.find(x => x.id === a.roleId)?.name ?? '—') : 'rol general'}</b>
                </div>
              ))}
            </div>
          )}
          {soySuperAdmin && (
            <Form.Item
              name="isSuperAdmin"
              label={<Space><CrownOutlined style={{ color: colors.danger }} />Super Admin de plataforma</Space>}
              valuePropName="checked"
              tooltip="Acceso total a la administración de la plataforma (todos los tenants). Otórgalo solo a personas de confianza."
            >
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Modal asignar empresas + moduleOverrides */}
      <Modal
        title={<Space><BankOutlined />Empresas — {selected?.firstName} {selected?.lastName}</Space>}
        open={modal === 'companies'}
        onCancel={() => setModal(null)}
        footer={<Button onClick={() => setModal(null)}>Cerrar</Button>}
        width={560}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          Rol general: <b>{selected?.roles?.map(r => r.name).join(', ') || (selected?.isSuperAdmin ? 'Super Admin' : 'sin rol')}</b>. Activa las empresas a las que accede este usuario y elige su rol dentro de cada una; ese rol manda en esa empresa (si no eliges uno, rige el general). Un administrador sin asignaciones accede a todas las empresas; en cuanto le activas una, solo entra a las activadas.
        </Text>
        {loadingAssigned
          ? <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
          : companies.map(c => {
              const assigned = assignedCompanyIds.includes(c.id)
              const overrides = companyOverrides[c.id] ?? {}
              const moduleItems = Object.entries(MODULE_LABELS).filter(([k]) => k !== 'platform')
              // Base del acceso por módulo = matriz del rol elegido en esta empresa (o, si no hay, la de su rol general).
              // El selector solo recorta ese nivel; nunca lo amplía (misma regla que el backend).
              const rolEmpresa  = companyRoleIds[c.id] ? roles.find(r => r.id === companyRoleIds[c.id]) : undefined
              const rolesBase   = rolEmpresa ? [rolEmpresa] : (selected?.roles ?? []).map(r => roles.find(x => x.id === r.id) ?? r)
              const adminBase   = !rolEmpresa && (!!selected?.isSuperAdmin || rolesBase.some(r => ['admin', 'superadmin'].includes(getRoleName(r))))
              const permsBase   = rolesBase.flatMap(r => r.permissions ?? [])
              const nivelRol    = (mod: string) => adminBase ? 'full' as const : nivelPorPermisos(permsBase, mod)
              const nombreBase  = rolEmpresa ? rolEmpresa.name : (rolesBase.map(r => r.name).join(', ') || 'sin rol')
              return (
                <div key={c.id} style={{ borderBottom: '1px solid rgba(10,10,10,0.08)', paddingBottom: 8, marginBottom: 8 }}>
                  {/* Fila empresa + checkbox */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
                    <Space>
                      <BankOutlined style={{ color: colors.muted }} />
                      <div>
                        <div style={{ fontWeight: 500, fontSize: 13 }}>{c.legalName}</div>
                        <Text type="secondary" style={{ fontSize: 11 }}>{c.countryCode} · {c.currencyCode}</Text>
                      </div>
                    </Space>
                    <Space>
                      {assigned && (
                        <Select
                          size="small"
                          allowClear
                          style={{ width: 170 }}
                          placeholder="Rol en esta empresa"
                          value={companyRoleIds[c.id]}
                          onChange={(val?: string) => handleSaveCompanyRole(c.id, val)}
                          options={roles.filter(r => r.name !== 'superadmin').map(r => ({ value: r.id, label: r.name }))}
                        />
                      )}
                      <Checkbox
                        checked={assigned}
                        onChange={e => handleToggleCompany(c.id, e.target.checked)}
                      />
                    </Space>
                  </div>
                  {/* Panel de módulos — solo si está asignado */}
                  {assigned && (
                    <Collapse
                      ghost
                      size="small"
                      items={[{
                        key: 'mods',
                        label: (
                          <Space style={{ color: colors.inkSoft, fontSize: 12 }}>
                            <SettingOutlined />
                            Acceso por módulo
                            {savingOverride === c.id && <Spin size="small" />}
                          </Space>
                        ),
                        children: (
                          <>
                            <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 6 }}>
                              Nivel según la matriz del rol <b>{nombreBase}</b>. Donde hay acceso puedes recortarlo.
                            </Text>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px', paddingTop: 4 }}>
                              {moduleItems.map(([mod, label]) => {
                                const base = nivelRol(mod)
                                const efectivo = nivelEfectivo(base, overrides[mod])
                                return (
                                  <div key={mod} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, gap: 6, minHeight: 26 }}>
                                    <span style={{ color: base === 'none' ? colors.muted2 : colors.inkSoft }}>{label}</span>
                                    <Space size={4}>
                                      <Etiqueta color={efectivo === 'full' ? colors.success : efectivo === 'read' ? colors.accent : 'default'} style={{ fontSize: 10, margin: 0 }}>
                                        {NIVEL_LABEL[efectivo]}
                                      </Etiqueta>
                                      {/* Recorte solo donde el rol da acceso; sin selector cuando no hay nada que recortar */}
                                      {base !== 'none' && (
                                        <Select
                                          size="small"
                                          variant="borderless"
                                          style={{ width: 110, fontSize: 11 }}
                                          value={valorSelector(base, overrides[mod])}
                                          onChange={(val: 'full' | 'read' | 'none') => handleSaveModuleOverride(c.id, mod, val)}
                                          options={opcionesRecorte(base)}
                                        />
                                      )}
                                    </Space>
                                  </div>
                                )
                              })}
                            </div>
                          </>
                        ),
                      }]}
                    />
                  )}
                </div>
              )
            })
        }
      </Modal>

      {/* Modal nuevo rol */}
      <Modal
        title={<Space><KeyOutlined />Nuevo rol</Space>}
        open={modal === 'newRole'}
        onCancel={() => setModal(null)}
        onOk={handleCreateRole}
        confirmLoading={saving}
        okText="Crear"
        
      >
        <Form form={roleForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="name" label="Nombre del rol" rules={[{ required: true }]}>
            <Input placeholder="ej: supervisor" />
          </Form.Item>
          <Form.Item name="description" label="Descripción">
            <Input.TextArea rows={2} placeholder="Describe qué puede hacer este rol" />
          </Form.Item>
          <Form.Item name="clonarDeId" label="Clonar permisos de (opcional)"
            help="Parte de los permisos de un rol existente en vez de empezar en blanco — después los puedes ajustar.">
            <Select allowClear placeholder="Empezar en blanco"
              options={sortRoles(roles).map(r => ({
                value: r.id,
                label: `${r.name} (${r.permissions.length} permisos)`,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Modal: contraseña temporal (estilo SAP — el usuario deberá cambiarla al entrar) */}
      <Modal
        title={`Cambiar contraseña — ${selected?.firstName ?? ''} ${selected?.lastName ?? ''}`}
        open={modal === 'password'}
        onCancel={() => setModal(null)}
        onOk={handleResetPassword}
        okText="Asignar contraseña temporal"
        okButtonProps={{ loading: saving, style: { background: colors.action } }}
        cancelText="Cancelar"
        width={420}
      >
        <Form form={pwForm} layout="vertical" size="middle" style={{ marginTop: 8 }}>
          <Form.Item name="newPassword" label="Nueva contraseña temporal"
            rules={[{ required: true, message: 'Requerida' }, { min: 8, message: 'Mínimo 8 caracteres' }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Text type="secondary" style={{ fontSize: 12 }}>
            El usuario quedará activo y desbloqueado, sus sesiones se cerrarán y al entrar estará obligado a definir su propia contraseña.
          </Text>
        </Form>
      </Modal>

    </div>
  )
}

const thStyle: React.CSSProperties = {
  padding: '6px 10px',
  textAlign: 'left',
  fontWeight: 600,
  color: colors.inkSoft,
  borderBottom: '1px solid rgba(10,10,10,0.08)',
}

const tdStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderBottom: '1px solid rgba(10,10,10,0.08)',
  verticalAlign: 'middle',
}
