/*
 * GrandFit exercise library. Text is kept short on purpose: 2–3 cues per exercise.
 *
 * id, name, place (home | gym | box), muscle (group key below), level 1–3,
 * dose: { sets, reps } or { sets, time } (seconds) — the default in the player, rest: seconds between sets,
 * cues: up to three short tips, gear: ['dumbbell' | 'barbell' | 'bench' | 'pullbar' | 'wall'].
 */

export const MUSCLES = {
  all: { label: 'Всё тело' },
  legs: { label: 'Ноги' },
  glutes: { label: 'Ягодицы' },
  chest: { label: 'Грудь' },
  back: { label: 'Спина' },
  shoulders: { label: 'Плечи' },
  arms: { label: 'Руки' },
  core: { label: 'Пресс' },
  cardio: { label: 'Кардио' },
  box: { label: 'Бокс' },
  stretch: { label: 'Растяжка' },
}

export const PLACES = {
  home: { label: 'Дома', hint: 'Без инвентаря' },
  gym: { label: 'Зал', hint: 'Штанга, гантели, турник' },
  box: { label: 'Бокс и ОФП', hint: 'Техника и выносливость' },
}

export const EXERCISES = [
  // ---------------------------------------------------------------- дома
  {
    id: 'squat', name: 'Приседания', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 45,
    cues: ['Пятки на полу', 'Спина прямая', 'Колени смотрят на носки'],
  },
  {
    id: 'lunge', name: 'Выпады', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Шаг вперёд', 'Заднее колено почти касается пола', 'Корпус ровно'],
  },
  {
    id: 'glute-bridge', name: 'Ягодичный мостик', place: 'home', muscle: 'glutes', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['Пятки ближе к тазу', 'Поднимите таз', 'Сожмите ягодицы вверху'],
  },
  {
    id: 'pushup', name: 'Отжимания', place: 'home', muscle: 'chest', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Тело — прямая линия', 'Грудь к полу', 'Локти под 45°'],
  },
  {
    id: 'knee-pushup', name: 'Отжимания с колен', place: 'home', muscle: 'chest', level: 1,
    dose: { sets: 3, reps: 10 }, rest: 45,
    cues: ['Колени на полу', 'Спина ровная', 'Грудь к полу'],
  },
  {
    id: 'plank', name: 'Планка', place: 'home', muscle: 'core', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Локти под плечами', 'Живот втянут', 'Не прогибайтесь'],
  },
  {
    id: 'side-plank', name: 'Боковая планка', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 2, time: 25 }, rest: 30,
    cues: ['Локоть под плечом', 'Таз вверх', 'Тело в одну линию'],
  },
  {
    id: 'crunch', name: 'Скручивания', place: 'home', muscle: 'core', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['Поясница прижата', 'Лопатки от пола', 'Выдох на подъёме'],
  },
  {
    id: 'bicycle', name: 'Велосипед', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 20 }, rest: 40,
    cues: ['Локоть к колену', 'Ноги не на полу', 'Без рывков'],
  },
  {
    id: 'leg-raise', name: 'Подъём ног лёжа', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Ноги прямые', 'Поясница на полу', 'Опускайте медленно'],
  },
  {
    id: 'mountain-climber', name: 'Альпинист', place: 'home', muscle: 'cardio', level: 2,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Руки под плечами', 'Колено к груди', 'Быстрый темп'],
  },
  {
    id: 'burpee', name: 'Бёрпи', place: 'home', muscle: 'cardio', level: 3,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Присед — руки на пол', 'Прыжок в планку', 'Выпрыгивание вверх'],
  },
  {
    id: 'jumping-jack', name: 'Прыжки «звёздочка»', place: 'home', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Мягко на носки', 'Руки над головой', 'Ровный ритм'],
  },
  {
    id: 'high-knees', name: 'Бег с высоким коленом', place: 'home', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Колени до пояса', 'Работайте руками', 'На носках'],
  },
  {
    id: 'chair-dips', name: 'Обратные отжимания от стула', place: 'home', muscle: 'arms', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Спина близко к стулу', 'Локти назад', 'Опускайтесь до 90°'],
    gear: ['bench'],
  },
  {
    id: 'superman', name: 'Супермен', place: 'home', muscle: 'back', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 40,
    cues: ['Лёжа на животе', 'Руки и ноги вверх', 'Задержка 1 секунда'],
  },
  {
    id: 'wall-sit', name: 'Стульчик у стены', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, time: 30 }, rest: 40,
    cues: ['Спина на стене', 'Колени 90°', 'Дышите ровно'],
    gear: ['wall'],
  },
  {
    id: 'calf-raise', name: 'Подъём на носки', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 20 }, rest: 30,
    cues: ['Встаньте ровно', 'Поднимитесь на носки', 'Плавно вниз'],
  },
  {
    id: 'jump-squat', name: 'Прыжки из приседа', place: 'home', muscle: 'legs', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Глубокий присед', 'Мощный прыжок', 'Мягкое приземление'],
  },
  {
    id: 'donkey-kick', name: 'Мах ногой назад', place: 'home', muscle: 'glutes', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['На четвереньках', 'Пятка в потолок', 'Спина ровная'],
  },
  {
    id: 'side-lunge', name: 'Боковые выпады', place: 'home', muscle: 'legs', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Широкий шаг в сторону', 'Таз назад', 'Вторая нога прямая'],
  },
  {
    id: 'russian-twist', name: 'Русские скручивания', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 20 }, rest: 40,
    cues: ['Спина ровная', 'Ноги согнуты', 'Поворот корпусом'],
  },

  // ---------------------------------------------------------------- зал
  {
    id: 'barbell-squat', name: 'Приседания со штангой', place: 'gym', muscle: 'legs', level: 2,
    dose: { sets: 4, reps: 8 }, rest: 90,
    cues: ['Штанга на трапеции', 'Бёдра параллельно полу', 'Встаём через пятки'],
    gear: ['barbell'],
  },
  {
    id: 'deadlift', name: 'Становая тяга', place: 'gym', muscle: 'back', level: 3,
    dose: { sets: 4, reps: 6 }, rest: 120,
    cues: ['Гриф у голеней', 'Спина прямая', 'Встаём бёдрами вперёд'],
    gear: ['barbell'],
  },
  {
    id: 'bench-press', name: 'Жим лёжа', place: 'gym', muscle: 'chest', level: 2,
    dose: { sets: 4, reps: 8 }, rest: 90,
    cues: ['Лопатки сведены', 'Гриф к низу груди', 'Ноги упираются в пол'],
    gear: ['bench', 'barbell'],
  },
  {
    id: 'db-press', name: 'Жим гантелей стоя', place: 'gym', muscle: 'shoulders', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 75,
    cues: ['Пресс напряжён', 'Гантели над головой', 'Опускайте до ушей'],
    gear: ['dumbbell'],
  },
  {
    id: 'barbell-row', name: 'Тяга штанги в наклоне', place: 'gym', muscle: 'back', level: 2,
    dose: { sets: 4, reps: 10 }, rest: 75,
    cues: ['Наклон 45°', 'Гриф к поясу', 'Локти назад'],
    gear: ['barbell'],
  },
  {
    id: 'pullup', name: 'Подтягивания', place: 'gym', muscle: 'back', level: 3,
    dose: { sets: 3, reps: 6 }, rest: 90,
    cues: ['Хват шире плеч', 'Подбородок над перекладиной', 'Опускайтесь полностью'],
    gear: ['pullbar'],
  },
  {
    id: 'biceps-curl', name: 'Сгибание рук с гантелями', place: 'gym', muscle: 'arms', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Локти прижаты', 'Без раскачки', 'Медленно вниз'],
    gear: ['dumbbell'],
  },
  {
    id: 'triceps-extension', name: 'Французский жим гантели', place: 'gym', muscle: 'arms', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Локти смотрят вверх', 'Гантель за голову', 'Разгибайте до конца'],
    gear: ['dumbbell'],
  },
  {
    id: 'lateral-raise', name: 'Махи гантелями в стороны', place: 'gym', muscle: 'shoulders', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 45,
    cues: ['Локти чуть согнуты', 'До уровня плеч', 'Без рывков'],
    gear: ['dumbbell'],
  },
  {
    id: 'romanian-deadlift', name: 'Румынская тяга', place: 'gym', muscle: 'glutes', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 75,
    cues: ['Таз назад', 'Ноги почти прямые', 'Гриф скользит по бёдрам'],
    gear: ['barbell'],
  },
  {
    id: 'goblet-squat', name: 'Гоблет-присед', place: 'gym', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Гантель у груди', 'Локти между коленями', 'Спина прямая'],
    gear: ['dumbbell'],
  },
  {
    id: 'db-lunge', name: 'Выпады с гантелями', place: 'gym', muscle: 'glutes', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Гантели в опущенных руках', 'Шаг вперёд', 'Колено над стопой'],
    gear: ['dumbbell'],
  },

  // ---------------------------------------------------------------- бокс и ОФП
  {
    id: 'shadow-boxing', name: 'Бой с тенью', place: 'box', muscle: 'box', level: 1,
    dose: { sets: 3, time: 120 }, rest: 60,
    cues: ['Руки у подбородка', 'Джеб — кросс', 'Двигайтесь на ногах'],
  },
  {
    id: 'jump-rope', name: 'Скакалка', place: 'box', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 60 }, rest: 45,
    cues: ['Прыжок на носках', 'Кисти крутят', 'Локти у корпуса'],
  },
  {
    id: 'slip-squat', name: 'Нырки под руку', place: 'box', muscle: 'box', level: 2,
    dose: { sets: 3, time: 45 }, rest: 45,
    cues: ['Руки в защите', 'Присед с уклоном', 'Взгляд вперёд'],
  },
  {
    id: 'box-burpee', name: 'Бёрпи с ударами', place: 'box', muscle: 'cardio', level: 3,
    dose: { sets: 3, reps: 8 }, rest: 60,
    cues: ['Бёрпи', 'Встали — два удара', 'Без пауз'],
  },
  {
    id: 'box-plank-punch', name: 'Планка с ударом', place: 'box', muscle: 'core', level: 2,
    dose: { sets: 3, time: 30 }, rest: 40,
    cues: ['Высокая планка', 'Удар вперёд', 'Таз не качается'],
  },

  // ---------------------------------------------------------------- растяжка
  {
    id: 'forward-fold', name: 'Наклон к ногам', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 1, time: 30 }, rest: 10,
    cues: ['Ноги прямые', 'Тянитесь к полу', 'Дышите спокойно'],
  },
  {
    id: 'quad-stretch', name: 'Растяжка бедра стоя', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 2, time: 30 }, rest: 10,
    cues: ['Пятка к ягодице', 'Колени рядом', 'Корпус ровно'],
  },
  {
    id: 'deep-lunge', name: 'Глубокий выпад', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 2, time: 30 }, rest: 10,
    cues: ['Колено сзади на полу', 'Таз вниз', 'Грудь вперёд'],
  },
]

export const EXERCISE_BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]))

// ---------------------------------------------------------------- готовые программы
const step = (id, dose, rest) => ({ id, ...(dose && { dose }), ...(rest !== undefined && { rest }) })

export const PROGRAMS = [
  {
    id: 'morning', title: 'Зарядка за 7 минут', place: 'home', level: 1, color: ['#f59e0b', '#f97316'],
    steps: [step('jumping-jack', { sets: 1, time: 40 }), step('squat', { sets: 1, time: 40 }), step('high-knees', { sets: 1, time: 40 }),
      step('knee-pushup', { sets: 1, time: 40 }), step('glute-bridge', { sets: 1, time: 40 }), step('plank', { sets: 1, time: 40 }), step('forward-fold', { sets: 1, time: 30 })],
    pause: 15,
  },
  {
    id: 'abs', title: 'Пресс за 10 минут', place: 'home', level: 2, color: ['#6366f1', '#8b5cf6'],
    steps: [step('crunch', { sets: 2, reps: 15 }, 30), step('bicycle', { sets: 2, reps: 20 }, 30), step('leg-raise', { sets: 2, reps: 12 }, 30),
      step('russian-twist', { sets: 2, reps: 20 }, 30), step('plank', { sets: 2, time: 30 }, 30)],
    pause: 20,
  },
  {
    id: 'full-home', title: 'Всё тело дома', place: 'home', level: 2, color: ['#0ea5e9', '#6366f1'],
    steps: [step('squat'), step('pushup'), step('lunge'), step('superman'), step('mountain-climber'), step('plank')],
    pause: 30,
  },
  {
    id: 'legs-glutes', title: 'Ноги и ягодицы', place: 'home', level: 1, color: ['#ec4899', '#f43f5e'],
    steps: [step('squat'), step('glute-bridge'), step('side-lunge'), step('donkey-kick'), step('wall-sit'), step('calf-raise')],
    pause: 30,
  },
  {
    id: 'boxer', title: 'ОФП боксёра', place: 'box', level: 2, color: ['#ef4444', '#b91c1c'],
    steps: [step('jump-rope', { sets: 3, time: 60 }, 30), step('shadow-boxing', { sets: 3, time: 90 }, 45), step('slip-squat', { sets: 2, time: 45 }, 30),
      step('box-burpee', { sets: 2, reps: 8 }, 45), step('box-plank-punch', { sets: 2, time: 30 }, 30)],
    pause: 30,
  },
  {
    id: 'gym-upper', title: 'Верх тела в зале', place: 'gym', level: 2, color: ['#10b981', '#0d9488'],
    steps: [step('bench-press'), step('barbell-row'), step('db-press'), step('pullup'), step('biceps-curl'), step('triceps-extension')],
    pause: 60,
  },
  {
    id: 'gym-legs', title: 'Ноги в зале', place: 'gym', level: 2, color: ['#14b8a6', '#0284c7'],
    steps: [step('barbell-squat'), step('romanian-deadlift'), step('db-lunge'), step('goblet-squat'), step('calf-raise', { sets: 3, reps: 20 })],
    pause: 60,
  },
  {
    id: 'stretch', title: 'Растяжка после тренировки', place: 'home', level: 1, color: ['#22c55e', '#16a34a'],
    steps: [step('forward-fold'), step('quad-stretch'), step('deep-lunge'), step('superman', { sets: 1, reps: 8 })],
    pause: 10,
  },
]

export const PROGRAM_BY_ID = Object.fromEntries(PROGRAMS.map((p) => [p.id, p]))

// ---------------------------------------------------------------- plan exercises → library
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'().,!-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const ALIASES = {
  squat: ['присед', 'приседания', 'squat'],
  pushup: ['отжимания', 'отжимание', 'push up', 'pushup'],
  plank: ['планка', 'plank'],
  'shadow-boxing': ['бой с тенью', 'shadow'],
  'jump-rope': ['скакалка', 'прыжки на скакалке'],
  burpee: ['берпи', 'burpee'],
  pullup: ['подтягивания', 'подтягивание', 'pull up'],
  crunch: ['скручивания', 'пресс'],
  lunge: ['выпады', 'выпад'],
  'jumping-jack': ['звездочка', 'jumping jack'],
  deadlift: ['становая'],
  'bench-press': ['жим лежа'],
}

/** Best library match for a free-text exercise name from a plan, or null. */
export function matchExercise(name) {
  const n = norm(name)
  if (!n) return null
  const exact = EXERCISES.find((e) => norm(e.name) === n)
  if (exact) return exact
  const contains = EXERCISES.filter((e) => n.includes(norm(e.name))).sort((a, b) => b.name.length - a.name.length)[0]
  if (contains) return contains
  for (const [id, words] of Object.entries(ALIASES)) if (words.some((w) => n.includes(w))) return EXERCISE_BY_ID[id]
  return null
}

/** «3 мин» → {time: 180}, «30 с» → {time: 30}, «10-12» → {reps: 12}, «10» → {reps: 10}. */
export function parseReps(reps) {
  const s = norm(reps)
  if (!s) return null
  const num = (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(',', '.')))
  if (!num.length) return null
  const top = Math.max(...num)
  if (/мин|min/.test(s)) return { time: Math.round(top * 60) }
  if (/сек|\bс\b|sec|\bs\b/.test(s)) return { time: Math.round(top) }
  return { reps: Math.round(top) }
}

export const doseLabel = (dose) => {
  if (!dose) return ''
  const per = dose.time ? (dose.time >= 60 && dose.time % 60 === 0 ? `${dose.time / 60} мин` : `${dose.time} с`) : `${dose.reps}`
  return dose.sets > 1 ? `${dose.sets} × ${per}` : per
}
