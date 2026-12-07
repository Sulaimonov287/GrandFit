import { PageHeader, Spinner } from '@/components/ui'
import { PlansBoard } from '../plans/PlansBoard'
import { useAthletePicker } from './useAthletePicker'

export default function MyPlans() {
  const { athlete, picker, isLoading } = useAthletePicker()
  if (isLoading) return <Spinner />
  return (
    <div>
      <PageHeader title="Тренировки и питание" description="Программы от тренера и ваши личные планы">
        {picker}
      </PageHeader>
      {athlete && <PlansBoard key={athlete.id} athleteId={athlete.id} />}
    </div>
  )
}
