/**
 * Exercise animations for the 3D coach. Each motion = keyframe poses (see rig.js for the parameters).
 * No three.js here: this file is imported by plan lists just to know if an exercise has a 3D demo.
 */

export const CATEGORIES = [
  ['legs', 'Ноги и ягодицы'],
  ['chest', 'Грудь'],
  ['back', 'Спина'],
  ['shoulders', 'Плечи'],
  ['arms', 'Руки'],
  ['core', 'Пресс и кор'],
  ['cardio', 'Кардио'],
  ['boxing', 'Бокс'],
  ['stretch', 'Разминка и растяжка'],
]

/** swap L/R keys and mirror the sideways values — for alternating moves */
export function mirror(k) {
  const o = {}
  for (const [key, v] of Object.entries(k)) {
    const last = key.at(-1)
    if ((last === 'L' || last === 'R') && /^(sh|shAz|shTw|elbow|hip|hipAz|hipTw|knee|ankle)[LR]$/.test(key)) o[key.slice(0, -1) + (last === 'L' ? 'R' : 'L')] = v
    else if (['twist', 'lean', 'roll', 'spin', 'yaw', 'x', 'turn'].includes(key)) o[key] = -v
    else o[key] = v
  }
  return o
}

const STAND_VIEW = { yaw: 35, elev: 10, dist: 4.1, y: 0.9 }
const FLOOR_VIEW = { yaw: 62, elev: 20, dist: 3.9, y: 0.35 }
const HANDS_HIPS = { sh: 38, shAz: 95, elbow: -85 }
const GUARD = { sh: 38, shAz: 22, elbow: 135, nod: 6 }
const STANCE = { yaw: 25, hipL: 18, hipAzL: 25, kneeL: 22, ankleL: 4, hipR: -14, hipAzR: -30, kneeR: 24, ankleR: 10 }
const LYING = { pitch: -90 }
const HINGE = (p, knee = 20) => ({ pitch: p, hip: p - 5, knee, ankle: -(5 + knee) })

export const MOTIONS = {
  // ---------------------------------------------------------------- legs
  squat: {
    title: 'Приседания', cat: 'legs', muscles: 'Квадрицепсы, ягодицы, кор', dur: 2.6,
    keys: [{ sh: 15, shAz: 30, elbow: 10 }, { hip: 98, knee: 115, ankle: -17, bend: 32, sh: 85, shAz: 8, elbow: 0, d: 1 }],
    cues: ['Стопы на ширине плеч, носки чуть врозь', 'Таз назад, колени смотрят туда же, куда носки', 'Пятки не отрываются от пола, спина прямая'],
    variants: [[/гоблет|goblet|гантел/, 'goblet_squat'], [/штанг|barbell/, 'barbell_squat']],
  },
  goblet_squat: {
    title: 'Гоблет-присед', cat: 'legs', muscles: 'Квадрицепсы, ягодицы', dur: 2.8, props: ['dumbbell'],
    keys: [{ sh: 28, shAz: -18, elbow: 128 }, { hip: 98, knee: 118, ankle: -20, bend: 25, sh: 40, shAz: -18, elbow: 125 }],
    cues: ['Гантель вертикально у груди, локти вниз', 'Опускайтесь между коленями, грудь раскрыта', 'Вставайте, толкаясь всей стопой'],
  },
  barbell_squat: {
    title: 'Приседания со штангой', cat: 'legs', muscles: 'Квадрицепсы, ягодицы, спина', dur: 3, props: ['barbell'],
    keys: [{ sh: 62, shAz: 150, elbow: 125 }, { hip: 98, knee: 112, ankle: -14, bend: 38, sh: 62, shAz: 150, elbow: 125 }],
    cues: ['Штанга на трапециях, не на шее', 'Взгляд вперёд, спина нейтральная', 'Бёдра до параллели с полом, колени не заваливаются внутрь'],
  },
  jump_squat: {
    title: 'Выпрыгивания из приседа', cat: 'legs', muscles: 'Ноги, ягодицы, взрывная сила', dur: 1.6,
    keys: [
      { sh: -15, shAz: 0, elbow: 10, d: 1 },
      { hip: 92, knee: 110, ankle: -18, bend: 30, sh: -35, shAz: 0, elbow: 10, d: 0.7 },
      { lift: 0.3, sh: 130, shAz: 10, elbow: 10, knee: 5, ankle: 35, d: 0.6 },
    ],
    cues: ['Глубокий присед, руки назад', 'Мощный прыжок вверх с махом руками', 'Мягкое приземление на носки и сразу в присед'],
  },
  lunge: {
    title: 'Выпады назад', cat: 'legs', muscles: 'Ягодицы, квадрицепсы', dur: 4,
    keys: [
      { ...HANDS_HIPS },
      { ...HANDS_HIPS, hipL: 82, kneeL: 88, ankleL: -6, hipR: -18, kneeR: 72, ankleR: 25, bend: 4 },
      { ...HANDS_HIPS },
      mirror({ ...HANDS_HIPS, hipL: 82, kneeL: 88, ankleL: -6, hipR: -18, kneeR: 72, ankleR: 25, bend: 4 }),
    ],
    cues: ['Шаг назад, корпус вертикально', 'Оба колена сгибаются под ~90°', 'Возвращайтесь, толкаясь пяткой передней ноги'],
    variants: [[/гантел/, { props: ['dumbbells'], arms: { sh: 4, shAz: 90, elbow: 4 } }]],
  },
  glute_bridge: {
    title: 'Ягодичный мост', cat: 'legs', muscles: 'Ягодицы, задняя поверхность бедра', dur: 2.4, view: FLOOR_VIEW, mat: true,
    balance: { a: 'back', b: 'feet', axis: 'pitch', range: [-135, -80] },
    keys: [{ ...LYING, hip: 50, knee: 118, ankle: 12, sh: -12, shAz: 0, elbow: 0 }, { ...LYING, hip: -2, knee: 92, ankle: 12, sh: -12, shAz: 0, elbow: 0 }],
    cues: ['Стопы ближе к тазу, руки вдоль тела', 'Поднимите таз до прямой линии плечи–колени', 'Сожмите ягодицы вверху на 1–2 секунды'],
  },
  rdl: {
    title: 'Румынская тяга', cat: 'legs', muscles: 'Задняя поверхность бедра, ягодицы, поясница', dur: 3.2, props: ['dumbbells'],
    keys: [{ sh: 4, shAz: 0, elbow: 2 }, { ...HINGE(72, 18), sh: 72, shAz: 4, elbow: 2, nod: -25 }],
    cues: ['Колени слегка согнуты и почти не двигаются', 'Таз уходит назад, спина прямая', 'Вес скользит вдоль ног до середины голени'],
    variants: [[/штанг|barbell|станов/, { props: ['barbell'] }]],
  },
  calf_raise: {
    title: 'Подъёмы на носки', cat: 'legs', muscles: 'Икры', dur: 1.8,
    keys: [{ ...HANDS_HIPS, knee: 0 }, { ...HANDS_HIPS, knee: 0, ankle: 38 }],
    cues: ['Поднимайтесь на носки как можно выше', 'Задержитесь вверху на секунду', 'Медленно опускайте пятки'],
    variants: [[/гантел/, { props: ['dumbbells'], arms: { sh: 4, shAz: 90, elbow: 4 } }]],
  },
  leg_ext: {
    title: 'Разгибание ног сидя', cat: 'legs', muscles: 'Квадрицепсы', dur: 2.4, props: ['bench'], bench: { z: -0.3 },
    ground: { y: 0.45, by: ['butt'] },
    keys: [{ hip: 88, knee: 88, ankle: -10, sh: 12, shAz: 40, elbow: 10 }, { hip: 88, knee: 4, ankle: -10, sh: 12, shAz: 40, elbow: 10 }],
    cues: ['Спина прижата, руки держатся за сиденье', 'Выпрямите ноги до конца', 'Опускайте медленно, без рывков'],
  },
  leg_curl: {
    title: 'Сгибание ног лёжа', cat: 'legs', muscles: 'Задняя поверхность бедра', dur: 2.4, view: FLOOR_VIEW, mat: true,
    keys: [{ pitch: 90, sh: 150, shAz: 30, elbow: 60, nod: -10 }, { pitch: 90, sh: 150, shAz: 30, elbow: 60, knee: 115, nod: -10 }],
    cues: ['Таз прижат к опоре', 'Сгибайте ноги, подтягивая пятки к ягодицам', 'Опускайте медленно'],
  },

  // ---------------------------------------------------------------- chest
  pushup: {
    title: 'Отжимания', cat: 'chest', muscles: 'Грудь, трицепс, передняя дельта', dur: 2.2, view: { ...FLOOR_VIEW, yaw: 75 }, mat: true,
    balance: { a: 'hands', b: 'toes', axis: 'pitch', range: [40, 100] },
    keys: [{ sh: 88, shAz: 14, elbow: 0, knee: 0, ankle: 20 }, { sh: -12, shAz: 14, elbow: 112, knee: 0, ankle: 20 }],
    cues: ['Тело — прямая линия от головы до пяток', 'Локти под углом ~45° к корпусу', 'Грудь почти касается пола'],
  },
  pike_pushup: {
    title: 'Отжимания «пайк»', cat: 'shoulders', muscles: 'Плечи, трицепс', dur: 2.4, view: { ...FLOOR_VIEW, yaw: 80, y: 0.5 }, mat: true,
    balance: { a: 'hands', b: 'toes', axis: 'pitch', range: [95, 170] },
    keys: [{ hip: 92, knee: 0, ankle: 15, sh: 140, shAz: 10, elbow: 0 }, { hip: 92, knee: 0, ankle: 15, sh: 95, shAz: 10, elbow: 95, nod: -20 }],
    cues: ['Таз высоко — тело в форме перевёрнутой «V»', 'Опускайте голову между ладонями', 'Выжимайте себя вверх плечами'],
  },
  bench_press: {
    title: 'Жим гантелей лёжа', cat: 'chest', muscles: 'Грудь, трицепс', dur: 2.6, props: ['dumbbells', 'bench'], bench: { z: -0.38 },
    view: { yaw: 70, elev: 22, dist: 3.8, y: 0.6 }, ground: { y: 0.45, by: ['back'] },
    keys: [{ ...LYING, hip: -18, knee: 72, sh: -88, shAz: 170, elbow: 0 }, { ...LYING, hip: -18, knee: 72, sh: 42, shAz: 165, elbow: 132 }],
    cues: ['Лопатки сведены, ноги упираются в пол', 'Опускайте вес к середине груди', 'Выжимайте вверх, не блокируя локти резко'],
    variants: [[/штанг|barbell/, { props: ['barbell', 'bench'], title: 'Жим штанги лёжа' }]],
  },
  fly: {
    title: 'Разводка гантелей лёжа', cat: 'chest', muscles: 'Грудь', dur: 2.8, props: ['dumbbells', 'bench'], bench: { z: -0.38 },
    view: { yaw: 25, elev: 30, dist: 3.8, y: 0.6 }, ground: { y: 0.45, by: ['back'] },
    keys: [{ ...LYING, hip: -18, knee: 72, sh: 88, shAz: 0, elbow: 15 }, { ...LYING, hip: -18, knee: 72, sh: 85, shAz: 98, elbow: 25 }],
    cues: ['Локти слегка согнуты и не меняют угол', 'Разводите руки по дуге до растяжения груди', 'Сводите, будто обнимаете дерево'],
  },
  dips: {
    title: 'Обратные отжимания', cat: 'arms', muscles: 'Трицепс, грудь', dur: 2.4, props: ['bench'], bench: { z: -0.4, yaw: 90, len: 0.9 },
    ground: { y: 0.45, by: ['hands'] }, view: { ...STAND_VIEW, yaw: 70, y: 0.6 },
    keys: [{ hip: 78, knee: 55, ankle: -10, sh: -40, shAz: 8, elbow: 0 }, { hip: 92, knee: 72, ankle: -10, sh: -78, shAz: 8, elbow: 78 }],
    cues: ['Ладони на опоре сзади, пальцы вперёд', 'Опускайтесь до угла 90° в локтях', 'Плечи не поднимаются к ушам'],
  },

  // ---------------------------------------------------------------- shoulders
  ohp: {
    title: 'Жим гантелей вверх', cat: 'shoulders', muscles: 'Дельты, трицепс', dur: 2.4, props: ['dumbbells'],
    keys: [{ sh: 88, shAz: 78, elbow: 92 }, { sh: 172, shAz: 78, elbow: 4 }],
    cues: ['Гантели на уровне ушей, локти под кистями', 'Выжимайте вверх, не прогибая поясницу', 'Опускайте под контролем'],
    variants: [[/сид|seated/, 'ohp_seated'], [/штанг|армейск|military/, 'barbell_press']],
  },
  ohp_seated: {
    title: 'Жим гантелей сидя', cat: 'shoulders', muscles: 'Дельты, трицепс', dur: 2.4, props: ['dumbbells', 'bench'], bench: { z: -0.3 },
    ground: { y: 0.45, by: ['butt'] },
    keys: [{ hip: 85, knee: 80, ankle: -8, sh: 88, shAz: 78, elbow: 92 }, { hip: 85, knee: 80, ankle: -8, sh: 172, shAz: 78, elbow: 4 }],
    cues: ['Спина прижата, стопы на полу', 'Гантели вверх по дуге', 'Не бейте гантелями друг о друга'],
  },
  barbell_press: {
    title: 'Жим штанги стоя', cat: 'shoulders', muscles: 'Дельты, трицепс, кор', dur: 2.6, props: ['barbell'],
    keys: [{ sh: 52, shAz: 14, elbow: 128 }, { sh: 172, shAz: 14, elbow: 4 }],
    cues: ['Штанга у ключиц, локти чуть впереди', 'Голова уходит назад, штанга — по прямой вверх', 'Ягодицы и пресс напряжены'],
  },
  arnold: {
    title: 'Жим Арнольда', cat: 'shoulders', muscles: 'Все пучки дельт', dur: 3, props: ['dumbbells'],
    keys: [{ sh: 55, shAz: 4, elbow: 140 }, { sh: 100, shAz: 60, elbow: 80, d: 0.6 }, { sh: 172, shAz: 78, elbow: 4 }],
    cues: ['Начало: гантели перед лицом, ладони к себе', 'Разворачивайте ладони по ходу жима', 'Вверху — ладони вперёд'],
  },
  lateral_raise: {
    title: 'Махи в стороны', cat: 'shoulders', muscles: 'Средняя дельта', dur: 2.4, props: ['dumbbells'],
    keys: [{ sh: 12, shAz: 90, elbow: 12 }, { sh: 88, shAz: 88, elbow: 16 }],
    cues: ['Локти чуть согнуты', 'Поднимайте до уровня плеч, не выше', 'Не раскачивайте корпус'],
  },
  upright_row: {
    title: 'Тяга к подбородку', cat: 'shoulders', muscles: 'Дельты, трапеции', dur: 2.4, props: ['dumbbells'],
    keys: [{ sh: 8, shAz: 15, elbow: 6 }, { sh: 92, shAz: 72, elbow: 118 }],
    cues: ['Тяните локтями вверх и в стороны', 'Локти выше кистей', 'Вес идёт близко к телу'],
    variants: [[/штанг/, { props: ['barbell'] }]],
  },
  shrug: {
    title: 'Шраги', cat: 'shoulders', muscles: 'Трапеции', dur: 1.8, props: ['dumbbells'],
    keys: [{ sh: 3, shAz: 90, elbow: 2 }, { sh: 3, shAz: 90, elbow: 2, shrug: 1 }],
    cues: ['Руки прямые', 'Поднимайте плечи к ушам', 'Без вращения плечами'],
    variants: [[/штанг/, { props: ['barbell'], arms: { sh: 4, shAz: 20, elbow: 2 } }]],
  },
  reverse_fly: {
    title: 'Разведение в наклоне', cat: 'shoulders', muscles: 'Задняя дельта, верх спины', dur: 2.6, props: ['dumbbells'],
    keys: [{ ...HINGE(68, 22), sh: 68, shAz: 2, elbow: 12, nod: -20 }, { ...HINGE(68, 22), sh: 80, shAz: 88, elbow: 16, nod: -20 }],
    cues: ['Наклон почти параллельно полу, спина прямая', 'Разводите руки в стороны до уровня спины', 'Сводите лопатки вверху'],
  },

  // ---------------------------------------------------------------- arms
  curl: {
    title: 'Подъём на бицепс', cat: 'arms', muscles: 'Бицепс', dur: 2.4, props: ['dumbbells'],
    keys: [{ sh: 6, shAz: 8, elbow: 6 }, { sh: 14, shAz: 8, elbow: 140 }],
    cues: ['Локти прижаты к корпусу', 'Поднимайте без раскачки', 'Медленно опускайте до конца'],
    variants: [[/молот|hammer/, { props: ['dumbbells_neutral'], title: 'Молотки' }], [/штанг|barbell/, { props: ['barbell'], title: 'Подъём штанги на бицепс' }], [/рюкзак|полотенц|запяст|изометр/, { props: [] }]],
  },
  triceps: {
    title: 'Французский жим', cat: 'arms', muscles: 'Трицепс', dur: 2.6, props: ['dumbbells'],
    keys: [{ sh: 172, shAz: 6, elbow: 140 }, { sh: 172, shAz: 6, elbow: 6 }],
    cues: ['Локти смотрят вперёд и не расходятся', 'Опускайте вес за голову', 'Разгибайте руки полностью'],
  },
  pushdown: {
    title: 'Разгибание рук вниз', cat: 'arms', muscles: 'Трицепс', dur: 2.2,
    keys: [{ sh: 10, shAz: 6, elbow: 100, bend: 10 }, { sh: 6, shAz: 6, elbow: 4, bend: 10 }],
    cues: ['Локти прижаты и неподвижны', 'Разгибайте руки до конца', 'Корпус чуть наклонён вперёд'],
  },

  // ---------------------------------------------------------------- back
  row: {
    title: 'Тяга в наклоне', cat: 'back', muscles: 'Широчайшие, ромбовидные, бицепс', dur: 2.4, props: ['dumbbells'],
    keys: [{ ...HINGE(55, 25), sh: 55, shAz: 4, elbow: 2, nod: -15 }, { ...HINGE(55, 25), sh: -30, shAz: 6, elbow: 95, nod: -15 }],
    cues: ['Наклон 45°, спина прямая', 'Тяните локти назад к поясу', 'Сведите лопатки в верхней точке'],
    variants: [[/штанг/, { props: ['barbell'] }], [/полотенц|австрал|резин|блок|гребн|rowing/, { props: [] }]],
  },
  pullover: {
    title: 'Пуловер с гантелью', cat: 'back', muscles: 'Широчайшие, грудь', dur: 3, props: ['dumbbells', 'bench'], bench: { z: -0.38 },
    view: { yaw: 70, elev: 22, dist: 3.8, y: 0.6 }, ground: { y: 0.45, by: ['back'] },
    keys: [{ ...LYING, hip: -18, knee: 72, sh: 88, shAz: -6, elbow: 15 }, { ...LYING, hip: -18, knee: 72, sh: 168, shAz: -6, elbow: 22 }],
    cues: ['Руки чуть согнуты', 'Опускайте вес за голову по дуге', 'Возвращайте до уровня груди'],
  },
  pullup: {
    title: 'Подтягивания', cat: 'back', muscles: 'Широчайшие, бицепс', dur: 2.6, props: ['bar'], ground: 'hang', view: { yaw: 30, elev: 4, dist: 4.8, y: 1.3 },
    keys: [{ sh: 170, shAz: 72, elbow: 3, hip: 12, knee: 35 }, { sh: 78, shAz: 82, elbow: 112, hip: 12, knee: 35, bend: -10, nod: -10 }],
    cues: ['Хват чуть шире плеч', 'Тянитесь грудью к перекладине', 'Опускайтесь до прямых рук без рывков'],
  },
  hanging_leg_raise: {
    title: 'Подъёмы ног в висе', cat: 'core', muscles: 'Пресс, сгибатели бедра', dur: 2.6, props: ['bar'], ground: 'hang', view: { yaw: 70, elev: 4, dist: 4.8, y: 1.3 },
    keys: [{ sh: 170, shAz: 72, elbow: 3, hip: 4, knee: 4 }, { sh: 170, shAz: 72, elbow: 3, hip: 98, knee: 8 }],
    cues: ['Не раскачивайтесь', 'Поднимайте ноги до параллели с полом', 'Опускайте медленно'],
  },
  superman: {
    title: 'Супермен', cat: 'back', muscles: 'Разгибатели спины, ягодицы', dur: 2.6, view: FLOOR_VIEW, mat: true,
    keys: [{ pitch: 90, sh: 176, shAz: 6, elbow: 2, ankle: 30 }, { pitch: 90, sh: 196, shAz: 6, elbow: 2, hip: -16, bend: -16, nod: -12, ankle: 30 }],
    cues: ['Лёжа на животе, руки вытянуты вперёд', 'Одновременно поднимите руки, грудь и ноги', 'Задержитесь на 2 секунды'],
  },

  // ---------------------------------------------------------------- core
  plank: {
    title: 'Планка', cat: 'core', muscles: 'Пресс, кор, плечи', dur: 3.2, view: { ...FLOOR_VIEW, yaw: 78 }, mat: true, ease: 'sine',
    balance: { a: 'elbows', b: 'toes', axis: 'pitch', range: [50, 100] },
    keys: [{ sh: 88, shAz: 10, elbow: 92, ankle: 15, knee: 0 }, { sh: 88, shAz: 10, elbow: 92, ankle: 15, knee: 0, bend: 4, nod: 6 }],
    cues: ['Локти под плечами', 'Тело — прямая линия, таз не провисает', 'Дышите ровно, пресс напряжён'],
  },
  side_plank: {
    title: 'Боковая планка', cat: 'core', muscles: 'Косые мышцы живота', dur: 3.2, view: { yaw: 0, elev: 12, dist: 3.9, y: 0.4 }, mat: true, ease: 'sine',
    balance: { a: 'elbows', b: 'feet', axis: 'roll', range: [45, 100] },
    keys: [
      { shR: 88, shAzR: 90, shTwR: -90, elbowR: 90, shL: 160, shAzL: 90, elbowL: 4, knee: 0 },
      { shR: 88, shAzR: 90, shTwR: -90, elbowR: 90, shL: 160, shAzL: 90, elbowL: 4, knee: 0, lean: 6 },
    ],
    cues: ['Локоть под плечом, стопы друг на друге', 'Поднимите таз в прямую линию', 'Не заваливайтесь вперёд'],
  },
  crunch: {
    title: 'Скручивания', cat: 'core', muscles: 'Прямая мышца живота', dur: 2.2, view: FLOOR_VIEW, mat: true,
    keys: [{ ...LYING, hip: 50, knee: 110, ankle: 10, sh: 160, shAz: 70, elbow: 140 }, { ...LYING, hip: 50, knee: 110, ankle: 10, sh: 160, shAz: 70, elbow: 140, bend: 38, nod: 8 }],
    cues: ['Поясница прижата к полу', 'Поднимайте лопатки, выдыхая', 'Не тяните голову руками'],
  },
  leg_raise: {
    title: 'Подъёмы ног лёжа', cat: 'core', muscles: 'Нижний пресс', dur: 2.6, view: FLOOR_VIEW, mat: true,
    keys: [{ ...LYING, hip: 8, knee: 4, sh: -10, shAz: 0, elbow: 0 }, { ...LYING, hip: 88, knee: 4, sh: -10, shAz: 0, elbow: 0 }],
    cues: ['Поясница прижата, руки вдоль тела', 'Поднимайте прямые ноги до вертикали', 'Опускайте медленно, не касаясь пола'],
  },
  russian_twist: {
    title: 'Русские скручивания', cat: 'core', muscles: 'Косые мышцы живота', dur: 1.8, view: { ...FLOOR_VIEW, yaw: 20, y: 0.4 }, mat: true,
    keys: [{ pitch: -38, hip: 80, knee: 72, ankle: 15, sh: 48, shAz: -22, elbow: 70, twist: 42 }, { pitch: -38, hip: 80, knee: 72, ankle: 15, sh: 48, shAz: -22, elbow: 70, twist: -42 }],
    cues: ['Корпус отклонён назад, спина прямая', 'Поворачивайте плечи, а не только руки', 'Ноги можно держать на весу'],
    variants: [[/гантел|блин/, { props: ['dumbbell'] }]],
  },
  dead_bug: {
    title: 'Мёртвый жук', cat: 'core', muscles: 'Глубокие мышцы кора', dur: 3, view: FLOOR_VIEW, mat: true,
    keys: [
      { ...LYING, sh: 88, shAz: 4, elbow: 0, hip: 90, knee: 90 },
      { ...LYING, shL: 168, shR: 88, shAz: 4, elbow: 0, hipL: 90, kneeL: 90, hipR: 15, kneeR: 4 },
      { ...LYING, sh: 88, shAz: 4, elbow: 0, hip: 90, knee: 90 },
      { ...LYING, shR: 168, shL: 88, shAz: 4, elbow: 0, hipR: 90, kneeR: 90, hipL: 15, kneeL: 4 },
    ],
    cues: ['Поясница всё время прижата к полу', 'Противоположные рука и нога уходят вниз', 'Движение медленное, на выдохе'],
  },
  bicycle: {
    title: 'Велосипед лёжа', cat: 'core', muscles: 'Пресс, косые мышцы', dur: 1.8, view: FLOOR_VIEW, mat: true,
    keys: [
      { ...LYING, bend: 30, twist: 32, sh: 160, shAz: 70, elbow: 140, hipL: 95, kneeL: 95, hipR: 22, kneeR: 6 },
      mirror({ ...LYING, bend: 30, twist: 32, sh: 160, shAz: 70, elbow: 140, hipL: 95, kneeL: 95, hipR: 22, kneeR: 6 }),
    ],
    cues: ['Локоть тянется к противоположному колену', 'Лопатки оторваны от пола', 'Темп ровный, без рывков'],
  },

  // ---------------------------------------------------------------- cardio
  high_knees: {
    title: 'Бег на месте с высоким подниманием колен', cat: 'cardio', muscles: 'Ноги, сердце', dur: 0.7, ease: 'sine',
    keys: [
      { hipL: 82, kneeL: 95, ankleL: 25, hipR: 0, kneeR: 6, ankleR: 15, shL: -35, shAzL: 0, shR: 45, shAzR: 0, elbow: 88, lift: 0.05 },
      mirror({ hipL: 82, kneeL: 95, ankleL: 25, hipR: 0, kneeR: 6, ankleR: 15, shL: -35, shAzL: 0, shR: 45, shAzR: 0, elbow: 88, lift: 0.05 }),
    ],
    cues: ['Колени до уровня пояса', 'Приземляйтесь на носки', 'Руки работают как при беге'],
  },
  run: {
    title: 'Бег', cat: 'cardio', muscles: 'Ноги, сердце', dur: 0.7, ease: 'sine',
    keys: [
      { hipL: 50, kneeL: 85, ankleL: 15, hipR: -15, kneeR: 40, ankleR: 25, shL: -30, shAzL: 0, shR: 35, shAzR: 0, elbow: 90, lift: 0.04, bend: 6 },
      mirror({ hipL: 50, kneeL: 85, ankleL: 15, hipR: -15, kneeR: 40, ankleR: 25, shL: -30, shAzL: 0, shR: 35, shAzR: 0, elbow: 90, lift: 0.04, bend: 6 }),
    ],
    cues: ['Корпус чуть наклонён вперёд', 'Шаг короткий и частый', 'Плечи расслаблены'],
  },
  march: {
    title: 'Быстрая ходьба', cat: 'cardio', muscles: 'Ноги, сердце', dur: 1.2, ease: 'sine',
    keys: [
      { hipL: 40, kneeL: 55, ankleL: 10, shL: -22, shAzL: 0, shR: 25, shAzR: 0, elbow: 30 },
      mirror({ hipL: 40, kneeL: 55, ankleL: 10, shL: -22, shAzL: 0, shR: 25, shAzR: 0, elbow: 30 }),
    ],
    cues: ['Спина прямая, взгляд вперёд', 'Активно работайте руками', 'Держите темп, при котором можно говорить'],
  },
  farmer: {
    title: 'Фермерская прогулка', cat: 'cardio', muscles: 'Хват, трапеции, кор', dur: 1.3, ease: 'sine', props: ['dumbbells'],
    keys: [{ hipL: 32, kneeL: 45, ankleL: 8, sh: 4, shAz: 90, elbow: 2 }, mirror({ hipL: 32, kneeL: 45, ankleL: 8, sh: 4, shAz: 90, elbow: 2 })],
    cues: ['Тяжёлый вес в обеих руках', 'Плечи опущены, спина прямая', 'Короткие уверенные шаги'],
  },
  jumping_jack: {
    title: 'Джампинг джек', cat: 'cardio', muscles: 'Всё тело, сердце', dur: 1.1,
    keys: [
      { sh: 10, shAz: 90 },
      { sh: 95, shAz: 90, hip: 9, hipAz: 90, lift: 0.12, ankle: 25 },
      { sh: 172, shAz: 90, elbow: 4, hip: 17, hipAz: 90 },
      { sh: 95, shAz: 90, hip: 9, hipAz: 90, lift: 0.12, ankle: 25 },
    ],
    cues: ['Прыжок: ноги врозь, руки вверх', 'Прыжок: ноги вместе, руки вниз', 'Приземление мягкое, на носки'],
  },
  jump_rope: {
    title: 'Скакалка', cat: 'cardio', muscles: 'Икры, сердце, координация', dur: 0.55, props: ['rope'], ease: 'sine',
    keys: [{ sh: 24, shAz: 72, elbow: 60, knee: 12, ankle: 5 }, { sh: 24, shAz: 72, elbow: 60, knee: 5, ankle: 30, lift: 0.08 }],
    cues: ['Прыжки невысокие, на носках', 'Вращайте скакалку кистями, локти у корпуса', 'Дыхание ровное'],
  },
  mountain_climber: {
    title: 'Скалолаз', cat: 'cardio', muscles: 'Пресс, плечи, сердце', dur: 0.8, view: { ...FLOOR_VIEW, yaw: 75 }, mat: true,
    balance: { a: 'hands', b: 'toes', axis: 'pitch', range: [40, 100] },
    keys: [
      { sh: 88, shAz: 12, elbow: 0, hipL: 95, kneeL: 112, ankleL: 30, hipR: 0, kneeR: 0, ankleR: 25 },
      mirror({ sh: 88, shAz: 12, elbow: 0, hipL: 95, kneeL: 112, ankleL: 30, hipR: 0, kneeR: 0, ankleR: 25 }),
    ],
    cues: ['Упор лёжа, плечи над кистями', 'Поочерёдно подтягивайте колени к груди', 'Таз не поднимается'],
  },
  burpee: {
    title: 'Бёрпи', cat: 'cardio', muscles: 'Всё тело', dur: 3.2, view: { ...STAND_VIEW, yaw: 70, dist: 4.4 },
    keys: [
      { d: 0.8 },
      { pitch: 18, hip: 120, knee: 128, ankle: -12, bend: 30, sh: 70, shAz: 6, elbow: 0, d: 0.7 },
      { pitch: 70, sh: 88, shAz: 10, elbow: 0, knee: 0, ankle: 20, d: 0.7 },
      { pitch: 18, hip: 120, knee: 128, ankle: -12, bend: 30, sh: 70, shAz: 6, elbow: 0, d: 0.6 },
      { lift: 0.3, sh: 170, shAz: 30, elbow: 4, knee: 5, ankle: 30, d: 0.6 },
    ],
    cues: ['Присед — руки на пол', 'Прыжком в упор лёжа и обратно', 'Выпрыгивание с хлопком над головой'],
  },
  bear_crawl: {
    title: 'Медвежья ходьба', cat: 'cardio', muscles: 'Плечи, кор, ноги', dur: 1.4, view: { ...FLOOR_VIEW, yaw: 70, y: 0.45 }, mat: true,
    balance: { a: 'hands', b: 'toes', axis: 'pitch', range: [50, 110] },
    keys: [
      { hip: 92, knee: 92, ankle: 20, sh: 88, shAz: 8, elbow: 0, hipL: 108, kneeL: 100, shR: 75 },
      mirror({ hip: 92, knee: 92, ankle: 20, sh: 88, shAz: 8, elbow: 0, hipL: 108, kneeL: 100, shR: 75 }),
    ],
    cues: ['Колени в паре сантиметров от пола', 'Шагайте противоположными рукой и ногой', 'Спина ровная, как стол'],
  },
  kb_swing: {
    title: 'Махи гирей', cat: 'cardio', muscles: 'Ягодицы, бёдра, кор', dur: 1.5, props: ['kettlebell'],
    keys: [{ pitch: 58, hip: 80, knee: 34, ankle: -12, sh: 40, shAz: -16, elbow: 2, nod: -20 }, { sh: 92, shAz: -16, elbow: 2, knee: 2 }],
    cues: ['Движение идёт от таза, а не от рук', 'Гиря между ног — мощный толчок тазом вперёд', 'Вверху — ягодицы сжаты, корпус прямой'],
    variants: [[/гантел/, { props: ['dumbbell'], title: 'Махи гантелью' }]],
  },
  thruster: {
    title: 'Трастеры', cat: 'cardio', muscles: 'Ноги, плечи, сердце', dur: 2.2, props: ['dumbbells'],
    keys: [{ hip: 95, knee: 115, ankle: -20, bend: 25, sh: 78, shAz: 70, elbow: 115 }, { sh: 172, shAz: 75, elbow: 4 }],
    cues: ['Гантели у плеч, присед', 'Встаёте и одним движением выжимаете вверх', 'Работайте ритмично'],
  },
  battle_ropes: {
    title: 'Канаты (волны)', cat: 'cardio', muscles: 'Плечи, руки, сердце', dur: 0.5, ease: 'sine',
    keys: [
      { hip: 45, knee: 55, ankle: -10, bend: 20, shL: 72, shR: 28, shAz: 8, elbow: 30 },
      { hip: 45, knee: 55, ankle: -10, bend: 20, shR: 72, shL: 28, shAz: 8, elbow: 30 },
    ],
    cues: ['Полуприсед, спина прямая', 'Быстрые попеременные волны руками', 'Работают плечи, корпус стабилен'],
  },
  slam: {
    title: 'Броски мяча в пол', cat: 'cardio', muscles: 'Всё тело', dur: 1.4, props: ['ball'],
    keys: [{ sh: 168, shAz: -12, elbow: 10, ankle: 15, d: 0.7 }, { pitch: 28, hip: 85, knee: 70, ankle: -15, bend: 20, sh: 62, shAz: -14, elbow: 6 }],
    cues: ['Мяч над головой, привстаньте на носки', 'Бросок в пол с силой всем телом', 'Подберите мяч в приседе'],
  },

  // ---------------------------------------------------------------- boxing
  shadow_box: {
    title: 'Бой с тенью', cat: 'boxing', muscles: 'Плечи, кор, выносливость', dur: 1.8, props: ['gloves'],
    keys: [
      { ...STANCE, ...GUARD },
      { ...STANCE, ...GUARD, shL: 88, shAzL: 14, elbowL: 4, twist: 12, d: 0.6 },
      { ...STANCE, ...GUARD },
      { ...STANCE, ...GUARD, shR: 88, shAzR: -4, elbowR: 4, twist: -32, kneeR: 15, ankleR: 25, d: 0.6 },
    ],
    cues: ['Стойка: левая нога впереди, руки у подбородка', 'Джеб левой, прямой правой с поворотом корпуса', 'После удара рука сразу возвращается к лицу'],
  },
  slips: {
    title: 'Нырки и уклоны', cat: 'boxing', muscles: 'Ноги, кор, реакция', dur: 2.4, props: ['gloves'],
    keys: [
      { ...STANCE, ...GUARD },
      { ...STANCE, ...GUARD, lean: 20, kneeL: 35, kneeR: 35 },
      { ...STANCE, ...GUARD },
      { ...STANCE, ...GUARD, lean: -20, kneeL: 35, kneeR: 35 },
      { ...STANCE, ...GUARD, hipL: 55, kneeL: 70, ankleL: -15, hipR: 20, kneeR: 70, bend: 22 },
    ],
    cues: ['Уклон — небольшой наклон корпуса в сторону', 'Нырок — присед под воображаемый удар', 'Руки всегда защищают лицо'],
  },
  footwork: {
    title: 'Передвижения в стойке', cat: 'boxing', muscles: 'Ноги, координация', dur: 2, props: ['gloves'], ease: 'sine',
    keys: [
      { ...STANCE, ...GUARD, x: -0.12 },
      { ...STANCE, ...GUARD, x: 0, lift: 0.05 },
      { ...STANCE, ...GUARD, x: 0.12 },
      { ...STANCE, ...GUARD, x: 0, lift: 0.05 },
    ],
    cues: ['Двигайтесь на передней части стопы', 'Ноги не скрещиваются', 'Сохраняйте ширину стойки'],
  },

  // ---------------------------------------------------------------- stretching
  warmup: {
    title: 'Суставная разминка', cat: 'stretch', muscles: 'Плечи, всё тело', dur: 2.4, ease: 'linear',
    keys: [
      { sh: 0, shAz: 12, elbow: 0, hipL: 35, kneeL: 45 },
      { sh: 90, shAz: 12, elbow: 0 },
      { sh: 180, shAz: 12, elbow: 0, hipR: 35, kneeR: 45 },
      { sh: 270, shAz: 12, elbow: 0 },
      { sh: 360, shAz: 12, elbow: 0, hipL: 35, kneeL: 45, d: 0 },
    ],
    cues: ['Круги руками вперёд и назад', 'Шаг на месте для разогрева', 'Начинайте медленно, постепенно увеличивая амплитуду'],
  },
  side_stretch: {
    title: 'Растяжка в наклоне', cat: 'stretch', muscles: 'Косые мышцы, широчайшие', dur: 5, ease: 'sine',
    keys: [{ sh: 172, shAz: 70, elbow: 6, lean: 24, hipAz: 90, hip: 8 }, { sh: 172, shAz: 70, elbow: 6, lean: -24, hipAz: 90, hip: 8 }],
    cues: ['Руки над головой', 'Тянитесь вверх и в сторону', 'Дышите глубоко, без рывков'],
  },
  hamstring_stretch: {
    title: 'Растяжка задней поверхности бедра', cat: 'stretch', muscles: 'Задняя поверхность бедра', dur: 6, ease: 'sine',
    keys: [{ sh: 40, shAz: 0, elbow: 6 }, { pitch: 52, hip: 52, knee: 0, bend: 32, nod: 12, sh: 82, shAz: 4, elbow: 4 }],
    cues: ['Колени почти прямые', 'Наклоняйтесь от таза, а не от поясницы', 'Задержитесь на 20–30 секунд'],
  },
  hip_stretch: {
    title: 'Растяжка сгибателей бедра', cat: 'stretch', muscles: 'Сгибатели бедра', dur: 5, ease: 'sine',
    keys: [
      { hipL: 70, kneeL: 88, ankleL: -12, hipR: -42, kneeR: 62, ankleR: 20, sh: 165, shAz: 20, elbow: 6 },
      { hipL: 82, kneeL: 82, ankleL: 0, hipR: -55, kneeR: 55, ankleR: 20, sh: 172, shAz: 20, elbow: 6, bend: -10 },
    ],
    cues: ['Колено задней ноги на полу', 'Подайте таз вперёд и вниз', 'Руки тянутся вверх, ягодица сжата'],
  },
  chest_stretch: {
    title: 'Раскрытие груди', cat: 'stretch', muscles: 'Грудь, передняя дельта', dur: 4, ease: 'sine',
    keys: [{ sh: 88, shAz: 15, elbow: 10 }, { sh: 88, shAz: 125, elbow: 10, bend: -10, nod: -8 }],
    cues: ['Руки разводятся назад до лёгкого натяжения', 'Лопатки сводятся', 'У стены — поверните корпус от выпрямленной руки'],
  },
  cat_cow: {
    title: '«Кошка — корова»', cat: 'stretch', muscles: 'Позвоночник, спина', dur: 4, view: { ...FLOOR_VIEW, yaw: 85, y: 0.45 }, mat: true, ease: 'sine',
    balance: { a: 'hands', b: 'knees', axis: 'pitch', range: [60, 120] },
    keys: [{ hip: 90, knee: 90, ankle: 40, sh: 88, shAz: 6, elbow: 0, bend: 22, nod: 30 }, { hip: 90, knee: 90, ankle: 40, sh: 88, shAz: 6, elbow: 0, bend: -24, nod: -28 }],
    cues: ['Ладони под плечами, колени под тазом', 'Выдох — спина круглая, подбородок к груди', 'Вдох — прогиб, взгляд вперёд'],
  },
  lying_twist: {
    title: 'Скрутка лёжа', cat: 'stretch', muscles: 'Поясница, ягодицы', dur: 6, view: { yaw: 0, elev: 45, dist: 3.6, y: 0.3 }, mat: true, ease: 'sine',
    keys: [
      { ...LYING, hip: 90, knee: 90, sh: 90, shAz: 90, elbow: 2, spin: 55, twist: -55 },
      { ...LYING, hip: 90, knee: 90, sh: 90, shAz: 90, elbow: 2, spin: -55, twist: 55 },
    ],
    cues: ['Лопатки остаются на полу', 'Колени опускаются в сторону', 'Расслабьтесь и дышите'],
  },
}

// ---------------------------------------------------------------- name -> motion
/** Order matters: more specific rules first. */
const RULES = [
  [/задней поверхност|наклон.*к ног|hamstring/, 'hamstring_stretch'],
  [/сгибател.*бедр|голуб|pigeon|hip flexor/, 'hip_stretch'],
  [/грудн.*стен|растяжк.*грудн|раскрыти.*груд|chest stretch/, 'chest_stretch'],
  [/кошка|корова|cat.?cow/, 'cat_cow'],
  [/скрутк.*леж|lying twist/, 'lying_twist'],
  [/заминк|растяжк|stretch|cool.?down/, 'side_stretch'],
  [/разминк|суставн|warm.?up/, 'warmup'],
  [/нырк|уклон|slip/, 'slips'],
  [/пайк|pike|стойке у стены|handstand/, 'pike_pushup'],
  [/передвижен|footwork/, 'footwork'],
  [/бой с тенью|мешк|лапах|лапы|shadow|бокс|джеб|jab|удар/, 'shadow_box'],
  [/скакалк|jump.?rope/, 'jump_rope'],
  [/джампинг|jumping.?jack|ноги врозь/, 'jumping_jack'],
  [/бёрпи|берпи|burpee|отжимания \+ прыжок/, 'burpee'],
  [/скалолаз|mountain.?climb/, 'mountain_climber'],
  [/медвеж|bear.?crawl/, 'bear_crawl'],
  [/выпрыг|прыжки в присед|прыжки на (тумбу|скамью)|jump.?squat|box.?jump/, 'jump_squat'],
  [/трастер|thruster/, 'thruster'],
  [/махи.*в сторон|махи с бутыл|lateral.?raise/, 'lateral_raise'],
  [/махи (гирей|гантелью)|гиря|swing/, 'kb_swing'],
  [/канат|battle.?rope/, 'battle_ropes'],
  [/медбол|мяч.*в пол|slam/, 'slam'],
  [/фермер|farmer|санок/, 'farmer'],
  [/велосипед леж|bicycle/, 'bicycle'],
  [/бег на месте|высоким подниманием|high.?knee/, 'high_knees'],
  [/челночн|дорожк|эллипс|велотренаж|интервал|бег|running|\brun\b|jog/, 'run'],
  [/ходьб|лестниц|walk|марш/, 'march'],
  [/болгарск|сплит|выпад|lunge|зашагиван|step.?up/, 'lunge'],
  [/румынск|станов|deadlift|\brdl\b/, 'rdl'],
  [/ягодичн.*мост|мостик|glute.?bridge|hip.?thrust/, 'glute_bridge'],
  [/на носки|икр|calf/, 'calf_raise'],
  [/разгибани.*ног|leg.?extension/, 'leg_ext'],
  [/сгибани.*ног|leg.?curl/, 'leg_curl'],
  [/присед|жим ногами|squat|leg.?press/, 'squat'],
  [/брусь|обратн.*отжим|отжимания от (скамьи|стула)|\bdips?\b/, 'dips'],
  [/отжим|push.?up/, 'pushup'],
  [/разводк.*леж|\bfly\b|бабочк/, 'fly'],
  [/жим.*(леж|наклон|под углом)|bench|chest.?press/, 'bench_press'],
  [/арнольд|arnold/, 'arnold'],
  [/жим штанги стоя|армейск|military/, 'barbell_press'],
  [/жим.*(сид|над голов|вверх|стоя)|shoulder.?press|overhead/, 'ohp'],
  [/разгибани.*на блоке|pushdown/, 'pushdown'],
  [/французск|разгибани.*рук|трицепс|triceps|skull/, 'triceps'],
  [/подъем.*ног.*вис|hanging.?leg/, 'hanging_leg_raise'],
  [/y-t-w|[ytw]-подъем|супермен|superman|лодочк|гиперэкстенз/, 'superman'],
  [/австралийск.*подтяг|тяга полотенц|гребн|rowing/, 'row'],
  [/бицепс|молот|сгибани.*(рук|рюкзак|полотенц|запяст)|curl/, 'curl'],
  [/подтягиван|тяга верхн|вис на|pull.?up|chin.?up|pulldown/, 'pullup'],
  [/тяга.*подбород|upright/, 'upright_row'],
  [/шраг|shrug/, 'shrug'],
  [/разведени.*наклон|задн.*дельт|reverse.?fly|rear.?delt/, 'reverse_fly'],
  [/пуловер|pullover/, 'pullover'],
  [/тяга|\brow\b/, 'row'],
  [/боков.*планк|side.?plank/, 'side_plank'],
  [/планк|plank|ролик|rollout/, 'plank'],
  [/подъем.*ног|leg.?raise/, 'leg_raise'],
  [/русск|russian/, 'russian_twist'],
  [/мертв.*жук|dead.?bug/, 'dead_bug'],
  [/скручиван|crunch|пресс|sit.?up/, 'crunch'],
]

const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е')

/**
 * Exercise name -> demo { id, motion, props, title, arms } or null.
 * Works for plan exercises (AI coach, trainers) and free text from the assistant.
 */
export function findDemo(name) {
  const n = norm(name)
  if (!n.trim()) return null
  const rule = RULES.find(([re]) => re.test(n))
  if (!rule) return null
  let id = rule[1]
  let extra = {}
  for (const [re, v] of MOTIONS[id].variants || []) {
    if (!re.test(n)) continue
    if (typeof v === 'string') id = v
    else extra = v
    break
  }
  const motion = MOTIONS[id]
  return { id, motion, title: extra.title || motion.title, props: extra.props ?? motion.props ?? [], arms: extra.arms }
}

/** All demos for the library page */
export const LIBRARY = Object.entries(MOTIONS).map(([id, m]) => ({ id, motion: m, title: m.title, props: m.props ?? [] }))

/** Pick exercise names out of an assistant answer (bullets, numbered lines, bold names). */
export function findDemosInText(text, max = 8) {
  const seen = new Set()
  const out = []
  for (const raw of String(text || '').split('\n')) {
    let line = raw.replace(/^[\s>*\-•\d.)]+/, '').replace(/\*\*/g, '').trim()
    if (!line || line.length > 160) continue
    line = line.split(/\s[—–-]\s|:|\(|,\s*\d|\s\d+\s*[x×х]\s*\d/)[0].trim()
    if (line.length < 4 || line.length > 70) continue
    const demo = findDemo(line)
    if (!demo || seen.has(demo.id + demo.props.join())) continue
    seen.add(demo.id + demo.props.join())
    out.push({ name: line, demo })
    if (out.length >= max) break
  }
  return out
}
