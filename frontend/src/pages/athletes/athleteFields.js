export const athleteFields = (refs, { create = false } = {}) => [
  { name: 'full_name', label: 'ФИО', required: true, span: 2, placeholder: 'Фамилия Имя' },
  { name: 'birth_date', label: 'Дата рождения', type: 'date' },
  {
    name: 'gender',
    label: 'Пол',
    type: 'select',
    options: [
      { value: 'male', label: 'Мужской' },
      { value: 'female', label: 'Женский' },
    ],
  },
  { name: 'phone', label: 'Телефон', placeholder: '+992 …' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'branch_id', label: 'Филиал', type: 'select', numeric: true, options: refs.branchOptions },
  { name: 'medical_cert_until', label: 'Мед. справка до', type: 'date' },
  { name: 'goal', label: 'Цель / профиль', span: 2, placeholder: 'Похудение, соревнования, ОФП…' },
  { name: 'medical_notes', label: 'Медицинские заметки', type: 'textarea' },
  ...(create
    ? [
        { name: 'group_ids', label: 'Записать в группы', type: 'multiselect', options: refs.groupOptions },
        {
          name: 'with_account',
          label: 'Создать личный кабинет',
          type: 'checkbox',
          hint: 'Спортсмен сможет входить, видеть расписание, QR-код и статистику',
          span: 2,
        },
        { name: 'account_email', label: 'Email для входа', type: 'email', hidden: (v) => !v.with_account },
        { name: 'account_password', label: 'Пароль', type: 'password', hidden: (v) => !v.with_account },
      ]
    : []),
]

/** Convert form values to the API payload (nested `account`). */
export function toAthletePayload(v) {
  const { with_account, account_email, account_password, ...rest } = v
  return {
    ...rest,
    account: with_account && account_email ? { email: account_email, password: account_password } : null,
  }
}
