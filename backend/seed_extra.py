"""
Extra demo data so every feature has something to click through:
new disciplines (basketball, yoga), more athletes & accounts, open evening sessions,
plans, chats, leads, a finished tournament and notifications.
"""

import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from app.core.enums import (
    AttendanceStatus,
    Gender,
    GroupLevel,
    LeadStatus,
    MemberRole,
    PaymentMethod,
    Role,
    SalaryScheme,
    SportType,
    TariffKind,
    TournamentFormat,
)
from app.models import (
    Athlete,
    ChatMessage,
    ChatThread,
    Coach,
    Group,
    GroupMember,
    Hall,
    Lead,
    Notification,
    NutritionPlan,
    PersonalEvent,
    SportDirection,
    Tariff,
    Tournament,
    TournamentParticipant,
    TrainingPlan,
    TrainingSession,
)
from app.services import attendance as attendance_svc
from app.services import tournaments as tournament_svc
from app.services.subscriptions import create_subscription, register_payment

FIRST_M = ["Бахром", "Джамшед", "Комрон", "Фирдавс", "Умед", "Никита", "Даниил", "Исмоил"]
FIRST_F = ["Ситора", "Лейла", "Малика", "Камила", "Ева", "Дарина", "Парвина"]
LAST = ["Мирзоев", "Ашуров", "Холов", "Сафаров", "Кузнецов", "Давлатов", "Олимов", "Носиров"]


def _name(gender):
    last = random.choice(LAST)
    return f"{last}а {random.choice(FIRST_F)}" if gender == Gender.female else f"{last} {random.choice(FIRST_M)}"


def seed_extra(db, *, cid, today, admin, make_user, b1, b2, hall_ring, hall_gym, coach_user, athletes, groups, sessions):
    at = lambda d, h, m=0: datetime.combine(d, time(h, m))  # noqa: E731

    # ---------- new disciplines with coaches, halls and groups
    basket = SportDirection(club_id=cid, name="Баскетбол", sport_type=SportType.team, color="#f97316",
                            description="Команды U-14 и взрослая лига")
    yoga = SportDirection(club_id=cid, name="Йога", sport_type=SportType.fitness, color="#14b8a6",
                          description="Хатха, растяжка и восстановление")
    court = Hall(club_id=cid, branch_id=b2.id, name="Игровой зал", capacity=30, equipment=["Кольца", "Табло", "Мячи"])
    studio = Hall(club_id=cid, branch_id=b1.id, name="Студия йоги", capacity=16, equipment=["Коврики", "Блоки", "Ремни"])
    db.add_all([basket, yoga, court, studio])
    db.flush()

    basket_user = make_user("basket@grandfit.app", "Сафаров Умед", Role.coach, cid)
    yoga_user = make_user("yoga@grandfit.app", "Кузнецова Ева", Role.coach, cid)
    c_basket = Coach(club_id=cid, user_id=basket_user.id, full_name="Сафаров Умед", specialization="Баскетбол, МС",
                     experience_years=9, salary_scheme=SalaryScheme.per_session, salary_rate=Decimal("140"),
                     certificates=["FIBA Level 1"], phone="+992 90 444 44 44")
    c_yoga = Coach(club_id=cid, user_id=yoga_user.id, full_name="Кузнецова Ева", specialization="Хатха-йога, растяжка",
                   experience_years=6, salary_scheme=SalaryScheme.per_athlete, salary_rate=Decimal("25"))
    c_basket.directions, c_basket.branches = [basket], [b2]
    c_yoga.directions, c_yoga.branches = [yoga], [b1]
    db.add_all([c_basket, c_yoga])
    db.flush()

    g_basket = Group(club_id=cid, name="Баскетбол U-14", direction_id=basket.id, coach_id=c_basket.id, hall_id=court.id,
                     branch_id=b2.id, level=GroupLevel.intermediate, age_min=11, age_max=14, capacity=16, is_team=True)
    g_yoga = Group(club_id=cid, name="Йога вечер", direction_id=yoga.id, coach_id=c_yoga.id, hall_id=studio.id,
                   branch_id=b1.id, level=GroupLevel.beginner, age_min=16, capacity=14)
    db.add_all([g_basket, g_yoga])
    db.flush()

    t_basket = Tariff(club_id=cid, name="Баскетбол · месяц", kind=TariffKind.time, direction_id=basket.id,
                      duration_days=30, price=Decimal("380"), freeze_days_allowed=7)
    t_yoga = Tariff(club_id=cid, name="Йога · 8 занятий", kind=TariffKind.visits, direction_id=yoga.id,
                    duration_days=30, visits_count=8, price=Decimal("300"), freeze_days_allowed=5)
    db.add_all([t_basket, t_yoga])
    db.flush()

    # ---------- new athletes (with a couple of login accounts)
    athlete2_user = make_user("athlete2@grandfit.app", "Мирзоева Ситора", Role.athlete, cid)
    parent2_user = make_user("parent2@grandfit.app", "Холов Джамшед", Role.parent, cid)
    new_athletes = []
    for i in range(16):
        g = g_basket if i < 9 else g_yoga
        gender = Gender.female if (g is g_yoga and random.random() < 0.7) or random.random() < 0.25 else Gender.male
        age = random.randint(11, 14) if g is g_basket else random.randint(18, 45)
        a = Athlete(club_id=cid, full_name=_name(gender), gender=gender, branch_id=g.branch_id,
                    birth_date=today - timedelta(days=age * 365 + random.randint(0, 300)),
                    phone=f"+992 93 {random.randint(100, 999)} {random.randint(10, 99)} {random.randint(10, 99)}",
                    goal=random.choice(["Командная игра", "Гибкость", "Снять стресс", "Соревнования", None]),
                    medical_cert_until=today + timedelta(days=random.randint(-10, 240)))
        if i == 9:
            a.full_name, a.gender, a.user_id = "Мирзоева Ситора", Gender.female, athlete2_user.id
        if i == 2:
            a.full_name, a.gender = "Холов Комрон", Gender.male
        a.created_at = datetime.now() - timedelta(days=random.randint(1, 60))
        db.add(a)
        db.flush()
        if i == 2:
            a.parents.append(parent2_user)
        role = MemberRole.member
        if g is g_basket:
            role = MemberRole.captain if i == 0 else (MemberRole.main if i < 6 else MemberRole.reserve)
        db.add(GroupMember(group_id=g.id, athlete_id=a.id, role=role, jersey_number=(i + 4) if g is g_basket else None))
        tariff = t_basket if g is g_basket else t_yoga
        sub = create_subscription(db, club_id=cid, athlete=a, tariff=tariff, start_date=today - timedelta(days=random.randint(0, 15)))
        register_payment(db, club_id=cid, amount=sub.price if random.random() < 0.75 else Decimal("150"),
                         method=random.choice(list(PaymentMethod)), subscription=sub, created_by=admin,
                         paid_at=datetime.now() - timedelta(days=random.randint(0, 15)))
        new_athletes.append(a)
    db.flush()

    # ---------- sessions: basketball Tue/Thu/Sat, yoga every evening, open sessions daily
    new_sessions = []
    for offset in range(-14, 15):
        d = today + timedelta(days=offset)
        plan = []
        if d.weekday() in (1, 3, 5):
            plan.append((g_basket, basket, c_basket, court, time(17, 0), time(18, 30), g_basket.name, False))
        if d.weekday() in (0, 2, 4, 6):
            plan.append((g_yoga, yoga, c_yoga, studio, time(19, 30), time(20, 45), g_yoga.name, False))
        # open drop-in sessions bookable from the public page / athlete cabinet
        plan.append((None, yoga, c_yoga, studio, time(8, 0), time(9, 0), "Утренняя йога · открытая", True))
        if d.weekday() < 5:
            plan.append((None, basket, c_basket, court, time(20, 0), time(21, 30), "Стритбол 3×3 · открытая", True))
        for g, direction, coach, hall, t1, t2, title, open_ in plan:
            s = TrainingSession(club_id=cid, group_id=g.id if g else None, direction_id=direction.id, coach_id=coach.id,
                                hall_id=hall.id, title=title, start_at=at(d, t1.hour, t1.minute), end_at=at(d, t2.hour, t2.minute),
                                capacity=(g.capacity if g else 12), is_public=True)
            db.add(s)
            new_sessions.append(s)
    # evening open boxing session today/tomorrow for the landing page
    for offset in (0, 1):
        d = today + timedelta(days=offset)
        db.add(TrainingSession(club_id=cid, direction_id=groups[0].direction_id, coach_id=groups[0].coach_id, hall_id=hall_ring.id,
                               title="Открытый спарринг-день", start_at=at(d, 21, 0), end_at=at(d, 22, 0), capacity=10))
        db.add(TrainingSession(club_id=cid, direction_id=groups[4].direction_id, coach_id=groups[4].coach_id, hall_id=hall_gym.id,
                               title="Функциональный круг · открытая", start_at=at(d, 12, 0) if offset else at(d, 23, 0),
                               end_at=at(d, 13, 0) if offset else at(d, 23, 50), capacity=15))
    db.flush()

    now = datetime.now()
    members = {g_basket.id: new_athletes[:9], g_yoga.id: new_athletes[9:]}
    for s in new_sessions:
        if s.end_at > now or not s.group_id:
            continue
        for a in members[s.group_id]:
            r = random.random()
            st = AttendanceStatus.present if r < 0.82 else AttendanceStatus.late if r < 0.88 else AttendanceStatus.absent
            att, _ = attendance_svc.mark(db, club_id=cid, athlete=a, session=s, status=st, user=admin)
            att.checked_at = s.start_at + timedelta(minutes=random.randint(-5, 10))
    db.flush()

    # ---------- plans for the new athlete account + group-wide yoga program
    sitora = new_athletes[9]
    ex = lambda n, s=None, r=None, w=None, rest=None: {"name": n, "sets": s, "reps": r, "weight": w, "rest_sec": rest, "notes": None}  # noqa: E731
    db.add(TrainingPlan(club_id=cid, athlete_id=sitora.id, author_id=yoga_user.id, title="Гибкость за 6 недель",
                        goal="Шпагат и здоровая спина", level="Начальный", start_date=today - timedelta(days=7),
                        end_date=today + timedelta(days=35), notes="Не тянуть через боль, дышать ровно.",
                        days=[
                            {"weekday": 0, "title": "Спина и дыхание", "exercises": [ex("Кошка-корова", 3, "10"), ex("Поза ребёнка", 1, "2 мин"), ex("Скручивания лёжа", 2, "8")]},
                            {"weekday": 2, "title": "Ноги и таз", "exercises": [ex("Выпады с удержанием", 3, "30 сек"), ex("Бабочка", 2, "1 мин"), ex("Наклоны к ногам", 3, "45 сек")]},
                            {"weekday": 4, "title": "Шпагат", "exercises": [ex("Голубь", 2, "1 мин"), ex("Продольный шпагат у стены", 3, "45 сек"), ex("Шавасана", 1, "5 мин")]},
                            {"weekday": 6, "title": "Восстановление", "exercises": [ex("Прогулка", 1, "40 мин"), ex("Растяжка всего тела", 1, "15 мин")]},
                        ]))
    food = lambda f, g, k, p, fa, c: {"food": f, "grams": g, "kcal": k, "protein": p, "fat": fa, "carbs": c}  # noqa: E731
    db.add(NutritionPlan(club_id=cid, athlete_id=sitora.id, author_id=yoga_user.id, title="Лёгкий рацион", goal="Энергия и лёгкость",
                         calories=1800, protein=95, fat=60, carbs=210, water_ml=2000,
                         meals=[
                             {"name": "Завтрак", "time": "08:30", "items": [food("Гранола с йогуртом", 200, 320, 14, 9, 45), food("Ягоды", 100, 45, 1, 0, 10)]},
                             {"name": "Обед", "time": "13:30", "items": [food("Киноа", 150, 180, 7, 3, 32), food("Индейка", 150, 210, 42, 4, 0), food("Салат", 150, 60, 2, 3, 6)]},
                             {"name": "Перекус", "time": "17:00", "items": [food("Яблоко", 150, 78, 0, 0, 20), food("Миндаль", 20, 116, 4, 10, 4)]},
                             {"name": "Ужин", "time": "20:00", "items": [food("Запечённая рыба", 180, 250, 38, 10, 0), food("Овощи на пару", 200, 80, 4, 1, 14)]},
                         ]))
    # basketball team program for every player
    for a in new_athletes[:9]:
        db.add(TrainingPlan(club_id=cid, athlete_id=a.id, author_id=basket_user.id, title="Межсезонье: бросок и скорость",
                            goal="Точность бросков 60%+", level="U-14",
                            days=[
                                {"weekday": 1, "title": "Бросковая", "exercises": [ex("Броски со средней", 5, "20"), ex("Штрафные", 3, "10"), ex("Трёхочковые", 3, "10")]},
                                {"weekday": 3, "title": "Скорость и дриблинг", "exercises": [ex("Челнок", 6, "30 м", rest=45), ex("Дриблинг двумя мячами", 4, "1 мин")]},
                                {"weekday": 5, "title": "Игровая", "exercises": [ex("Игра 5×5", 4, "10 мин"), ex("Заминка", 1, "10 мин")]},
                            ]))
    for offset in (0, 1):
        d = today + timedelta(days=offset)
        db.add(PersonalEvent(club_id=cid, athlete_id=sitora.id, title="Университет", category="study", start_at=at(d, 9, 30), end_at=at(d, 15, 0)))
        db.add(PersonalEvent(club_id=cid, athlete_id=sitora.id, title="Работа над дипломом", category="work", start_at=at(d, 16, 0), end_at=at(d, 18, 30)))

    # ---------- chats
    def thread(u1, u2, lines, unread_last=True):
        a, b = sorted((u1.id, u2.id))
        t = ChatThread(club_id=cid, user_a_id=a, user_b_id=b)
        db.add(t)
        db.flush()
        base = datetime.now() - timedelta(minutes=len(lines) * 37)
        for n, (sender, body) in enumerate(lines):
            created = base + timedelta(minutes=n * 37)
            last = n == len(lines) - 1
            db.add(ChatMessage(thread_id=t.id, sender_id=sender.id, body=body, created_at=created,
                               read_at=None if (last and unread_last) else created + timedelta(minutes=2)))
        t.last_message_at = base + timedelta(minutes=(len(lines) - 1) * 37)

    thread(athlete2_user, yoga_user, [
        (yoga_user, "Ситора, добрый вечер! Составила вам программу на гибкость — посмотрите в «Тренировки и питание»."),
        (athlete2_user, "Спасибо большое! Можно ли заниматься, если немного тянет поясницу?"),
        (yoga_user, "Да, но без глубоких наклонов. Начните с «кошки-коровы» и позы ребёнка 🙏"),
    ])
    thread(parent2_user, basket_user, [
        (parent2_user, "Здравствуйте! Комрон сможет поехать на выездную игру в субботу?"),
        (basket_user, "Здравствуйте! Да, выезд в 9:00 от клуба. Форма и сменная обувь обязательно."),
    ])
    thread(admin, coach_user, [
        (admin, "Рустам, на следующей неделе проводим Кубок — нужен список участников до пятницы."),
        (coach_user, "Принято, отправлю сегодня вечером. Добавим ещё двоих из Pro-группы."),
    ], unread_last=False)
    thread(admin, basket_user, [
        (basket_user, "Нужно 6 новых мячей для U-14, старые уже стёрлись."),
    ])

    # ---------- CRM, tournament, notifications
    for name, st, src in (("Олимов Фирдавс", LeadStatus.new, "Instagram"), ("Носирова Малика", LeadStatus.trial, "Сайт клуба"),
                          ("Давлатов Умед", LeadStatus.contacted, "Рекомендация"), ("Ашурова Камила", LeadStatus.converted, "Telegram")):
        db.add(Lead(club_id=cid, full_name=name, status=st, source=src, phone="+992 98 765 43 21",
                    direction_id=random.choice([basket.id, yoga.id]),
                    trial_at=at(today + timedelta(days=1), 19, 30) if st == LeadStatus.trial else None))

    t = Tournament(club_id=cid, name="Лига 3×3 · осень", format=TournamentFormat.round_robin, direction_id=basket.id,
                   start_date=today - timedelta(days=20), location="Игровой зал, Филиал Сино", points_win=2, points_draw=1)
    db.add(t)
    db.flush()
    for team in ("Тигры", "Ракеты", "Пантеры", "Молния", "Сокол"):
        t.participants.append(TournamentParticipant(tournament_id=t.id, name=team))
    db.flush()
    tournament_svc.generate(db, t)
    db.flush()
    for m in t.matches:
        s1, s2 = random.randint(12, 21), random.randint(8, 21)
        if s1 == s2:
            s1 += 1
        tournament_svc.set_result(t, m, s1, s2, None)

    # ---------- coach applications waiting for the admin
    from app.core.enums import ApplicationStatus
    from app.core.security import hash_password
    from app.models import CoachApplication, User

    for name, email, spec, exp, msg, direction in (
        ("Олимов Фирдавс", "firdavs.coach@grandfit.app", "Бокс и ОФП, КМС", 7, "Хочу открыть детскую группу по боксу 7–10 лет.", groups[0]),
        ("Ахмедова Нигина", "nigina.coach@grandfit.app", "Пилатес и стретчинг", 4, "Есть сертификат международного образца, готова вести утренние группы.", yoga),
    ):
        u = User(club_id=cid, email=email, hashed_password=hash_password("demo1234"), full_name=name,
                 phone="+992 91 777 77 77", role=Role.coach, is_active=False)
        db.add(u)
        db.flush()
        direction_id = direction.direction_id if isinstance(direction, Group) else direction.id
        db.add(CoachApplication(club_id=cid, user_id=u.id, direction_id=direction_id, specialization=spec,
                                experience_years=exp, message=msg, status=ApplicationStatus.pending))
    db.flush()

    for u, title, body, kind in (
        (athlete2_user, "Новый план: Гибкость за 6 недель", "Программа тренировок от Кузнецова Ева", "plan_assigned"),
        (athlete2_user, "Вы в группе «Йога вечер»", "Тренировки: Пн 19:30–20:45, Ср 19:30–20:45, Пт 19:30–20:45, Вс 19:30–20:45", "group_joined"),
        (parent2_user, "Комрон отсутствовал(а) на тренировке", "Баскетбол U-14, вчера", "absence"),
        (admin, "6 абонементов заканчиваются на этой неделе", "Предложите продление в разделе «Абонементы»", "subscription_expiring"),
    ):
        db.add(Notification(club_id=cid, user_id=u.id, title=title, body=body, kind=kind, channels=["in_app"]))
    db.flush()


def seed_club_applications(db) -> int:
    """Two clubs waiting for the platform admin (idempotent: safe to run on an existing database)."""
    from sqlalchemy import select

    from app.api.routes.auth import unique_slug
    from app.core.enums import ClubStatus, Role
    from app.core.security import hash_password
    from app.models import Branch, Club, ClubApplication, User

    demo = [
        ("Titan Fight Club", "Хайдаров Сухроб", "titan.owner@grandfit.app", "+992 93 410 22 18", "Худжанд", "ММА, бокс, кикбоксинг",
         "Зал 300 м², 2 ринга, около 80 спортсменов. Сейчас ведём учёт в тетради — хотим перейти на GrandFit."),
        ("AquaKids", "Мирзоева Зарина", "aquakids.owner@grandfit.app", "+992 90 512 70 03", "Душанбе", "Плавание для детей",
         "Детская школа плавания, арендуем бассейн. 4 тренера, 120 детей."),
    ]
    added = 0
    for club_name, owner, email, phone, city, sports, message in demo:
        if db.scalar(select(User.id).where(User.email == email)):
            continue
        club = Club(name=club_name, slug=unique_slug(db, club_name), email=email, phone=phone, status=ClubStatus.pending)
        db.add(club)
        db.flush()
        db.add(Branch(club_id=club.id, name="Главный филиал"))
        user = User(club_id=club.id, email=email, hashed_password=hash_password("demo1234"), full_name=owner, phone=phone,
                    role=Role.club_admin, is_active=False)
        db.add(user)
        db.flush()
        db.add(ClubApplication(club_id=club.id, user_id=user.id, city=city, sports=sports, message=message))
        added += 1
    return added
