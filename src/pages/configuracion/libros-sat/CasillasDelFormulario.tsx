import { Card, Select, Typography, Tooltip, Alert } from 'antd'
import { WarningOutlined } from '@ant-design/icons'
import {
  CASILLAS_COMPRAS, CASILLAS_VENTAS, type LibroColumn,
} from '../../../api/libros-sat'
import { colors } from '../../../styles/theme'
import { Etiqueta } from '../../../components/ui'

const { Text } = Typography

/**
 * El borrador del formulario 2237, con sus renglones, para que el usuario
 * ponga en cada uno las columnas de su libro.
 *
 * Por qué hace falta
 * ------------------
 * El libro es una tabla: la empresa crea la columna que quiera con el nombre
 * que quiera. El formulario no — tiene renglones fijos. Alguien tiene que
 * decir en cuál cae cada columna, y eso lo venía adivinando una lista escrita
 * en el código, por el nombre. LUUM llamó a la suya `peq_contri_export`, la
 * lista decía `peq_contri_ex`, y los Q2,965.00 de RG-C11 no aparecían en
 * ninguna casilla: ni en exportación ni en local.
 *
 * En VENTAS es peor, porque ahí no hay código SAT que rescate la columna: sin
 * asignar, el monto se queda fuera del formulario.
 *
 * Aquí el usuario lo decide y se acabó la adivinanza. De paso ve el borrador
 * entero: qué renglón tiene columna y cuál está vacío, ANTES de presentar.
 *
 * Esto NO toca la tarjeta de columnas: es un bloque aparte, al lado.
 */
export function CasillasDelFormulario({
  libro, columns, onChange,
}: {
  libro:    'compras' | 'ventas'
  columns:  LibroColumn[]
  onChange: (cols: LibroColumn[]) => void
}) {
  const casillas = libro === 'compras' ? CASILLAS_COMPRAS : CASILLAS_VENTAS
  const titulo   = libro === 'compras'
    ? 'Formulario de IVA — crédito fiscal (cuadros 5 y 6)'
    : 'Formulario de IVA — débito fiscal (cuadros 3 y 4)'

  /** Las columnas que alimentan una casilla, hoy. */
  const columnasDe = (casilla: string) =>
    columns.filter(c => c.casillaIva === casilla).map(c => c.key)

  /**
   * Asignar es poner `casillaIva` en las columnas elegidas y quitarlo a las
   * que salieron. Una columna alimenta UNA casilla: si se escoge en otra,
   * deja de estar en la anterior, que es como funciona el formulario.
   */
  const asignar = (casilla: string, claves: string[]) =>
    onChange(columns.map(c => {
      if (claves.includes(c.key))       return { ...c, casillaIva: casilla }
      if (c.casillaIva === casilla)     return { ...c, casillaIva: undefined }
      return c
    }))

  const opciones = columns
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(c => ({ value: c.key, label: c.label || c.key }))

  /** Las que no llegan a ningún renglón: su monto se quedaría fuera. */
  const sinCasilla = columns.filter(c => c.isActive && !c.casillaIva)

  // Renglones agrupados por cuadro, en el orden del formulario oficial.
  const grupos = casillas.reduce<Record<string, typeof casillas>>((acc, c) => {
    (acc[c.grupo] ??= []).push(c)
    return acc
  }, {})

  return (
    <Card
      bordered={false}
      style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)', flex: 1, minWidth: 0 }}
      bodyStyle={{ padding: 0 }}
    >
      <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(10,10,10,0.08)' }}>
        <Text strong style={{ color: colors.ink, fontSize: 14 }}>{titulo}</Text>
        <br />
        <Text type="secondary" style={{ fontSize: 12 }}>
          En qué renglón del 2237 entra cada columna del libro
        </Text>
      </div>

      {sinCasilla.length > 0 && (
        <div style={{ padding: '10px 16px 0' }}>
          <Alert
            type="warning"
            showIcon
            icon={<WarningOutlined />}
            style={{ fontSize: 12 }}
            message={
              <span style={{ fontSize: 12 }}>
                Sin renglón asignado: {sinCasilla.map(c => c.label || c.key).join(', ')}.
                {' '}Lo que entre por estas columnas no aparecerá en el formulario.
              </span>
            }
          />
        </div>
      )}

      {Object.entries(grupos).map(([grupo, filas]) => (
        <div key={grupo}>
          <div style={{
            padding: '8px 16px', background: colors.ink,
            fontSize: 11, fontWeight: 600, letterSpacing: 0.4, color: colors.surface,
            textTransform: 'uppercase',
          }}>
            {grupo}
          </div>
          {filas.map(fila => {
            const puestas = columnasDe(fila.value)
            return (
              <div
                key={fila.value}
                style={{
                  display: 'grid', gridTemplateColumns: '1fr 230px',
                  alignItems: 'center', gap: '0 10px',
                  padding: '7px 16px', borderBottom: `1px solid ${colors.neutralSoft}`,
                  background: puestas.length ? colors.surface : colors.neutralSoft,
                }}
              >
                <Tooltip title={fila.label}>
                  <Text style={{
                    fontSize: 12.5, color: puestas.length ? colors.ink : colors.muted,
                    display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {fila.label}
                  </Text>
                </Tooltip>
                <Select
                  mode="multiple"
                  size="small"
                  allowClear
                  placeholder="Sin columna"
                  value={puestas}
                  onChange={claves => asignar(fila.value, claves)}
                  options={opciones}
                  optionFilterProp="label"
                  /*
                    Con `responsive` los nombres se colapsan en «+N …» y no se
                    ve qué columna quedó asignada, que es justo lo que se viene
                    a mirar. Se muestra el nombre, recortado si es largo.
                  */
                  maxTagCount={1}
                  maxTagTextLength={20}
                  style={{ width: '100%' }}
                  aria-label={fila.label}
                />
              </div>
            )
          })}
        </div>
      ))}

      <div style={{ padding: '10px 16px', borderTop: '1px solid rgba(10,10,10,0.08)' }}>
        <Text type="secondary" style={{ fontSize: 11 }}>
          Una columna entra en un solo renglón. Sin asignar, el sistema la
          coloca por su nombre o por el código del impuesto — y si no reconoce
          ninguno, el monto queda fuera del formulario.
          {' '}<Etiqueta style={{ fontSize: 10, margin: 0 }}>{columns.length} columnas</Etiqueta>
        </Text>
      </div>
    </Card>
  )
}
