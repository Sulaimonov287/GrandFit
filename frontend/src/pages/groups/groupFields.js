import { GROUP_LEVELS, toOptions } from '@/lib/constants'

export const groupFields = (refs) => [
  { name: 'name', label: 'Название', required: true, span: 2, placeholder: 'Бокс Юниоры' },
  { name: 'direction_id', label: 'Направление', type: 'select', numeric: true, required: true, options: refs.directionOptions },
  { name: 'level', label: 'Уровень', type: 'select', required: true, default: 'beginner', options: toOptions(GROUP_LEVELS) },
  { name: 'coach_id', label: 'Тренер', type: 'select', numeric: true, options: refs.coachOptions },
  { name: 'branch_id', label: 'Филиал', type: 'select', numeric: true, options: refs.branchOptions },
  { name: 'hall_id', label: 'Зал по умолчанию', type: 'select', numeric: true, options: refs.hallOptions },
  { name: 'capacity', label: 'Лимит участников', type: 'number', required: true, min: 1, default: 20 },
  { name: 'age_min', label: 'Возраст от', type: 'number', min: 0 },
  { name: 'age_max', label: 'Возраст до', type: 'number', min: 0 },
  { name: 'is_team', label: 'Это команда', type: 'checkbox', span: 2, hint: 'Капитан, основной состав и запас, номера игроков' },
  { name: 'description', label: 'Описание', type: 'textarea' },
]
