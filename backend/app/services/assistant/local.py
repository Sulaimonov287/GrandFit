"""
Built-in assistant that works WITHOUT an Anthropic key ("базовый режим").

It understands the most common requests by keywords and answers from the club's real
data through the very same tools Claude uses (same permission checks), so actions like
"добавь банан в рацион" or "я выпил 2 стакана воды" really change data. With a key in
backend/.env the full Claude assistant takes over automatically.
"""

import re
from collections.abc import Iterator
from datetime import date, datetime, timedelta

from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import Ctx
from app.core.enums import Role
from app.services.assistant.tools import (
    ADMINS,
    MEMBERS,
    STAFF,
    TOOLS_BY_NAME,
    ToolError,
)

ALL = None
WD_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
WD_STEMS = ["понедельн", "вторник", "сред", "четверг", "пятниц", "суббот", "воскресен"]
NUM_WORDS = {"один": 1, "одну": 1, "одного": 1, "два": 2, "две": 2, "три": 3, "четыре": 4, "пять": 5, "шесть": 6, "полтора": 1.5}
MEALS = [("завтрак", "Завтрак"), ("обед", "Обед"), ("ужин", "Ужин"), ("перекус", "Перекус"), ("полдник", "Перекус")]
# typical portion: kcal, protein, fat, carbs (approximate)
FOOD_GUESS = {
    "банан": (105, 1, 0, 27), "яблок": (80, 0, 0, 21), "апельсин": (60, 1, 0, 15), "яйц": (78, 6, 5, 1),
    "творог": (160, 18, 5, 6), "гречк": (170, 6, 2, 34), "рис": (200, 4, 1, 44), "овсян": (150, 5, 3, 27),
    "куриц": (190, 31, 7, 0), "грудк": (165, 31, 4, 0), "рыб": (180, 25, 8, 0), "батончик": (200, 20, 7, 20),
    "протеин": (120, 24, 2, 3), "орех": (180, 5, 16, 6), "кефир": (100, 6, 5, 8), "йогурт": (120, 6, 4, 15),
    "хлеб": (80, 3, 1, 15), "салат": (80, 2, 5, 7), "суп": (150, 8, 5, 18), "макарон": (220, 8, 1, 43),
    "картош": (160, 4, 0, 36), "молок": (120, 6, 6, 10), "сыр": (110, 7, 9, 0), "шоколад": (230, 3, 13, 25),
}

# keyword stems -> (path, page name, roles that have it, how-to hint)
PAGES = [
    (("мой день", "планер", "дневник"), "/my-day", "Мой день", MEMBERS, "план на день, вода, сон, настроение и вес"),
    (("кабинет", "qr", "пропуск", "куаркод"), "/cabinet", "Мой кабинет", MEMBERS, "абонемент, QR-пропуск и ваши группы с расписанием"),
    (("рацион", "питани", "программ", "план трениров"), "/my-plans", "Тренировки и питание", MEMBERS, "программы и рационы от тренера и ваш личный рацион"),
    (("рацион", "питани", "программ", "план"), "/plans", "Программы и рационы", STAFF, "создание планов и кнопка «Назначить группе»"),
    (("расписан", "календар"), "/schedule", "Расписание", ALL, "календарь занятий по дням, неделям и месяцам"),
    (("чат", "написать", "сообщени", "переписк"), "/chat", "Сообщения", ALL, "чат с тренером, спортсменами и родителями"),
    (("турнир", "соревнован"), "/tournaments", "Турниры", ALL, "турниры и соревнования"),
    (("посещаем", "отметить", "отметк", "check-in", "чекин"), "/attendance", "Посещаемость", STAFF, "QR check-in и отметка всей группы"),
    (("моя команд", "мою групп", "моя групп", "зарегистрир", "регистрац"), "/my-team", "Моя команда", frozenset({Role.coach}), "кнопка «Зарегистрировать» — выберите роль спортсмен или родитель"),
    (("рассылк", "уведомлени", "оповест"), "/messages", "Рассылки", STAFF, "сообщение группе или ролям в приложение и на email"),
    (("спортсмен", "ученик", "клиент"), "/athletes", "Спортсмены", STAFF, "список и карточки спортсменов"),
    (("групп", "команд"), "/groups", "Группы и команды", STAFF, "состав групп и повторяющееся расписание"),
    (("абонемент", "тариф", "промокод", "замороз", "продл"), "/subscriptions", "Абонементы", STAFF, "продажа, заморозка, продление, тарифы и промокоды"),
    (("заявк", "тренер"), "/coaches", "Тренеры", ADMINS, "список тренеров и вкладка «Заявки тренеров» (принять/отклонить)"),
    (("crm", "лид", "заявки клиент"), "/crm", "CRM", STAFF, "заявки новых клиентов"),
    (("статистик", "рейтинг", "результат"), "/stats", "Статистика", STAFF, "спортивная статистика и рейтинги"),
    (("финанс", "доход", "расход", "зарплат", "платеж", "касс"), "/finance", "Финансы", ADMINS, "доходы, расходы, долги, зарплаты и экспорт"),
    (("настройк", "почт", "gmail", "email", "филиал", "зал", "сотрудник", "направлени"), "/settings", "Настройки клуба", ADMINS, "профиль клуба, филиалы, залы, сотрудники и почта"),
    (("дашборд", "главн", "пульс"), "/", "Дашборд", STAFF, "«Пульс дня» и ключевые показатели"),
]

FAQ = [
    (("парол", "забыл"), ALL,
     "Сменить пароль поможет администратор клуба. Напишите ему в [Сообщения](/chat)."),
    (("тем", "темн", "светл", "ночн"), ALL,
     "Тема переключается кнопкой **«ползунки»** в правом верхнем углу → «Тёмная» или «Светлая». Там же — «Простой режим» и «Пройти обучение заново»."),
    (("простой режим", "новичок", "сложно", "запута"), ALL,
     "Включите **«Простой режим»**: кнопка «ползунки» в шапке. Останутся только основные разделы. А **Ctrl+K** — быстрый поиск любой страницы."),
    (("заявк", "трениер", "принять тренер", "одобр"), ADMINS,
     "Заявки тренеров — в разделе [Тренеры](/coaches), вкладка **«Заявки тренеров»**. Нажмите «Принять» — у тренера сразу появится аккаунт и личная группа."),
    (("почт", "gmail", "email", "имейл"), ADMINS,
     "Почта подключается в [Настройки клуба](/settings) → **«Почта»**: там статус, тестовое письмо и журнал. Для Gmail в `backend/.env` нужны `SMTP_USER` и 16-значный пароль приложения."),
    (("зарегистрир", "добавить спортсмен", "добавить ученик", "добавить родител"), frozenset({Role.coach}),
     "Откройте [Моя команда](/my-team) → **«Зарегистрировать»**, заполните имя и email, выберите роль **спортсмен** или **родитель** и группу. Человек получит доступ в кабинет."),
    (("зарегистрир", "добавить спортсмен", "добавить ученик", "создать кабинет"), ADMINS,
     "Новый спортсмен — [Спортсмены](/athletes) → **«Добавить»**. Чтобы дать ему вход в приложение, в карточке спортсмена нажмите **«Создать кабинет»**."),
    (("посещаем", "отметить", "отметк", "чекин", "check-in"), STAFF,
     "Посещаемость: [Посещаемость](/attendance). Можно отсканировать **QR-пропуск** спортсмена или отметить всю группу галочками — занятие спишется с абонемента автоматически."),
    (("замороз", "продл", "заморож"), MEMBERS,
     "Заморозить или продлить абонемент может **администратор клуба** — напишите тренеру или администратору в [Сообщения](/chat). Остаток занятий видно в [Моём кабинете](/cabinet)."),
    (("замороз", "продл", "продать абонемент", "продат"), STAFF,
     "Абонементы: [Абонементы](/subscriptions) или карточка спортсмена → **«Продать абонемент»**, «Заморозить», «Продлить»."),
    (("написать тренер", "связаться с тренер", "спросить тренер", "чат с тренер"), MEMBERS,
     "Напишите в [Сообщения](/chat) — там чат с вашим тренером. Ещё быстрее: [Мой кабинет](/cabinet) → «Мои группы и расписание» → **«Написать тренеру»**."),
    (("qr", "пропуск", "куар"), MEMBERS,
     "Ваш **QR-пропуск** — в [Моём кабинете](/cabinet). Покажите его на рецепции, занятие спишется с абонемента автоматически."),
    (("роль", "поменять роль", "сменить роль"), ALL,
     "Роль назначает клуб: тренера одобряет администратор, а спортсменов и родителей регистрирует тренер или администратор. Если роль неверная — напишите администратору клуба."),
]


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().replace("ё", "е")).strip()


def _has(t: str, *stems: str) -> bool:
    return any(s in t for s in stems)


def _allowed(roles, role: Role) -> bool:
    return roles is None or role in roles


def _num(s: str) -> float:
    return float(s.replace(",", "."))


def _fmt_num(x) -> str:
    return f"{x:,.0f}".replace(",", " ") if isinstance(x, (int, float)) else str(x)


def _parse_day(t: str) -> date | None:
    today = date.today()
    if "послезавтра" in t:
        return today + timedelta(days=2)
    if "завтра" in t:
        return today + timedelta(days=1)
    if "сегодня" in t:
        return today
    m = re.search(r"\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b", t)
    if m:
        y = int(m.group(3)) if m.group(3) else today.year
        try:
            return date(y + 2000 if y < 100 else y, int(m.group(2)), int(m.group(1)))
        except ValueError:
            pass
    for i, stem in enumerate(WD_STEMS):
        if stem in t:
            return today + timedelta(days=(i - today.weekday()) % 7 or 7)
    return None


def _parse_times(t: str) -> tuple[str | None, str | None]:
    found = [f"{int(h):02d}:{m}" for h, m in re.findall(r"\b([01]?\d|2[0-3])[:.]([0-5]\d)\b", t)]
    if not found:
        m = re.search(r"\bв (\d{1,2})(?: ?час\w*)?(?: (утра|дня|вечера|ночи))?\b", t)
        if m:
            h = int(m.group(1))
            if m.group(2) in ("дня", "вечера") and h < 12:
                h += 12
            if 0 <= h <= 23:
                found = [f"{h:02d}:00"]
    start = found[0] if found else None
    end = found[1] if len(found) > 1 else None
    return start, end


def _count_before(t: str, word_pattern: str) -> float | None:
    m = re.search(rf"(\d+[.,]?\d*|{'|'.join(NUM_WORDS)})\s*{word_pattern}", t)
    if not m:
        return None
    raw = m.group(1)
    return NUM_WORDS.get(raw) or _num(raw)


# ---------------------------------------------------------------- engine
class LocalAssistant:
    def __init__(self, db: Session, ctx: Ctx):
        self.db, self.ctx, self.role = db, ctx, ctx.user.role
        self.events: list[dict] = []
        self.used: list[str] = []

    def call(self, name: str, **kwargs) -> dict:
        tool = TOOLS_BY_NAME[name]
        if not _allowed(tool.roles, self.role):
            raise ToolError("Это недоступно для вашей роли.")
        self.events.append({"type": "tool", "name": name, "label": tool.label})
        self.used.append(name)
        try:
            args = tool.input_model.model_validate(kwargs)
        except ValidationError:
            raise ToolError("Не хватает данных или они в неверном формате.") from None
        try:
            result = tool.handler(self.db, self.ctx, args)
        except ToolError:
            self.db.rollback()
            raise
        if name.startswith(("add_", "update_")):
            self.events.append({"type": "changed", "name": name})
        return jsonable_encoder(result)

    # ------------------------------------------------------------ routing
    def answer(self, text: str, fallback: bool = True) -> str | None:
        t = _norm(text)
        # with a neural network behind us, only clearly navigational questions get a "go here" answer
        self.strict = not fallback
        is_member = self.role in MEMBERS
        is_admin = self.role in ADMINS
        handlers = []
        if is_member:
            handlers += [self.daily_log, self.add_event, self.add_food]
        handlers += [self.greeting, self.faq]
        if is_member:
            handlers += [self.subscription_member, self.my_plans, self.my_day]
        if self.role in STAFF:
            handlers += [self.search]
        if is_admin:
            handlers += [self.club_summary]
        if self.role == Role.coach:
            handlers += [self.coach_groups]
        handlers += [self.club_info, self.schedule, self.navigation]
        for handler in handlers:
            try:
                out = handler(t, text)
            except ToolError as exc:
                return f"Не получилось: {exc}"
            if out:
                return out
        return self.fallback() if fallback else None

    # ------------------------------------------------------------ members: actions
    def daily_log(self, t: str, _raw: str) -> str | None:
        args: dict = {}
        if _has(t, "вод", "стакан", "выпил") and not _has(t, "сколько", "норм"):
            glasses = _count_before(t, r"стакан")
            ml = _count_before(t, r"(?:мл|миллилитр)")
            liters = _count_before(t, r"(?:л\b|литр)")
            if ml:
                args["add_water_ml"] = int(ml)
            elif liters:
                args["add_water_ml"] = int(liters * 1000)
            elif glasses:
                args["add_water_ml"] = int(glasses * 250)
            elif re.search(r"пол ?литр", t):
                args["add_water_ml"] = 500
            elif "литр" in t:
                args["add_water_ml"] = 1000
            elif "стакан" in t:
                args["add_water_ml"] = 250
        m = re.search(r"спал\w*\s*(?:всего\s*)?(\d+[.,]?\d*|" + "|".join(NUM_WORDS) + r")", t) or re.search(r"(\d+[.,]?\d*)\s*час\w*\s*сна", t)
        if m:
            args["sleep_hours"] = NUM_WORDS.get(m.group(1)) or _num(m.group(1))
        m = re.search(r"(?:мой вес|вес|вешу)\s*(?:сегодня\s*)?(?:—|-|:)?\s*(\d{2,3}[.,]?\d*)", t)
        if m:
            args["weight"] = _num(m.group(1))
        if "настроени" in t:
            m = re.search(r"\b([1-5])\b", t)
            words = {"отличн": 5, "супер": 5, "хорош": 4, "нормальн": 3, "так себе": 2, "плох": 1, "ужасн": 1}
            mood = int(m.group(1)) if m else next((v for k, v in words.items() if k in t), None)
            if mood:
                args["mood"] = mood
        if not args:
            return None
        r = self.call("update_my_daily_log", **args)
        parts = []
        if "add_water_ml" in args:
            parts.append(f"вода **+{args['add_water_ml']} мл** (за день: {r['water_ml']} мл)")
        if "sleep_hours" in args:
            parts.append(f"сон **{_fmt_num(args['sleep_hours']) if args['sleep_hours'] % 1 == 0 else args['sleep_hours']} ч**")
        if "weight" in args:
            parts.append(f"вес **{args['weight']} кг**")
        if "mood" in args:
            parts.append(f"настроение **{args['mood']}/5**")
        return "Записал в дневник: " + ", ".join(parts) + ".\n\n[Открыть «Мой день»](/my-day)"

    def add_event(self, t: str, raw: str) -> str | None:
        start, end = _parse_times(t)
        wants = _has(t, "запланир", "напомни", "мой день", "планер", "поставь", "добав", "запиши")
        if not (wants and start) or _has(t, "рацион"):
            return None
        day = _parse_day(t) or date.today()
        if not end:
            end = (datetime.combine(day, datetime.strptime(start, "%H:%M").time()) + timedelta(hours=1)).strftime("%H:%M")
            if end < start:
                end = "23:59"
        title = re.sub(
            r"(пожалуйста|добавь(те)?|запланируй(те)?|напомни(те)?|поставь(те)?|запиши(те)?|мне|в мой день|в планер|на сегодня|на завтра|на послезавтра|"
            r"сегодня|послезавтра|завтра|в \d{1,2}([:.]\d{2})?( ?час\w*)?( (утра|дня|вечера|ночи))?|(с|до|по) \d{1,2}[:.]\d{2}|\d{1,2}[:.]\d{2}|"
            r"(в|во|на) (" + "|".join(WD_STEMS) + r")\w*|\d{1,2}[./]\d{1,2}([./]\d{2,4})?)",
            " ", raw, flags=re.IGNORECASE,
        )
        title = re.sub(r"\s+", " ", title).strip(" ,.-—:") or "Личное дело"
        title = title[0].upper() + title[1:]
        cats = [("study", ("учеб", "урок", "школ", "универ", "экзамен", "домашк")), ("sleep", ("сон", "спать")),
                ("work", ("работ", "встреч")), ("recovery", ("массаж", "растяжк", "восстанов", "баня", "сауна")),
                ("meal", ("завтрак", "обед", "ужин", "поесть", "еда")), ("workout", ("трениров", "пробеж", "бег", "зал", "плаван"))]
        category = next((c for c, stems in cats if _has(t, *stems)), "other")
        r = self.call("add_my_event", title=title, category=category, day=day.isoformat(), start_time=start, end_time=end)
        when = "сегодня" if day == date.today() else "завтра" if day == date.today() + timedelta(days=1) else f"{WD_SHORT[day.weekday()]} {day:%d.%m}"
        return f"Добавил в «Мой день»: **{r['event']}** — {when}, {r['time']}.\n\n[Открыть «Мой день»](/my-day)"

    def add_food(self, t: str, raw: str) -> str | None:
        meal = next((name for stem, name in MEALS if stem in t), None)
        adding = _has(t, "добав", "запиши", "внеси", "съел")
        if not adding or _has(t, "покажи", "какой", "что в", "посмотр") or not (_has(t, "рацион", "съел") or meal):
            return None
        grams = None
        m = re.search(r"(\d+[.,]?\d*)\s*(?:г\b|гр\b|грамм\w*)", t)
        if m:
            grams = _num(m.group(1))
        food = re.sub(
            r"(пожалуйста|добавь(те)?|запиши(те)?|я |съела?|сегодня|(в|к|на|для) (мой |личный )?рацион\w*|рацион\w*|"
            r"(на|в|к|за) (завтрак|обед|ужин|перекус|полдник)\w*|(завтрак|обед|ужин|перекус|полдник)\w*|\d+[.,]?\d*\s*(г|гр|грамм\w*)\b)",
            " ", raw, flags=re.IGNORECASE,
        )
        food = re.sub(r"\s+", " ", food).strip(" ,.-—:")
        if not food:
            return "Что именно добавить в рацион? Например: «Добавь в рацион гречку с курицей на обед»."
        food = food[0].upper() + food[1:]
        guess = next((v for k, v in FOOD_GUESS.items() if k in _norm(food)), None)
        kwargs = {"food": food[:120], "meal_name": meal or "Перекус", "grams": grams}
        if guess:
            kwargs |= dict(zip(("kcal", "protein", "fat", "carbs"), guess, strict=True))
        r = self.call("add_food_to_my_ration", **kwargs)
        kbju = f" ≈ {guess[0]} ккал (Б {guess[1]} / Ж {guess[2]} / У {guess[3]}, примерно)" if guess else ""
        created = "\n\nСоздал ваш личный план **«Мой рацион (личный)»** — рацион от тренера не изменился." if r.get("plan_created") else ""
        return f"Добавил **{food}** в «{r['meal']}»{kbju}.{created}\n\n[Открыть рацион](/my-plans)"

    # ------------------------------------------------------------ members: info
    def subscription_member(self, t: str, _raw: str) -> str | None:
        if _has(t, "сколько стоит", "цен", "стоимост", "тариф", "купить"):
            return None
        if not _has(t, "абонемент", "осталось занят", "сколько занят", "долг", "оплат", "мои групп", "моя групп", "мой тренер", "кто мой тренер", "посещен"):
            return None
        r = self.call("get_my_athlete_overview")
        lines = [f"**{r['athlete']}**", ""]
        active = [s for s in r["subscriptions"] if s["status"] in ("active", "frozen")]
        for s in active or r["subscriptions"][:1]:
            left = f"осталось **{s['visits_left']}** из {s['visits_total']} занятий" if s.get("visits_total") and s.get("visits_left") is not None else "безлимит"
            frozen = " (заморожен)" if s["status"] == "frozen" else ""
            lines.append(f"- Абонемент **{s['tariff']}**{frozen}: {left}, до **{s['end_date']}**")
        if not r["subscriptions"]:
            lines.append("- Активного абонемента нет — обратитесь к администратору клуба.")
        for g in r["groups"]:
            lines.append(f"- Группа **{g['name']}**" + (f", тренер {g['coach']}" if g.get("coach") else ""))
        lines.append(f"- Посещений в этом месяце: {r['visits_this_month']} (всего {r['visits_total']})")
        if r.get("debt"):
            lines.append(f"- Долг: **{_fmt_num(r['debt'])}**")
        return "\n".join(lines) + "\n\n[Мой кабинет](/cabinet)"

    def my_plans(self, t: str, _raw: str) -> str | None:
        if not _has(t, "рацион", "питани", "программ", "кбжу", "калори", "что есть", "мой план", "план трениров", "упражнени"):
            return None
        r = self.call("get_my_plans")
        out = []
        for p in r["training_plans"]:
            days = ", ".join(f"{WD_SHORT[d['weekday']]} — {d.get('title', '')}" for d in p["days"] if isinstance(d.get("weekday"), int))
            out.append(f"- Тренировки **{p['title']}**" + (f" ({p['goal']})" if p.get("goal") else "") + (f": {days}" if days else ""))
        for p in r["nutrition_plans"]:
            kbju = f": {p['calories']} ккал, Б {p['protein']} / Ж {p['fat']} / У {p['carbs']}" if p.get("calories") else ""
            meals = ", ".join(m["name"] for m in p.get("meals") or [])
            out.append(f"- Рацион **{p['title']}**{kbju}" + (f" · приёмы: {meals}" if meals else ""))
        if not out:
            return "Активных программ и рационов пока нет — их назначает тренер. Можете попросить его в [Сообщениях](/chat)."
        return f"Планы для **{r['athlete']}**:\n\n" + "\n".join(out) + "\n\n[Тренировки и питание](/my-plans)"

    def my_day(self, t: str, _raw: str) -> str | None:
        if not _has(t, "мой день", "что сегодня", "что у меня", "план на", "что завтра", "дела на"):
            return None
        day = _parse_day(t) or date.today()
        r = self.call("get_my_day", day=day.isoformat())
        out = []
        for s in r["sessions"]:
            out.append(f"- **{s['start_at'][11:16]}–{s['end_at'][11:16]}** {s['title']}" + (f" · {s['coach']}" if s.get("coach") else ""))
        for e in r["events"]:
            out.append(f"- **{e['start_at'][11:16]}** {e['title']}")
        for w in r["workouts"]:
            out.append(f"- По программе: **{w['day'].get('title', w['plan_title'])}** ({len(w['day'].get('exercises', []))} упражнений)")
        log = r["log"]
        water = f"Вода: {log.get('water_ml') or 0} мл" + (f", сон: {log['sleep_hours']} ч" if log.get("sleep_hours") else "")
        label = "Сегодня" if day == date.today() else f"{WD_SHORT[day.weekday()]} {day:%d.%m}"
        body = "\n".join(out) if out else "- Занятий и дел нет — свободный день."
        return f"**{label}**:\n\n{body}\n\n{water}.\n\n[Открыть «Мой день»](/my-day)"

    # ------------------------------------------------------------ staff
    def search(self, t: str, raw: str) -> str | None:
        m = re.search(r"(?:найди|найти|поиск|покажи|кто такой|кто такая|информаци\w* о|про)\s+(?:спортсмен\w*|ученик\w*|клиент\w*)?\s*(.+)", raw, flags=re.IGNORECASE)
        if not m or _has(t, "страниц", "раздел", "где ", "расписан", "абонемент"):
            return None
        query = m.group(1).strip(" ?.!,")
        query = re.sub(r"(?i)^(спортсмен\w*|ученик\w*)\s+", "", query)
        if not query or len(query) > 60:
            return None
        stem = query.split()[0]
        r = self.call("search_athletes", query=stem[:-1] if len(stem) > 5 and stem[-1] in "аяуюеыи" else stem)
        if not r["results"]:
            scope = " в ваших группах" if self.role == Role.coach else ""
            return f"Не нашёл спортсмена «{query}»{scope}. Проверьте написание или откройте [Спортсмены](/athletes)."
        lines = []
        for a in r["results"]:
            sub = a.get("subscription")
            left = f"осталось {sub['visits_left']}" if sub and sub.get("visits_left") is not None else "безлимит"
            info = f"{sub['tariff']}, {left}, до {sub['end_date']}" if sub else "нет активного абонемента"
            if sub and sub.get("debt"):
                info += f", долг {_fmt_num(sub['debt'])}"
            groups = ", ".join(a["groups"]) or "без группы"
            lines.append(f"- [{a['full_name']}]({a['page']}) — {groups}; {info}")
        return f"Нашёл ({r['count']}):\n\n" + "\n".join(lines)

    def club_summary(self, t: str, _raw: str) -> str | None:
        expiring = _has(t, "закончат", "истека", "заканчива")
        if not (expiring or _has(t, "дела в клуб", "сводк", "показател", "выручк", "доход", "прибыл", "как дела", "итог", "отчет", "долг")):
            return None
        r = self.call("get_club_summary")
        k = r["kpi"]
        if expiring:
            rows = r["expiring_subscriptions"]
            if not rows:
                return "В ближайшие дни абонементы ни у кого не заканчиваются.\n\n[Абонементы](/subscriptions)"
            return "Скоро закончатся абонементы:\n\n" + "\n".join(f"- **{s['athlete']}** — {s['tariff']}, до {s['end_date']}" for s in rows[:10]) + "\n\n[Абонементы](/subscriptions)"
        delta = k.get("revenue_delta")
        delta_s = f" ({'+' if delta >= 0 else ''}{delta:.0f}% к прошлому месяцу)" if isinstance(delta, (int, float)) else ""
        lines = [
            f"- Выручка за месяц: **{_fmt_num(k['revenue_month'])}**{delta_s}",
            f"- Прибыль: **{_fmt_num(k['profit_month'])}** (расходы {_fmt_num(k['expenses_month'])})",
            f"- Активных спортсменов: **{k['athletes_active']}**, новых за месяц: {k['new_athletes_month']}",
            f"- Активных абонементов: **{k['active_subscriptions']}**",
            f"- Долги: **{_fmt_num(k['debt'])}**, новых заявок CRM: {k['new_leads']}",
            f"- Занятий сегодня: **{k['sessions_today']}**",
        ]
        if r["expiring_subscriptions"]:
            lines.append(f"- Скоро истекают абонементы: {len(r['expiring_subscriptions'])} — спросите «у кого закончатся абонементы?»")
        return "Сводка по клубу:\n\n" + "\n".join(lines) + "\n\n[Финансы](/finance) · [Дашборд](/)"

    def coach_groups(self, t: str, _raw: str) -> str | None:
        if not _has(t, "мои групп", "моя групп", "моих групп", "сколько учеников", "сколько спортсменов", "мои ученики"):
            return None
        r = self.call("get_my_profile")
        groups = (r.get("coach") or {}).get("groups") or []
        if not groups:
            return "У вас пока нет групп. Их создаёт администратор клуба, а личная группа появляется после одобрения заявки."
        return "Ваши группы:\n\n" + "\n".join(f"- **{g['name']}** — {g['members']}" + (f" из {g['capacity']}" if g.get("capacity") else "") + " чел." for g in groups) + "\n\n[Моя команда](/my-team)"

    # ------------------------------------------------------------ everyone
    def greeting(self, t: str, _raw: str) -> str | None:
        if not (re.fullmatch(r"(привет|здравствуй\w*|салом|добрый \w+|hi|hello)[ !.,)]*", t) or _has(t, "что ты умеешь", "что умеешь", "кто ты", "помоги", "помощь", "как пользоват")):
            return None
        return self.capabilities("Здравствуйте! Я работаю в базовом режиме и умею вот что:")

    def capabilities(self, lead: str) -> str:
        if self.role in MEMBERS:
            items = ["«Когда моя следующая тренировка?»", "«Сколько занятий осталось в абонементе?»", "«Что у меня сегодня?»",
                     "«Добавь банан в рацион на перекус»", "«Я выпил 2 стакана воды», «спал 8 часов», «вес 72»",
                     "«Запланируй учёбу завтра в 15:00»", "«Адрес и телефон клуба», «сколько стоит абонемент»", "«Как написать тренеру?»"]
        elif self.role == Role.coach:
            items = ["«Мои занятия на неделе»", "«Найди спортсмена Каримов»", "«Мои группы»",
                     "«Как зарегистрировать спортсмена?»", "«Как отметить посещаемость?»", "«Где программы и рационы?»"]
        else:
            items = ["«Как дела в клубе?» — выручка, спортсмены, долги", "«У кого закончатся абонементы?»", "«Найди спортсмена Каримов»",
                     "«Расписание на сегодня»", "«Как принять заявку тренера?»", "«Как подключить почту?»", "«Где финансы?»"]
        return lead + "\n\n" + "\n".join(f"- {i}" for i in items)

    def faq(self, t: str, _raw: str) -> str | None:
        for stems, roles, answer in FAQ:
            if _allowed(roles, self.role) and _has(t, *stems):
                # "тем" is short — only when it really is about the theme
                if stems[0] == "тем" and not _has(t, "тема", "тему", "темн", "светл", "ночн", "черн"):
                    continue
                if stems[0] == "заявк" and not _has(t, "тренер"):
                    continue
                return answer
        return None

    def club_info(self, t: str, _raw: str) -> str | None:
        price = _has(t, "тариф", "цен", "стоимост", "сколько стоит", "прайс", "абонемент")
        coaches = _has(t, "тренеры", "тренеров", "кто тренер", "какие тренер", "кто ведет", "кто тренирует")
        contacts = _has(t, "адрес", "телефон", "контакт", "филиал", "где находит", "где клуб", "часы работ", "режим работ", "когда работает", "сайт")
        about = _has(t, "о клубе", "про клуб", "что за клуб", "ваш клуб", "наш клуб", "клуба", "направлени", "секци", "виды спорта", "какие спорт")
        if not (price or coaches or contacts or about):
            return None
        r = self.call("get_club_info")
        cur = r.get("currency") or ""
        out = []
        if price:
            out += [f"- **{x['name']}** — {_fmt_num(x['price'])} {cur}" + (f", {x['visits']} занятий" if x.get("visits") else ", безлимит") + f", {x['days']} дн." for x in r["tariffs"]]
            head = "Тарифы клуба:"
        elif coaches:
            out += [f"- **{c['name']}**" + (f" — {c['specialization']}" if c.get("specialization") else "") + (f", стаж {c['experience_years']} лет" if c.get("experience_years") else "") for c in r["coaches"]]
            head = "Тренеры клуба:"
        else:
            head = f"**{r['name']}**" + (f" — {r['description']}" if r.get("description") and about and not contacts else "")
            if r.get("phone"):
                out.append(f"- Телефон: {r['phone']}")
            if r.get("email"):
                out.append(f"- Email: {r['email']}")
            for b in r["branches"]:
                out.append(f"- {b['name']}: {b.get('address') or 'адрес не указан'}" + (f", {b['hours']}" if b.get("hours") else ""))
            if r["directions"] and not contacts:
                out.append(f"- Направления: {', '.join(r['directions'])}")
        return head + "\n\n" + ("\n".join(out) if out else "Данных пока нет.")

    def schedule(self, t: str, _raw: str) -> str | None:
        timing = _has(t, "когда", "во сколько", "следующ", "ближайш", "сегодня", "завтра", "недел", "мои ", "какие", "какая", *WD_STEMS)
        if not (_has(t, "расписан") or (_has(t, "трениров", "заняти") and timing)):
            return None
        day = _parse_day(t)
        r = self.call("get_my_schedule", days=((day - date.today()).days + 1) if day else 7)
        sessions = r["sessions"]
        if day:
            sessions = [s for s in sessions if s["date"] == day.isoformat()]
        nxt = _has(t, "следующ", "ближайш", "когда")
        if nxt and sessions:
            now = datetime.now().strftime("%Y-%m-%d %H:%M")
            future = [s for s in sessions if f"{s['date']} {s['start']}" >= now] or sessions
            sessions = future[:1] if not day else future
        if not sessions:
            when = "на этот день" if day else "на ближайшую неделю"
            return f"Занятий {when} нет.\n\n[Расписание](/schedule)"
        lines = [
            f"- **{s['weekday']} {s['date'][8:10]}.{s['date'][5:7]}**, {s['start']}–{s['end']} — {s['title']}"
            + "".join(f" · {v}" for v in (None if self.role == Role.coach else s.get("coach"), s.get("hall")) if v)
            for s in sessions[:12]
        ]
        head = "Ближайшая тренировка:" if nxt and len(sessions) == 1 else f"Занятия ({r['scope']}):"
        more = f"\n- …и ещё {len(sessions) - 12}" if len(sessions) > 12 else ""
        return head + "\n\n" + "\n".join(lines) + more + "\n\n[Расписание](/schedule)"

    def navigation(self, t: str, _raw: str) -> str | None:
        navigational = _has(t, "где ", "где-", "как найти", "найти страниц", "открой", "перейти", "страниц", "раздел", "куда") or len(t.split()) <= 3
        if getattr(self, "strict", False) and not navigational:
            return None
        hits =[(path, name, hint) for stems, path, name, roles, hint in PAGES if _allowed(roles, self.role) and _has(t, *stems)]
        if not hits:
            return None
        seen, lines = set(), []
        for path, name, hint in hits:
            if path not in seen:
                seen.add(path)
                lines.append(f"- [{name}]({path}) — {hint}")
        return ("Вам сюда:" if len(lines) == 1 else "Подходящие разделы:") + "\n\n" + "\n".join(lines[:4])

    def fallback(self) -> str:
        return self.capabilities(
            "Пока не понял вопрос — в базовом режиме я понимаю простые запросы. Попробуйте так:"
        ) + "\n\nЛюбую страницу можно найти через **Ctrl+K**."


def answer(db: Session, ctx: Ctx, text: str, fallback: bool = True) -> tuple[list[dict], str | None, list[str]]:
    """Returns (ui events before the text, answer markdown or None if not understood, tools used)."""
    bot = LocalAssistant(db, ctx)
    try:
        reply = bot.answer(text, fallback)
    except Exception:
        db.rollback()
        raise
    return bot.events, reply, bot.used


def stream_text(reply: str) -> Iterator[str]:
    """Chunk the answer so the UI types it out like the AI does."""
    words = re.split(r"(\s+)", reply)
    for i in range(0, len(words), 6):
        yield "".join(words[i:i + 6])
