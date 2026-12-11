import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Button, PageHeader, Spinner } from '@/components/ui'
import { PlansBoard } from '../plans/PlansBoard'
import { useAthletePicker } from './useAthletePicker'

export default function MyPlans() {
  const { athlete, picker, isLoading } = useAthletePicker()
  const { isHome } = useAuth()
  if (isLoading) return <Spinner />
  return (
    <div>
      <PageHeader
        title="Тренировки и питание"
        description={isHome ? 'Ваши программы тренировок и рацион — составьте сами или с AI-тренером' : 'Программы от тренера и ваши личные планы'}
      >
        {picker}
        {isHome && (
          <Link to="/ai-coach">
            <Button icon={Sparkles}>Составить с AI</Button>
          </Link>
        )}
      </PageHeader>
      {athlete && <PlansBoard key={athlete.id} athleteId={athlete.id} />}
    </div>
  )
}
