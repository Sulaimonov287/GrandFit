"""
Built-in plan generator — works with no AI key at all.

Nutrition: daily energy by Mifflin–St Jeor × activity, adjusted for the goal; protein/fat
per kg of body weight, carbs fill the rest. Meals are picked from templates and every
portion is scaled so each meal hits its share of the day's calories.

Training: a weekly split chosen by goal and number of training days (or one day of a
requested type), exercises from a library with gym / home / bodyweight variants; sets,
reps and rest follow the goal and level.
"""

import random
from dataclasses import dataclass

# ---------------------------------------------------------------- food database
# per 100 g: kcal, protein, fat, carbs
FOODS: dict[str, tuple[float, float, float, float]] = {
    "Овсяные хлопья": (366, 12.3, 6.2, 61.8),
    "Гречка (сухая)": (313, 12.6, 3.3, 62.1),
    "Рис (сухой)": (344, 6.7, 0.7, 78.9),
    "Макароны из твёрдых сортов (сухие)": (338, 12.5, 1.5, 68.0),
    "Булгур (сухой)": (342, 12.3, 1.3, 63.4),
    "Картофель": (77, 2.0, 0.4, 16.3),
    "Хлеб цельнозерновой": (247, 13.0, 3.4, 41.0),
    "Лепёшка": (262, 8.0, 2.5, 52.0),
    "Куриная грудка": (113, 23.6, 1.9, 0.4),
    "Индейка (филе)": (114, 23.0, 1.5, 0.5),
    "Говядина постная": (187, 18.9, 12.4, 0.0),
    "Рыба (минтай/хек)": (86, 17.0, 1.5, 0.0),
    "Лосось": (208, 20.0, 13.0, 0.0),
    "Яйца": (157, 12.7, 11.5, 0.7),
    "Творог 5%": (121, 17.2, 5.0, 1.8),
    "Йогурт натуральный": (68, 5.0, 3.2, 3.5),
    "Кефир 1%": (40, 3.0, 1.0, 4.0),
    "Молоко 2.5%": (52, 2.8, 2.5, 4.7),
    "Сыр": (350, 25.0, 27.0, 0.0),
    "Тофу": (76, 8.1, 4.8, 1.9),
    "Нут (варёный)": (164, 8.9, 2.6, 27.4),
    "Чечевица (варёная)": (116, 9.0, 0.4, 20.1),
    "Фасоль (варёная)": (127, 8.7, 0.5, 22.8),
    "Овощной салат": (25, 1.2, 0.2, 4.5),
    "Овощи тушёные": (45, 1.8, 1.5, 6.5),
    "Огурцы и помидоры": (18, 0.9, 0.2, 3.4),
    "Банан": (89, 1.1, 0.3, 22.8),
    "Яблоко": (52, 0.3, 0.2, 13.8),
    "Ягоды": (45, 0.8, 0.4, 9.5),
    "Сухофрукты": (280, 3.0, 0.5, 66.0),
    "Орехи": (607, 20.0, 54.0, 13.0),
    "Арахисовая паста": (588, 25.0, 50.0, 20.0),
    "Мёд": (304, 0.3, 0.0, 82.4),
    "Оливковое масло": (884, 0.0, 100.0, 0.0),
    "Протеиновый коктейль (порция сухого)": (380, 75.0, 5.0, 8.0),
}

MEAT = {"Куриная грудка", "Индейка (филе)", "Говядина постная", "Рыба (минтай/хек)", "Лосось"}
DAIRY = {"Творог 5%", "Йогурт натуральный", "Кефир 1%", "Молоко 2.5%", "Сыр"}
VEG_SWAP = ["Тофу", "Нут (варёный)", "Чечевица (варёная)", "Фасоль (варёная)"]

# meal templates: [(food, base grams)] — portions are scaled to the meal's calorie target
BREAKFASTS = [
    [("Овсяные хлопья", 70), ("Молоко 2.5%", 200), ("Банан", 100), ("Орехи", 15)],
    [("Яйца", 150), ("Хлеб цельнозерновой", 60), ("Огурцы и помидоры", 150), ("Сыр", 20)],
    [("Творог 5%", 200), ("Ягоды", 100), ("Мёд", 15), ("Овсяные хлопья", 40)],
    [("Гречка (сухая)", 60), ("Яйца", 100), ("Огурцы и помидоры", 120)],
]
LUNCHES = [
    [("Рис (сухой)", 80), ("Куриная грудка", 150), ("Овощной салат", 200), ("Оливковое масло", 8)],
    [("Гречка (сухая)", 80), ("Говядина постная", 130), ("Овощи тушёные", 200)],
    [("Булгур (сухой)", 80), ("Индейка (филе)", 150), ("Овощной салат", 200), ("Оливковое масло", 8)],
    [("Макароны из твёрдых сортов (сухие)", 80), ("Куриная грудка", 140), ("Огурцы и помидоры", 150)],
]
DINNERS = [
    [("Рыба (минтай/хек)", 200), ("Овощи тушёные", 250), ("Картофель", 150)],
    [("Лосось", 140), ("Овощной салат", 200), ("Рис (сухой)", 50)],
    [("Куриная грудка", 160), ("Овощи тушёные", 250), ("Гречка (сухая)", 50)],
    [("Творог 5%", 200), ("Овощной салат", 150), ("Хлеб цельнозерновой", 30)],
]
SNACKS = [
    [("Йогурт натуральный", 200), ("Яблоко", 150)],
    [("Кефир 1%", 250), ("Банан", 100)],
    [("Орехи", 25), ("Сухофрукты", 30)],
    [("Хлеб цельнозерновой", 40), ("Арахисовая паста", 15), ("Банан", 80)],
    [("Протеиновый коктейль (порция сухого)", 30), ("Банан", 100)],
]

# meal name, time, share of the day's calories, templates
MEAL_LAYOUTS = {
    3: [("Завтрак", "08:00", 0.30, BREAKFASTS), ("Обед", "13:00", 0.40, LUNCHES), ("Ужин", "19:00", 0.30, DINNERS)],
    4: [("Завтрак", "08:00", 0.27, BREAKFASTS), ("Обед", "13:00", 0.33, LUNCHES), ("Перекус", "16:30", 0.12, SNACKS), ("Ужин", "19:30", 0.28, DINNERS)],
    5: [("Завтрак", "07:30", 0.25, BREAKFASTS), ("Перекус", "10:30", 0.10, SNACKS), ("Обед", "13:30", 0.30, LUNCHES), ("Перекус", "16:30", 0.10, SNACKS), ("Ужин", "19:30", 0.25, DINNERS)],
    6: [("Завтрак", "07:30", 0.22, BREAKFASTS), ("Перекус", "10:00", 0.10, SNACKS), ("Обед", "13:00", 0.27, LUNCHES), ("Перекус", "16:00", 0.11, SNACKS), ("Ужин", "19:00", 0.22, DINNERS), ("Поздний перекус", "21:30", 0.08, SNACKS)],
}

GOAL_LABEL = {
    "lose": "Снижение веса",
    "gain": "Набор мышечной массы",
    "maintain": "Поддержание формы",
    "strength": "Сила",
    "endurance": "Выносливость",
    "health": "Здоровье и тонус",
}
ACTIVITY = {"low": 1.375, "medium": 1.55, "high": 1.725}
KCAL_ADJUST = {"lose": 0.80, "gain": 1.12, "maintain": 1.0, "strength": 1.05, "endurance": 1.05, "health": 1.0}
PROTEIN_PER_KG = {"lose": 2.0, "gain": 1.8, "maintain": 1.6, "strength": 2.0, "endurance": 1.6, "health": 1.5}
FAT_PER_KG = {"lose": 0.8, "gain": 1.0, "maintain": 0.9, "strength": 1.0, "endurance": 0.9, "health": 0.9}


@dataclass
class Body:
    sex: str  # male | female
    age: int
    weight: float
    height: float
    activity: str
    assumed: list[str]  # fields we had to assume (shown to the user)


def body_from(p) -> Body:
    assumed = []
    sex = p.sex or "male"
    if not p.sex:
        assumed.append("пол")
    age = p.age or 25
    if not p.age:
        assumed.append("возраст 25 лет")
    weight = p.weight_kg or (75.0 if sex == "male" else 60.0)
    if not p.weight_kg:
        assumed.append(f"вес {weight:.0f} кг")
    height = p.height_cm or (177.0 if sex == "male" else 165.0)
    if not p.height_cm:
        assumed.append(f"рост {height:.0f} см")
    return Body(sex, age, weight, height, p.activity or "medium", assumed)


def targets(goal: str, b: Body) -> dict:
    bmr = 10 * b.weight + 6.25 * b.height - 5 * b.age + (5 if b.sex == "male" else -161)
    tdee = bmr * ACTIVITY.get(b.activity, 1.55)
    adjust = KCAL_ADJUST.get(goal, 1.0)
    if b.age < 18:  # children and teens grow: at most a mild deficit / surplus
        adjust = min(max(adjust, 0.92), 1.08)
    kcal = max(tdee * adjust, bmr * 1.05 if goal == "lose" else 0)  # never below ~BMR on a cut
    protein = (min(PROTEIN_PER_KG.get(goal, 1.6), 1.5) if b.age < 18 else PROTEIN_PER_KG.get(goal, 1.6)) * b.weight
    fat = max(FAT_PER_KG.get(goal, 0.9) * b.weight, kcal * 0.2 / 9)
    carbs = max((kcal - protein * 4 - fat * 9) / 4, 50)
    kcal = protein * 4 + fat * 9 + carbs * 4
    water = round((b.weight * 35 + 500) / 100) * 100
    return {
        "calories": int(round(kcal / 10) * 10),
        "protein": int(round(protein)),
        "fat": int(round(fat)),
        "carbs": int(round(carbs)),
        "water_ml": int(min(water, 5000)),
        "bmr": int(bmr),
        "tdee": int(tdee),
    }


def _swap(food: str, restrictions: str, rng: random.Random) -> str:
    r = restrictions.lower()
    if food in MEAT and any(w in r for w in ("вегет", "vegan", "веган", "без мяс")):
        return rng.choice(VEG_SWAP)
    if food in DAIRY and any(w in r for w in ("лактоз", "молоч", "без молок", "веган", "vegan")):
        return {"Творог 5%": "Тофу", "Сыр": "Тофу"}.get(food, "Ягоды" if food == "Йогурт натуральный" else "Банан")
    if food == "Орехи" and "орех" in r:
        return "Сухофрукты"
    if food == "Арахисовая паста" and ("арахис" in r or "орех" in r):
        return "Мёд"
    if food == "Рыба (минтай/хек)" and "рыб" in r:
        return "Индейка (филе)"
    if food == "Лосось" and "рыб" in r:
        return "Куриная грудка"
    if food == "Яйца" and "яйц" in r:
        return "Творог 5%" if "лактоз" not in r else "Тофу"
    return food


def _item(food: str, grams: float) -> dict:
    kcal, p, f, c = FOODS[food]
    k = grams / 100
    return {"food": food, "grams": grams, "kcal": round(kcal * k), "protein": round(p * k, 1), "fat": round(f * k, 1), "carbs": round(c * k, 1)}


def nutrition_plan(p, seed: int) -> tuple[dict, list[str]]:
    rng = random.Random(seed)
    b = body_from(p)
    t = targets(p.goal, b)
    layout = MEAL_LAYOUTS.get(p.meals_per_day or 4, MEAL_LAYOUTS[4])
    restrictions = p.restrictions or ""
    meals = []
    used_templates: set[int] = set()
    for name, time, share, options in layout:
        pool = [o for o in options if id(o) not in used_templates] or options
        tpl = rng.choice(pool)
        used_templates.add(id(tpl))
        foods = [(_swap(f, restrictions, rng), g) for f, g in tpl]
        base_kcal = sum(FOODS[f][0] * g / 100 for f, g in foods)
        scale = max(0.5, min(2.2, t["calories"] * share / base_kcal))
        items = []
        for f, g in foods:
            grams = max(5, round(g * scale / 5) * 5)
            if f in ("Оливковое масло", "Мёд"):
                grams = min(grams, 20)
            items.append(_item(f, grams))
        meals.append({"name": name, "time": time, "items": items})

    goal = GOAL_LABEL.get(p.goal, "Питание")
    plan = {
        "title": f"Рацион: {goal.lower()} · {t['calories']} ккал",
        "goal": goal,
        "calories": t["calories"],
        "protein": t["protein"],
        "fat": t["fat"],
        "carbs": t["carbs"],
        "water_ml": t["water_ml"],
        "is_active": True,
        "notes": (
            f"Расчёт: базовый обмен ≈ {t['bmr']} ккал, с учётом активности ≈ {t['tdee']} ккал; "
            f"цель — {goal.lower()}. Белок {PROTEIN_PER_KG.get(p.goal, 1.6)} г на кг веса."
            + (f" Ограничения: {restrictions}." if restrictions else "")
        ),
        "meals": meals,
    }
    tips = {
        "lose": ["Дефицит около 20% — вес уходит плавно, мышцы сохраняются.", "Взвешивайтесь утром натощак 2–3 раза в неделю и смотрите на среднее.", "Сладкие напитки и соусы — главный скрытый источник калорий."],
        "gain": ["Профицит около 10–12% — набор без лишнего жира.", "Если вес не растёт 2 недели подряд — добавьте 150–200 ккал (например, перекус).", "Белок распределяйте равномерно по всем приёмам пищи."],
        "strength": ["Углеводы до и после тренировки помогают восстановлению.", "Сон 7–9 часов важен для силы не меньше, чем питание."],
        "endurance": ["За 2–3 часа до тренировки — приём пищи с углеводами.", "В длительных тренировках пейте воду каждые 15–20 минут."],
    }.get(p.goal, ["Ешьте регулярно, 3–5 раз в день.", "Половина тарелки — овощи."])
    if b.age < 18:
        tips = ["Для детей и подростков дефицит калорий минимальный: организм растёт. Рацион стоит согласовать с тренером, родителями и врачом.", *tips[1:]]
    if b.assumed:
        tips = [f"Для расчёта приняты значения: {', '.join(b.assumed)}. Укажите свои — план станет точнее.", *tips]
    return plan, tips


# ---------------------------------------------------------------- exercise library
# day type -> list of (gym, home with dumbbells, bodyweight) exercise names and the "kind"
# kind: c = compound, i = isolation, x = core/cardio (time-based)
LIB: dict[str, list[tuple[str, str, str, str]]] = {
    "legs": [
        ("Приседания со штангой", "Гоблет-присед с гантелью", "Приседания", "c"),
        ("Румынская тяга со штангой", "Румынская тяга с гантелями", "Ягодичный мост", "c"),
        ("Жим ногами в тренажёре", "Выпады с гантелями", "Выпады назад", "c"),
        ("Болгарские сплит-приседания", "Болгарские сплит-приседания с гантелями", "Болгарские сплит-приседания", "c"),
        ("Сгибание ног в тренажёре", "Ягодичный мост с гантелью", "Ягодичный мост на одной ноге", "i"),
        ("Разгибание ног в тренажёре", "Зашагивания на скамью", "Зашагивания на скамью", "i"),
        ("Подъёмы на носки стоя", "Подъёмы на носки с гантелями", "Подъёмы на носки", "i"),
    ],
    "push": [
        ("Жим штанги лёжа", "Жим гантелей лёжа", "Отжимания", "c"),
        ("Жим гантелей на наклонной скамье", "Жим гантелей под углом", "Отжимания с ногами на возвышении", "c"),
        ("Жим штанги стоя", "Жим гантелей сидя", "Отжимания «пайк»", "c"),
        ("Отжимания на брусьях", "Отжимания от скамьи (обратные)", "Обратные отжимания от стула", "c"),
        ("Разводка гантелей лёжа", "Разводка гантелей лёжа", "Отжимания узким хватом", "i"),
        ("Разгибание рук на блоке", "Французский жим с гантелью", "Алмазные отжимания", "i"),
        ("Махи гантелями в стороны", "Махи гантелями в стороны", "Махи с бутылками воды в стороны", "i"),
    ],
    "pull": [
        ("Подтягивания", "Подтягивания / тяга резины сверху", "Подтягивания (или австралийские)", "c"),
        ("Тяга штанги в наклоне", "Тяга гантелей в наклоне", "Тяга полотенца у двери", "c"),
        ("Тяга верхнего блока", "Тяга гантели одной рукой", "Австралийские подтягивания", "c"),
        ("Тяга горизонтального блока", "Пуловер с гантелью", "Супермен на полу", "c"),
        ("Разведение в наклоне (задняя дельта)", "Разведение гантелей в наклоне", "Y-T-W подъёмы лёжа", "i"),
        ("Подъём штанги на бицепс", "Подъём гантелей на бицепс", "Подтягивания обратным хватом", "i"),
        ("Молотки с гантелями", "Молотки с гантелями", "Сгибания с рюкзаком", "i"),
    ],
    "shoulders": [
        ("Жим штанги стоя", "Жим гантелей сидя", "Отжимания «пайк»", "c"),
        ("Жим Арнольда", "Жим Арнольда", "Отжимания в стойке у стены", "c"),
        ("Махи гантелями в стороны", "Махи гантелями в стороны", "Махи с бутылками воды", "i"),
        ("Тяга к подбородку широким хватом", "Тяга гантелей к подбородку", "Y-подъёмы лёжа", "i"),
        ("Разведение в наклоне (задняя дельта)", "Разведение гантелей в наклоне", "T-подъёмы лёжа", "i"),
        ("Шраги со штангой", "Шраги с гантелями", "Отжимания с протракцией лопаток", "i"),
    ],
    "arms": [
        ("Подъём штанги на бицепс", "Подъём гантелей на бицепс", "Подтягивания обратным хватом", "c"),
        ("Жим лёжа узким хватом", "Отжимания от скамьи (обратные)", "Алмазные отжимания", "c"),
        ("Молотки с гантелями", "Молотки с гантелями", "Сгибания с рюкзаком", "i"),
        ("Разгибание рук на блоке", "Французский жим с гантелью", "Обратные отжимания от стула", "i"),
        ("Концентрированный подъём на бицепс", "Концентрированный подъём на бицепс", "Изометрия: сгибание с полотенцем", "i"),
        ("Сгибание запястий со штангой", "Сгибание запястий с гантелью", "Вис на турнике", "i"),
    ],
    "full_body": [
        ("Приседания со штангой", "Гоблет-присед с гантелью", "Приседания", "c"),
        ("Жим штанги лёжа", "Жим гантелей лёжа", "Отжимания", "c"),
        ("Тяга штанги в наклоне", "Тяга гантелей в наклоне", "Австралийские подтягивания", "c"),
        ("Румынская тяга со штангой", "Румынская тяга с гантелями", "Ягодичный мост", "c"),
        ("Жим гантелей сидя", "Жим гантелей сидя", "Отжимания «пайк»", "c"),
        ("Выпады с гантелями", "Выпады с гантелями", "Выпады назад", "c"),
        ("Планка", "Планка", "Планка", "x"),
    ],
    "core": [
        ("Планка", "Планка", "Планка", "x"),
        ("Подъёмы ног в висе", "Подъёмы ног лёжа", "Подъёмы ног лёжа", "i"),
        ("Скручивания на блоке", "Скручивания с гантелью", "Скручивания", "i"),
        ("Боковая планка", "Боковая планка", "Боковая планка", "x"),
        ("Русские скручивания с блином", "Русские скручивания с гантелью", "Русские скручивания", "i"),
        ("Ролик для пресса", "Мёртвый жук", "Мёртвый жук", "i"),
        ("Вакуум живота", "Велосипед лёжа", "Велосипед лёжа", "x"),
    ],
    "cardio": [
        ("Беговая дорожка: интервалы 1 мин быстро / 1 мин шаг", "Бег на месте с высоким подниманием колен", "Бег на месте с высоким подниманием колен", "x"),
        ("Велотренажёр: ровный темп", "Скакалка", "Прыжки «джампинг джек»", "x"),
        ("Гребной тренажёр", "Скакалка: интервалы 30/30 с", "Скалолаз", "x"),
        ("Эллипс: ровный темп", "Бёрпи", "Бёрпи", "x"),
        ("Ходьба в горку на дорожке", "Быстрая ходьба / лестница", "Быстрая ходьба / лестница", "x"),
    ],
    "conditioning": [
        ("Бёрпи", "Бёрпи", "Бёрпи", "x"),
        ("Махи гирей", "Махи гантелью", "Прыжки в присед", "x"),
        ("Толчок санок / фермерская прогулка", "Фермерская прогулка с гантелями", "Медвежья ходьба", "x"),
        ("Прыжки на тумбу", "Прыжки на скамью", "Выпрыгивания из приседа", "x"),
        ("Канаты (battle ropes)", "Скакалка", "Скалолаз", "x"),
        ("Челночный бег 10 м", "Челночный бег 10 м", "Челночный бег 10 м", "x"),
        ("Броски медбола в пол", "Трастеры с гантелями", "Отжимания + прыжок", "x"),
    ],
    "technique": [
        ("Бой с тенью", "Бой с тенью", "Бой с тенью", "x"),
        ("Работа на мешке: серии 1-2, 1-2-3", "Работа на мешке / бой с тенью с гантелями 0.5 кг", "Бой с тенью: серии 1-2, 1-2-3", "x"),
        ("Работа на лапах с партнёром", "Отработка защиты: нырки и уклоны", "Отработка защиты: нырки и уклоны", "x"),
        ("Скакалка", "Скакалка", "Прыжки на месте (имитация скакалки)", "x"),
        ("Отработка передвижений в стойке", "Отработка передвижений в стойке", "Отработка передвижений в стойке", "x"),
        ("Скручивания", "Скручивания", "Скручивания", "i"),
    ],
    "stretching": [
        ("Суставная разминка", "Суставная разминка", "Суставная разминка", "x"),
        ("Растяжка задней поверхности бедра", "Растяжка задней поверхности бедра", "Растяжка задней поверхности бедра", "x"),
        ("Растяжка сгибателей бедра (выпад)", "Растяжка сгибателей бедра (выпад)", "Растяжка сгибателей бедра (выпад)", "x"),
        ("Поза «голубя»", "Поза «голубя»", "Поза «голубя»", "x"),
        ("Растяжка грудных у стены", "Растяжка грудных у стены", "Растяжка грудных у стены", "x"),
        ("«Кошка — корова»", "«Кошка — корова»", "«Кошка — корова»", "x"),
        ("Скрутка лёжа", "Скрутка лёжа", "Скрутка лёжа", "x"),
    ],
}
DAY_TITLES = {
    "legs": "День ног",
    "push": "Грудь, плечи, трицепс",
    "pull": "Спина и бицепс",
    "shoulders": "Плечи",
    "arms": "Руки",
    "full_body": "Всё тело",
    "core": "Пресс и кор",
    "cardio": "Кардио",
    "conditioning": "ОФП / физика",
    "technique": "Техника",
    "stretching": "Растяжка и мобильность",
}
TIMED = {"cardio", "conditioning", "technique", "stretching"}

SPLITS = {  # goal group -> days_per_week -> day types
    "hyper": {1: ["full_body"], 2: ["full_body", "full_body"], 3: ["push", "pull", "legs"], 4: ["push", "legs", "pull", "legs"],
              5: ["push", "pull", "legs", "shoulders", "arms"], 6: ["push", "pull", "legs", "push", "pull", "legs"],
              7: ["push", "pull", "legs", "push", "pull", "legs", "stretching"]},
    "lose": {1: ["full_body"], 2: ["full_body", "conditioning"], 3: ["full_body", "cardio", "full_body"], 4: ["full_body", "conditioning", "legs", "cardio"],
             5: ["legs", "push", "conditioning", "pull", "cardio"], 6: ["legs", "push", "cardio", "pull", "conditioning", "cardio"],
             7: ["legs", "push", "cardio", "pull", "conditioning", "cardio", "stretching"]},
    "endurance": {1: ["conditioning"], 2: ["conditioning", "full_body"], 3: ["conditioning", "cardio", "full_body"], 4: ["conditioning", "full_body", "cardio", "core"],
                  5: ["conditioning", "full_body", "cardio", "legs", "core"], 6: ["conditioning", "full_body", "cardio", "legs", "conditioning", "stretching"],
                  7: ["conditioning", "full_body", "cardio", "legs", "conditioning", "core", "stretching"]},
}
WEEKDAY_SLOTS = {1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6]}

# goal -> (sets, reps compound, reps isolation, rest compound, rest isolation, timed work)
SCHEME = {
    "strength": (5, "3-5", "8-10", 180, 90, "4 × 40 с"),
    "gain": (4, "6-10", "10-12", 120, 75, "3 × 45 с"),
    "lose": (3, "10-12", "12-15", 60, 45, "4 × 40 с / 20 с отдых"),
    "endurance": (3, "12-15", "15-20", 45, 30, "5 × 40 с / 20 с отдых"),
    "maintain": (3, "8-12", "12-15", 90, 60, "3 × 45 с"),
    "health": (3, "10-12", "12-15", 75, 60, "3 × 40 с"),
}
WEIGHT_HINT = {"strength": "80–90% от макс.", "gain": "70–80% от макс.", "lose": "умеренный", "endurance": "лёгкий", "maintain": "65–75% от макс.", "health": "лёгкий–умеренный"}


def _goal_group(goal: str) -> str:
    return "lose" if goal == "lose" else "endurance" if goal in ("endurance", "health") else "hyper"


def _day(kind: str, p, rng: random.Random, weekday: int, title: str | None = None) -> dict:
    eq = {"gym": 0, "home": 1, "none": 2}.get(p.equipment or "gym", 0)
    sets, reps_c, reps_i, rest_c, rest_i, timed = SCHEME.get(p.goal, SCHEME["maintain"])
    level = p.level or "beginner"
    minor = bool(p.age and p.age < 16)
    if minor and p.goal == "strength":
        reps_c, rest_c = "8-10", 90
    if level == "beginner" or minor:
        sets = max(2, sets - 1)
    duration = p.duration_min or 60
    n = max(3, min(9, round(duration / (11 if kind in TIMED else 10))))
    if level == "beginner":
        n = max(3, n - 1)

    lib = LIB[kind]
    compounds = [e for e in lib if e[3] == "c"]
    others = [e for e in lib if e[3] != "c"]
    rng.shuffle(others)
    picked = (compounds + others)[:n] if kind not in TIMED else rng.sample(lib, min(n, len(lib)))

    exercises = [{"name": "Разминка: кардио + суставная гимнастика", "sets": None, "reps": "8–10 мин", "weight": None, "rest_sec": None, "notes": "Пульс поднять, суставы разогреть"}]
    for e in picked:
        name, k = e[eq], e[3]
        if k == "x" or kind in TIMED:
            work = "1 раунд × 3 мин" if kind == "technique" else ("40–60 с на сторону" if kind == "stretching" else timed)
            exercises.append({"name": name, "sets": None, "reps": work, "weight": None, "rest_sec": 60 if kind == "technique" else None, "notes": None})
        else:
            exercises.append({
                "name": name,
                "sets": sets,
                "reps": reps_c if k == "c" else reps_i,
                "weight": None if eq == 2 else ("лёгкий, под контролем тренера" if minor else WEIGHT_HINT.get(p.goal) if k == "c" else None),
                "rest_sec": rest_c if k == "c" else rest_i,
                "notes": "Техника важнее веса" if level == "beginner" and k == "c" else None,
            })
    if p.goal == "lose" and kind not in TIMED:
        exercises.append({"name": "Финишер: интервалы на дорожке/велосипеде" if eq == 0 else "Финишер: бёрпи + скакалка", "sets": None, "reps": "8–10 мин", "weight": None, "rest_sec": None, "notes": "20 с работа / 40 с отдых"})
    if kind != "stretching":
        exercises.append({"name": "Заминка и растяжка", "sets": None, "reps": "5–7 мин", "weight": None, "rest_sec": None, "notes": None})
    return {"weekday": weekday, "title": title or DAY_TITLES[kind], "exercises": exercises}


def training_plan(p, seed: int) -> tuple[dict, list[str]]:
    rng = random.Random(seed)
    goal = GOAL_LABEL.get(p.goal, "Тренировки")
    level_label = {"beginner": "новичок", "intermediate": "средний", "advanced": "продвинутый"}.get(p.level or "beginner", "")

    if p.scope == "day":
        kinds = [f for f in (p.focus or []) if f in LIB] or ["full_body"]
        weekday = p.weekday if p.weekday is not None else 0
        if len(kinds) == 1:
            day = _day(kinds[0], p, rng, weekday)
        else:  # combined day, e.g. legs + core: split the time between the parts
            parts = []
            for k in kinds:
                part = _day(k, _Scaled(p, len(kinds)), rng, weekday)["exercises"]
                parts.extend(e for e in part if not e["name"].startswith(("Разминка", "Заминка")))
            day = {"weekday": weekday, "title": " + ".join(DAY_TITLES[k] for k in kinds),
                   "exercises": [_day(kinds[0], p, rng, weekday)["exercises"][0], *parts, {"name": "Заминка и растяжка", "sets": None, "reps": "5–7 мин", "weight": None, "rest_sec": None, "notes": None}]}
        plan = {"title": f"{day['title']} · {p.duration_min or 60} мин", "goal": goal, "level": level_label, "is_active": True,
                "notes": f"Тренировка на один день. Цель — {goal.lower()}.", "days": [day]}
        tips = ["Вес подбирайте так, чтобы последние 2 повторения давались тяжело, но с чистой техникой.",
                "Пейте воду между подходами; при боли в суставах упражнение остановите."]
        return plan, tips

    days_n = max(1, min(7, p.days_per_week or 3))
    kinds = SPLITS[_goal_group(p.goal)][days_n]
    days = [_day(k, p, rng, wd) for k, wd in zip(kinds, WEEKDAY_SLOTS[days_n], strict=True)]
    plan = {
        "title": f"Программа: {goal.lower()} · {days_n} трен./нед.",
        "goal": goal,
        "level": level_label,
        "is_active": True,
        "notes": f"Сплит на {days_n} дн. в неделю, ~{p.duration_min or 60} мин. Каждые 2–3 недели добавляйте вес или повторения.",
        "days": days,
    }
    tips = {
        "lose": ["Главное для снижения веса — дефицит калорий; тренировки сохраняют мышцы.", "Добавьте 8–10 тыс. шагов в день — это заметно ускоряет результат."],
        "gain": ["Прогрессия нагрузки: каждую неделю +1 повтор или +2,5 кг в базовых упражнениях.", "Без профицита калорий мышцы почти не растут — следите за питанием."],
        "strength": ["Отдых между тяжёлыми подходами — 2–3 минуты, это нормально.", "Раз в 4–6 недель делайте облегчённую неделю."],
    }.get(p.goal, ["Регулярность важнее интенсивности: лучше 3 тренировки каждую неделю, чем 6 — раз в месяц."])
    return plan, tips


class _Scaled:
    """Same parameters with the duration split between several parts of one day."""

    def __init__(self, p, parts: int):
        self._p = p
        self.duration_min = max(20, (p.duration_min or 60) // parts)

    def __getattr__(self, name):
        return getattr(self._p, name)
