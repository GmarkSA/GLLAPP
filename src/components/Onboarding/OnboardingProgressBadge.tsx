import { useNavigate } from 'react-router-dom'
import { Popover, Progress, Typography, Space, Button, List } from 'antd'
import { CheckCircleFilled, ClockCircleOutlined } from '@ant-design/icons'
import { useSetupSteps } from '../../hooks/useSetupSteps'
import { colors } from '../../styles/theme'

const { Text } = Typography

export default function OnboardingProgressBadge() {
  const navigate = useNavigate()
  const { steps, completionPercent } = useSetupSteps()

  if (steps.length === 0 || completionPercent >= 100) return null

  const content = (
    <div style={{ width: 300 }}>
      <Text type="secondary" style={{ fontSize: 12 }}>
        Completa estos pasos para dejar tu empresa lista para operar:
      </Text>
      <List
        size="small"
        dataSource={steps}
        style={{ margin: '8px 0' }}
        renderItem={step => (
          <List.Item
            style={{ padding: '5px 0', cursor: 'pointer' }}
            onClick={() => navigate(step.route)}
          >
            <Space>
              {step.done
                ? <CheckCircleFilled style={{ color: colors.success }} />
                : <ClockCircleOutlined style={{ color: colors.accent }} />}
              <Text
                delete={step.done}
                type={step.done ? 'secondary' : undefined}
                style={{ fontSize: 13 }}
              >
                {step.label}
              </Text>
            </Space>
          </List.Item>
        )}
      />
      <Button
        type="primary"
        size="small"
        block
        style={{ background: colors.action }}
        onClick={() => navigate('/onboarding/setup')}
      >
        Ver guía completa →
      </Button>
    </div>
  )

  return (
    <Popover content={content} title="Progreso de configuración" trigger="click" placement="bottomLeft">
      <Button type="text" style={{ borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <Progress
          type="circle"
          percent={completionPercent}
          size={22}
          strokeColor={colors.brandVibe}
          format={() => ''}
        />
        <Text style={{ fontSize: 12, color: colors.ink, fontWeight: 500 }}>Configuración {completionPercent}%</Text>
      </Button>
    </Popover>
  )
}
