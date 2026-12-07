import { PageHeader } from '@/components/ui'
import { PlansBoard } from './PlansBoard'

export default function Plans() {
  return (
    <div>
      <PageHeader title="Программы и рационы" description="Индивидуальные тренировочные программы и планы питания спортсменов" />
      <PlansBoard showAthlete />
    </div>
  )
}
