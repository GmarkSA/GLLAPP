import api from './axios'
import type { CapAdmin, NivelAdmin } from '../auth/accesoAdmin'

const unwrap = (r: any) => r.data?.data ?? r.data

export interface MiembroStaff {
  id:           string
  email:        string
  firstName:    string
  lastName:     string
  status:       string
  isSuperAdmin: boolean
  esStaff:      boolean
  capsAdmin:    CapAdmin[]
  nivelAdmin:   NivelAdmin
}

/** Equipo interno de GLL (solo Super Admin). */
export const staffGllApi = {
  listar:  () => api.get('/admin/staff').then(unwrap) as Promise<MiembroStaff[]>,
  guardar: (dto: { email: string; esStaff: boolean; capsAdmin: CapAdmin[] }) =>
    api.put('/admin/staff', dto).then(unwrap) as Promise<MiembroStaff>,
}
