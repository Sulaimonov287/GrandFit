/*
 * GrandFit exercise library: every exercise is drawn by our own figure (see skeleton.js), so there are
 * no third-party pictures. Text is kept short on purpose — the picture explains, 2–3 cues remind.
 *
 * id, name, place (home | gym | box), muscle (group key below), level 1–3,
 * dose: { sets, reps } or { sets, time } (seconds) — the default in the player, rest: seconds between sets,
 * cues: up to three short tips, frames: poses (skeleton.js), tempo: seconds between frames,
 * view: 'side' | 'front', anchor, gear: ['dumbbell' | 'barbell' | 'bench' | 'pullbar' | 'wall'].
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

const STAND = {}
const SQUAT = { bend: 38, legs: [100, 10, 118], arms: [128, 6, 0] }
const HIGH_PLANK = { pitch: 68, toes: true, arms: [68, 10, 0], legs: [0, 3, 0] }
const ON_BACK_KNEES = { pitch: -90, legs: [55, 8, 110], arms: [0, 12, 0] }
const GUARD = { twist: 15, legL: [18, 6, 18], legR: [-14, 6, 22], arms: [38, 18, 135] }

export const EXERCISES = [
  // ---------------------------------------------------------------- дома
  {
    id: 'squat', name: 'Приседания', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 45,
    cues: ['Пятки на полу', 'Спина прямая', 'Колени смотрят на носки'],
    frames: [STAND, SQUAT], tempo: 1,
  },
  {
    id: 'lunge', name: 'Выпады', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Шаг вперёд', 'Заднее колено почти касается пола', 'Корпус ровно'],
    frames: [STAND, { toes: true, legL: [88, 4, 92], legR: [-22, 4, 105], arms: [0, 10, 10] }], tempo: 1,
  },
  {
    id: 'glute-bridge', name: 'Ягодичный мостик', place: 'home', muscle: 'glutes', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['Пятки ближе к тазу', 'Поднимите таз', 'Сожмите ягодицы вверху'],
    frames: [ON_BACK_KNEES, { pitch: -112, legs: [4, 8, 100], arms: [0, 12, 0], hold: 0.5 }], tempo: 0.9, anchor: 'feet',
  },
  {
    id: 'pushup', name: 'Отжимания', place: 'home', muscle: 'chest', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Тело — прямая линия', 'Грудь к полу', 'Локти под 45°'],
    frames: [HIGH_PLANK, { pitch: 84, toes: true, arms: [12, 22, 72], legs: [0, 3, 0] }], tempo: 0.9,
  },
  {
    id: 'knee-pushup', name: 'Отжимания с колен', place: 'home', muscle: 'chest', level: 1,
    dose: { sets: 3, reps: 10 }, rest: 45,
    cues: ['Колени на полу', 'Спина ровная', 'Грудь к полу'],
    frames: [{ pitch: 58, legs: [0, 4, 100], arms: [58, 10, 0] }, { pitch: 80, legs: [0, 4, 100], arms: [15, 32, 65] }], tempo: 0.9,
  },
  {
    id: 'plank', name: 'Планка', place: 'home', muscle: 'core', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Локти под плечами', 'Живот втянут', 'Не прогибайтесь'],
    frames: [{ pitch: 84, toes: true, arms: [84, 8, 92], legs: [0, 3, 0] }],
  },
  {
    id: 'side-plank', name: 'Боковая планка', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 2, time: 25 }, rest: 30,
    cues: ['Локоть под плечом', 'Таз вверх', 'Тело в одну линию'],
    frames: [{ roll: 72, armR: [0, 72, 90], armL: [0, 160, 0], legs: [0, 0, 0] }], view: 'front',
  },
  {
    id: 'crunch', name: 'Скручивания', place: 'home', muscle: 'core', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['Поясница прижата', 'Лопатки от пола', 'Выдох на подъёме'],
    frames: [{ ...ON_BACK_KNEES, arms: [15, 10, 0] }, { ...ON_BACK_KNEES, bend: 30, arms: [30, 10, 0], hold: 0.3 }], tempo: 0.8,
  },
  {
    id: 'bicycle', name: 'Велосипед', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 20 }, rest: 40,
    cues: ['Локоть к колену', 'Ноги не на полу', 'Без рывков'],
    frames: [
      { pitch: -90, bend: 32, twist: 28, legL: [95, 6, 95], legR: [25, 6, 10], arms: [150, 40, 120] },
      { pitch: -90, bend: 32, twist: -28, legR: [95, 6, 95], legL: [25, 6, 10], arms: [150, 40, 120] },
    ], tempo: 0.6, anchor: 'pelvis',
  },
  {
    id: 'leg-raise', name: 'Подъём ног лёжа', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Ноги прямые', 'Поясница на полу', 'Опускайте медленно'],
    frames: [{ pitch: -90, legs: [12, 4, 0], arms: [0, 14, 0] }, { pitch: -90, legs: [85, 4, 0], arms: [0, 14, 0] }], tempo: 1.1, anchor: 'pelvis',
  },
  {
    id: 'mountain-climber', name: 'Альпинист', place: 'home', muscle: 'cardio', level: 2,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Руки под плечами', 'Колено к груди', 'Быстрый темп'],
    frames: [
      { ...HIGH_PLANK, legL: [72, 5, 105], legR: [0, 3, 0], hold: 0.05 },
      { ...HIGH_PLANK, legR: [72, 5, 105], legL: [0, 3, 0], hold: 0.05 },
    ], tempo: 0.3, anchor: 'hands',
  },
  {
    id: 'burpee', name: 'Бёрпи', place: 'home', muscle: 'cardio', level: 3,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Присед — руки на пол', 'Прыжок в планку', 'Выпрыгивание вверх'],
    frames: [
      { ...STAND, hold: 0.1 },
      { bend: 62, legs: [118, 10, 132], arms: [62, 10, 0], hold: 0.05 },
      { ...HIGH_PLANK, hold: 0.1 },
      { bend: 62, legs: [118, 10, 132], arms: [62, 10, 0], hold: 0.05 },
      { lift: 0.25, ankle: 35, arms: [172, 15, 0], hold: 0.05 },
    ], tempo: 0.45, anchor: 'hands',
  },
  {
    id: 'jumping-jack', name: 'Прыжки «звёздочка»', place: 'home', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Мягко на носки', 'Руки над головой', 'Ровный ритм'],
    frames: [{ arms: [0, 10, 0], legs: [0, 3, 0], hold: 0.05 }, { lift: 0.06, ankle: 20, arms: [0, 168, 0], legs: [0, 17, 0], hold: 0.05 }],
    tempo: 0.33, view: 'front',
  },
  {
    id: 'high-knees', name: 'Бег с высоким коленом', place: 'home', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 30 }, rest: 30,
    cues: ['Колени до пояса', 'Работайте руками', 'На носках'],
    frames: [
      { lift: 0.04, ankle: 25, legL: [90, 5, 100], legR: [0, 4, 5], armR: [60, 8, 85], armL: [-30, 8, 85], hold: 0.02 },
      { lift: 0.04, ankle: 25, legR: [90, 5, 100], legL: [0, 4, 5], armL: [60, 8, 85], armR: [-30, 8, 85], hold: 0.02 },
    ], tempo: 0.28,
  },
  {
    id: 'chair-dips', name: 'Обратные отжимания от стула', place: 'home', muscle: 'arms', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Спина близко к стулу', 'Локти назад', 'Опускайтесь до 90°'],
    frames: [{ legs: [80, 6, 80], arms: [-28, 8, 0] }, { legs: [96, 6, 96], arms: [-72, 10, 72] }],
    tempo: 1, anchor: 'hang', hangHeight: 0.5, gear: ['bench'], benchAt: 'handL', benchHeight: 0.47, benchLength: 0.4, benchShift: -0.16,
  },
  {
    id: 'superman', name: 'Супермен', place: 'home', muscle: 'back', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 40,
    cues: ['Лёжа на животе', 'Руки и ноги вверх', 'Задержка 1 секунда'],
    frames: [{ pitch: 90, arms: [172, 15, 0], legs: [0, 6, 0] }, { pitch: 90, bend: -16, arms: [192, 18, 0], legs: [-18, 6, 0], hold: 0.6 }],
    tempo: 0.9, anchor: 'pelvis',
  },
  {
    id: 'wall-sit', name: 'Стульчик у стены', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, time: 30 }, rest: 40,
    cues: ['Спина на стене', 'Колени 90°', 'Дышите ровно'],
    frames: [{ legs: [90, 8, 90], arms: [0, 10, 0] }], gear: ['wall'],
  },
  {
    id: 'calf-raise', name: 'Подъём на носки', place: 'home', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 20 }, rest: 30,
    cues: ['Встаньте ровно', 'Поднимитесь на носки', 'Плавно вниз'],
    frames: [STAND, { ankle: 50, hold: 0.4 }], tempo: 0.7,
  },
  {
    id: 'jump-squat', name: 'Прыжки из приседа', place: 'home', muscle: 'legs', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Глубокий присед', 'Мощный прыжок', 'Мягкое приземление'],
    frames: [{ ...SQUAT, hold: 0.15 }, { lift: 0.3, ankle: 40, arms: [10, 20, 0], hold: 0.05 }], tempo: 0.45,
  },
  {
    id: 'donkey-kick', name: 'Мах ногой назад', place: 'home', muscle: 'glutes', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 40,
    cues: ['На четвереньках', 'Пятка в потолок', 'Спина ровная'],
    frames: [
      { pitch: 90, arms: [90, 8, 0], legs: [90, 5, 90] },
      { pitch: 90, arms: [90, 8, 0], legR: [90, 5, 90], legL: [-12, 5, 85], hold: 0.4 },
    ], tempo: 0.8, anchor: 'hands',
  },
  {
    id: 'side-lunge', name: 'Боковые выпады', place: 'home', muscle: 'legs', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 45,
    cues: ['Широкий шаг в сторону', 'Таз назад', 'Вторая нога прямая'],
    frames: [{ legs: [0, 22, 0] }, { bend: 25, legR: [75, 24, 110], legL: [0, 40, 0], arms: [110, 0, 0] }], tempo: 1, view: 'front', anchor: 'feet',
  },
  {
    id: 'russian-twist', name: 'Русские скручивания', place: 'home', muscle: 'core', level: 2,
    dose: { sets: 3, reps: 20 }, rest: 40,
    cues: ['Спина ровная', 'Ноги согнуты', 'Поворот корпусом'],
    frames: [
      { pitch: -40, legs: [95, 8, 95], twist: 35, arms: [65, 0, 70] },
      { pitch: -40, legs: [95, 8, 95], twist: -35, arms: [65, 0, 70] },
    ], tempo: 0.6, view: 55, anchor: 'pelvis',
  },

  // ---------------------------------------------------------------- зал
  {
    id: 'barbell-squat', name: 'Приседания со штангой', place: 'gym', muscle: 'legs', level: 2,
    dose: { sets: 4, reps: 8 }, rest: 90,
    cues: ['Штанга на трапеции', 'Бёдра параллельно полу', 'Встаём через пятки'],
    frames: [{ arms: [-20, 75, 115] }, { bend: 40, legs: [100, 12, 118], arms: [-20, 75, 115] }], tempo: 1.1, gear: ['barbell'], barAt: 'neck',
  },
  {
    id: 'deadlift', name: 'Становая тяга', place: 'gym', muscle: 'back', level: 3,
    dose: { sets: 4, reps: 6 }, rest: 120,
    cues: ['Гриф у голеней', 'Спина прямая', 'Встаём бёдрами вперёд'],
    frames: [{ bend: 62, legs: [62, 8, 72], arms: [62, 8, 0] }, { arms: [0, 8, 0], hold: 0.4 }], tempo: 1.2, gear: ['barbell'],
  },
  {
    id: 'bench-press', name: 'Жим лёжа', place: 'gym', muscle: 'chest', level: 2,
    dose: { sets: 4, reps: 8 }, rest: 90,
    cues: ['Лопатки сведены', 'Гриф к низу груди', 'Ноги упираются в пол'],
    frames: [{ pitch: -90, legs: [-12, 14, 88], arms: [90, 12, 0] }, { pitch: -90, legs: [-12, 14, 88], arms: [40, 55, 92] }],
    tempo: 1, gear: ['bench', 'barbell'], benchAt: 'pelvis', benchLength: 1.15, benchShift: -0.3,
  },
  {
    id: 'db-press', name: 'Жим гантелей стоя', place: 'gym', muscle: 'shoulders', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 75,
    cues: ['Пресс напряжён', 'Гантели над головой', 'Опускайте до ушей'],
    frames: [{ arms: [0, 88, 95, 90] }, { arms: [0, 168, 5, 90] }], tempo: 1, view: 'front', gear: ['dumbbell'],
  },
  {
    id: 'barbell-row', name: 'Тяга штанги в наклоне', place: 'gym', muscle: 'back', level: 2,
    dose: { sets: 4, reps: 10 }, rest: 75,
    cues: ['Наклон 45°', 'Гриф к поясу', 'Локти назад'],
    frames: [{ bend: 55, legs: [28, 8, 30], arms: [55, 8, 0] }, { bend: 55, legs: [28, 8, 30], arms: [-5, 14, 100] }], tempo: 0.9, gear: ['barbell'],
  },
  {
    id: 'pullup', name: 'Подтягивания', place: 'gym', muscle: 'back', level: 3,
    dose: { sets: 3, reps: 6 }, rest: 90,
    cues: ['Хват шире плеч', 'Подбородок над перекладиной', 'Опускайтесь полностью'],
    frames: [{ arms: [0, 160, 0], legs: [8, 4, 35] }, { arms: [0, 95, 130, 90], legs: [8, 4, 35], hold: 0.3 }],
    tempo: 1, view: 'front', anchor: 'hang', gear: ['pullbar'],
  },
  {
    id: 'biceps-curl', name: 'Сгибание рук с гантелями', place: 'gym', muscle: 'arms', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Локти прижаты', 'Без раскачки', 'Медленно вниз'],
    frames: [{ arms: [0, 8, 5] }, { arms: [8, 8, 140], hold: 0.3 }], tempo: 0.9, gear: ['dumbbell'],
  },
  {
    id: 'triceps-extension', name: 'Французский жим гантели', place: 'gym', muscle: 'arms', level: 2,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Локти смотрят вверх', 'Гантель за голову', 'Разгибайте до конца'],
    frames: [{ arms: [172, 8, 145] }, { arms: [172, 8, 5] }], tempo: 0.9, gear: ['dumbbell'],
  },
  {
    id: 'lateral-raise', name: 'Махи гантелями в стороны', place: 'gym', muscle: 'shoulders', level: 1,
    dose: { sets: 3, reps: 15 }, rest: 45,
    cues: ['Локти чуть согнуты', 'До уровня плеч', 'Без рывков'],
    frames: [{ arms: [0, 12, 10] }, { arms: [0, 85, 10] }], tempo: 0.9, view: 'front', gear: ['dumbbell'],
  },
  {
    id: 'romanian-deadlift', name: 'Румынская тяга', place: 'gym', muscle: 'glutes', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 75,
    cues: ['Таз назад', 'Ноги почти прямые', 'Гриф скользит по бёдрам'],
    frames: [{ arms: [0, 8, 0] }, { bend: 75, legs: [12, 8, 15], arms: [75, 8, 0] }], tempo: 1.1, gear: ['barbell'],
  },
  {
    id: 'goblet-squat', name: 'Гоблет-присед', place: 'gym', muscle: 'legs', level: 1,
    dose: { sets: 3, reps: 12 }, rest: 60,
    cues: ['Гантель у груди', 'Локти между коленями', 'Спина прямая'],
    frames: [{ arms: [25, 14, 135] }, { bend: 30, legs: [105, 14, 122], arms: [55, 14, 125] }], tempo: 1, gear: ['dumbbell'],
  },
  {
    id: 'db-lunge', name: 'Выпады с гантелями', place: 'gym', muscle: 'glutes', level: 2,
    dose: { sets: 3, reps: 10 }, rest: 60,
    cues: ['Гантели в опущенных руках', 'Шаг вперёд', 'Колено над стопой'],
    frames: [STAND, { toes: true, legL: [88, 4, 92], legR: [-22, 4, 105], arms: [0, 8, 0] }], tempo: 1, gear: ['dumbbell'],
  },

  // ---------------------------------------------------------------- бокс и ОФП
  {
    id: 'shadow-boxing', name: 'Бой с тенью', place: 'box', muscle: 'box', level: 1,
    dose: { sets: 3, time: 120 }, rest: 60,
    cues: ['Руки у подбородка', 'Джеб — кросс', 'Двигайтесь на ногах'],
    frames: [
      { ...GUARD, hold: 0.15 },
      { ...GUARD, twist: 25, armL: [88, 10, 0], hold: 0.05 },
      { ...GUARD, hold: 0.1 },
      { ...GUARD, twist: -20, armR: [88, 5, 0], hold: 0.05 },
    ], tempo: 0.22,
  },
  {
    id: 'jump-rope', name: 'Скакалка', place: 'box', muscle: 'cardio', level: 1,
    dose: { sets: 3, time: 60 }, rest: 45,
    cues: ['Прыжок на носках', 'Кисти крутят', 'Локти у корпуса'],
    frames: [{ arms: [12, 28, 55], ankle: 15, hold: 0.02 }, { arms: [12, 28, 55], lift: 0.07, ankle: 40, hold: 0.02 }], tempo: 0.22, view: 'front',
  },
  {
    id: 'slip-squat', name: 'Нырки под руку', place: 'box', muscle: 'box', level: 2,
    dose: { sets: 3, time: 45 }, rest: 45,
    cues: ['Руки в защите', 'Присед с уклоном', 'Взгляд вперёд'],
    frames: [
      { ...GUARD, hold: 0.1 },
      { ...GUARD, bend: 22, twist: 30, legL: [55, 8, 70], legR: [20, 8, 70] },
      { ...GUARD, hold: 0.1 },
      { ...GUARD, bend: 22, twist: -15, legL: [55, 8, 70], legR: [20, 8, 70] },
    ], tempo: 0.45,
  },
  {
    id: 'box-burpee', name: 'Бёрпи с ударами', place: 'box', muscle: 'cardio', level: 3,
    dose: { sets: 3, reps: 8 }, rest: 60,
    cues: ['Бёрпи', 'Встали — два удара', 'Без пауз'],
    frames: [
      { bend: 62, legs: [118, 10, 132], arms: [62, 10, 0], hold: 0.05 },
      { ...HIGH_PLANK, hold: 0.1 },
      { bend: 62, legs: [118, 10, 132], arms: [62, 10, 0], hold: 0.05 },
      { ...GUARD, twist: 25, armL: [88, 10, 0], hold: 0.05 },
      { ...GUARD, twist: -20, armR: [88, 5, 0], hold: 0.05 },
    ], tempo: 0.4, anchor: 'hands',
  },
  {
    id: 'box-plank-punch', name: 'Планка с ударом', place: 'box', muscle: 'core', level: 2,
    dose: { sets: 3, time: 30 }, rest: 40,
    cues: ['Высокая планка', 'Удар вперёд', 'Таз не качается'],
    frames: [
      { ...HIGH_PLANK, hold: 0.1 },
      { ...HIGH_PLANK, armL: [176, 10, 0], hold: 0.1 },
      { ...HIGH_PLANK, hold: 0.1 },
      { ...HIGH_PLANK, armR: [176, 10, 0], hold: 0.1 },
    ], tempo: 0.35, anchor: 'feet',
  },

  // ---------------------------------------------------------------- растяжка
  {
    id: 'forward-fold', name: 'Наклон к ногам', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 1, time: 30 }, rest: 10,
    cues: ['Ноги прямые', 'Тянитесь к полу', 'Дышите спокойно'],
    frames: [STAND, { bend: 105, arms: [105, 8, 0], hold: 1.5 }], tempo: 1.6,
  },
  {
    id: 'quad-stretch', name: 'Растяжка бедра стоя', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 2, time: 30 }, rest: 10,
    cues: ['Пятка к ягодице', 'Колени рядом', 'Корпус ровно'],
    frames: [{ legL: [-8, 3, 150], armL: [-35, 10, 20], armR: [0, 30, 0] }],
  },
  {
    id: 'deep-lunge', name: 'Глубокий выпад', place: 'home', muscle: 'stretch', level: 1,
    dose: { sets: 2, time: 30 }, rest: 10,
    cues: ['Колено сзади на полу', 'Таз вниз', 'Грудь вперёд'],
    frames: [{ toes: true, legL: [95, 4, 100], legR: [-45, 4, 75], arms: [175, 12, 0] }],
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
