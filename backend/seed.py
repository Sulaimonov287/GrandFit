"""
Demo data for local development.

    python seed.py          # create demo data (drops and recreates the SQLite DB)

Logins (password for all: demo1234):
    super@grandfit.app    — Super Admin платформы
    athlete2@grandfit.app — Спортсменка (йога), parent2@ — родитель (баскетбол)
    basket@ / yoga@ / swim@grandfit.app — тренеры
    admin@grandfit.app    — Владелец клуба
    coach@grandfit.app    — Тренер
    athlete@grandfit.app  — Спортсмен
    parent@grandfit.app   — Родитель
"""

import random
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import app.models  # noqa: F401
from app.core.database import Base, SessionLocal, engine
from app.core.enums import (
    AthleteEventKind,
    AttendanceStatus,
    ClubStatus,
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
from app.core.security import hash_password
from app.models import (
    ChatMessage,
    ChatThread,
    DailyLog,
    NutritionPlan,
    PersonalEvent,
    TrainingPlan,
    Athlete,
    AthleteEvent,
    Branch,
    Club,
    Coach,
    Expense,
    Group,
    GroupMember,
    Hall,
    Lead,
    MetricTemplate,
    PromoCode,
    SaasPlan,
    SportDirection,
    StatRecord,
    Tariff,
    Tournament,
    TournamentParticipant,
    TrainingSession,
    User,
)
from app.services import attendance as attendance_svc
from app.services import tournaments as tournament_svc
from app.services.home import get_home_club
from app.services.metric_presets import ensure_presets
from app.services.subscriptions import create_subscription, register_payment
from seed_extra import seed_club_applications, seed_extra
from seed_shop import seed_shop

random.seed(42)
PASSWORD = hash_password("demo1234")

FIRST_M = ["Алишер", "Фаррух", "Рустам", "Далер", "Тимур", "Шахзод", "Бехруз", "Сухроб", "Амир", "Иван", "Артём", "Максим"]
FIRST_F = ["Мадина", "Нилуфар", "Зарина", "Сабина", "Анна", "Мария", "Шахноза", "Дильноза"]
LAST = ["Каримов", "Рахимов", "Назаров", "Юсупов", "Саидов", "Иванов", "Петров", "Шарипов", "Хасанов", "Облоков"]


def person(gender: Gender) -> str:
    last = random.choice(LAST)
    if gender == Gender.female:
        return f"{last}а {random.choice(FIRST_F)}"
    return f"{last} {random.choice(FIRST_M)}"


def user(db, email, name, role, club_id=None):
    u = User(email=email, hashed_password=PASSWORD, full_name=name, role=role, club_id=club_id, phone="+992 90 000 00 00",
             email_verified_at=datetime.now())  # demo accounts count as confirmed
    db.add(u)
    db.flush()
    return u


def main() -> None:
    from app.core.config import settings

    settings.EMAIL_EVENTS = False  # never email demo addresses, even when SMTP is configured
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    ensure_presets(db)
    today = date.today()

    # ---------- SaaS platform
    plans = [
        SaasPlan(name="Start", price_month=Decimal("0"), max_athletes=50, max_branches=1, features=["Базовый CRM"]),
        SaasPlan(name="Pro", price_month=Decimal("49"), max_athletes=500, max_branches=5,
                 features=["Финансы", "Статистика", "Турниры"]),
        SaasPlan(name="Business", price_month=Decimal("149"), features=["Всё включено", "API", "Приоритетная поддержка"]),
    ]
    db.add_all(plans)
    db.flush()
    user(db, "super@grandfit.app", "Платформа GrandFit", Role.super_admin)

    # other tenants for super-admin analytics
    for i, (name, st, plan) in enumerate(
        [("Champion Boxing", ClubStatus.active, plans[1]), ("AquaLife Swim", ClubStatus.active, plans[2]),
         ("Kids Football Academy", ClubStatus.trial, plans[0]), ("Iron Gym", ClubStatus.suspended, plans[1])]
    ):
        c = Club(name=name, slug=f"club-{i}", status=st, plan_id=plan.id, email=f"info{i}@example.com")
        c.created_at = datetime.now() - timedelta(days=30 * (i + 1))
        db.add(c)

    # ---------- Demo club
    club = Club(
        name="GrandFit Arena",
        slug="grandfit-arena",
        description="Многопрофильный спортивный клуб: бокс, футбол, плавание и фитнес для детей и взрослых.",
        phone="+992 90 123 45 67",
        email="hello@grandfit.app",
        website="https://grandfit.app",
        status=ClubStatus.active,
        plan_id=plans[1].id,
        plan_expires_at=today + timedelta(days=180),
    )
    club.created_at = datetime.now() - timedelta(days=200)
    db.add(club)
    db.flush()
    cid = club.id

    admin = user(db, "admin@grandfit.app", "Гульматов Мурод", Role.club_admin, cid)
    user(db, "manager@grandfit.app", "Сафарова Лола", Role.manager, cid)

    hours = {d: "07:00-22:00" for d in ("mon", "tue", "wed", "thu", "fri", "sat")} | {"sun": "09:00-18:00"}
    b1 = Branch(club_id=cid, name="Центральный филиал", address="г. Душанбе, пр. Рудаки 100", phone="+992 90 111 11 11",
                opening_hours=hours)
    b2 = Branch(club_id=cid, name="Филиал Сино", address="г. Душанбе, ул. Сино 45", phone="+992 90 222 22 22",
                opening_hours=hours)
    db.add_all([b1, b2])
    db.flush()

    halls = {
        "ring": Hall(club_id=cid, branch_id=b1.id, name="Ринг", capacity=20, equipment=["Ринг", "Груши", "Лапы"]),
        "field": Hall(club_id=cid, branch_id=b2.id, name="Футбольное поле", capacity=30, equipment=["Ворота", "Мячи"]),
        "pool": Hall(club_id=cid, branch_id=b1.id, name="Бассейн 25м", capacity=24, equipment=["6 дорожек"]),
        "gym": Hall(club_id=cid, branch_id=b1.id, name="Тренажёрный зал", capacity=40, equipment=["Штанги", "Тренажёры"]),
    }
    db.add_all(halls.values())

    dirs = {
        "box": SportDirection(club_id=cid, name="Бокс", sport_type=SportType.combat, color="#ef4444"),
        "foot": SportDirection(club_id=cid, name="Футбол", sport_type=SportType.team, color="#22c55e"),
        "swim": SportDirection(club_id=cid, name="Плавание", sport_type=SportType.cyclic, color="#0ea5e9"),
        "fit": SportDirection(club_id=cid, name="Фитнес", sport_type=SportType.fitness, color="#a855f7"),
    }
    db.add_all(dirs.values())
    db.flush()

    # ---------- Coaches
    coach_user = user(db, "coach@grandfit.app", "Назаров Рустам", Role.coach, cid)
    swim_user = user(db, "swim@grandfit.app", "Иванова Анна", Role.coach, cid)
    coaches = {
        "box": Coach(club_id=cid, user_id=coach_user.id, full_name="Назаров Рустам", specialization="Бокс, КМС",
                     experience_years=12, salary_scheme=SalaryScheme.per_session, salary_rate=Decimal("150"),
                     certificates=["Тренер высшей категории"], phone="+992 90 333 33 33"),
        "foot": Coach(club_id=cid, full_name="Юсупов Фаррух", specialization="Футбол, лицензия UEFA C",
                      experience_years=8, salary_scheme=SalaryScheme.per_athlete, salary_rate=Decimal("20")),
        "swim": Coach(club_id=cid, user_id=swim_user.id, full_name="Иванова Анна", specialization="Плавание, МС",
                      experience_years=10, salary_scheme=SalaryScheme.fixed, salary_rate=Decimal("4500")),
        "fit": Coach(club_id=cid, full_name="Саидов Тимур", specialization="Фитнес, функциональный тренинг",
                     experience_years=5, salary_scheme=SalaryScheme.per_session, salary_rate=Decimal("120")),
    }
    for key, c in coaches.items():
        c.directions = [dirs[key]]
        c.branches = [b2 if key == "foot" else b1]
    db.add_all(coaches.values())
    db.flush()

    # ---------- Groups
    groups = [
        Group(club_id=cid, name="Бокс Юниоры", direction_id=dirs["box"].id, coach_id=coaches["box"].id,
              hall_id=halls["ring"].id, branch_id=b1.id, level=GroupLevel.beginner, age_min=10, age_max=15, capacity=15),
        Group(club_id=cid, name="Бокс Pro", direction_id=dirs["box"].id, coach_id=coaches["box"].id,
              hall_id=halls["ring"].id, branch_id=b1.id, level=GroupLevel.pro, age_min=16, capacity=12),
        Group(club_id=cid, name="Футбол U-12", direction_id=dirs["foot"].id, coach_id=coaches["foot"].id,
              hall_id=halls["field"].id, branch_id=b2.id, level=GroupLevel.intermediate, age_min=9, age_max=12,
              capacity=22, is_team=True),
        Group(club_id=cid, name="Плавание дети", direction_id=dirs["swim"].id, coach_id=coaches["swim"].id,
              hall_id=halls["pool"].id, branch_id=b1.id, level=GroupLevel.beginner, age_min=6, age_max=12, capacity=12),
        Group(club_id=cid, name="Фитнес утро", direction_id=dirs["fit"].id, coach_id=coaches["fit"].id,
              hall_id=halls["gym"].id, branch_id=b1.id, level=GroupLevel.intermediate, age_min=18, capacity=20),
    ]
    db.add_all(groups)
    db.flush()

    # ---------- Tariffs & promo
    tariffs = {
        "box12": Tariff(club_id=cid, name="Бокс · 12 занятий", kind=TariffKind.visits, direction_id=dirs["box"].id,
                        duration_days=30, visits_count=12, price=Decimal("400"), freeze_days_allowed=7),
        "foot_m": Tariff(club_id=cid, name="Футбол · месяц", kind=TariffKind.time, direction_id=dirs["foot"].id,
                         duration_days=30, price=Decimal("350"), freeze_days_allowed=7),
        "swim8": Tariff(club_id=cid, name="Плавание · 8 занятий", kind=TariffKind.visits, direction_id=dirs["swim"].id,
                        duration_days=30, visits_count=8, price=Decimal("320"), freeze_days_allowed=5),
        "unlim": Tariff(club_id=cid, name="Безлимит · месяц", kind=TariffKind.unlimited, duration_days=30,
                        price=Decimal("600"), freeze_days_allowed=10),
        "year": Tariff(club_id=cid, name="Фитнес · год", kind=TariffKind.time, direction_id=dirs["fit"].id,
                       duration_days=365, price=Decimal("4800"), freeze_days_allowed=30),
        "pers": Tariff(club_id=cid, name="Персональная тренировка", kind=TariffKind.personal, duration_days=14,
                       visits_count=1, price=Decimal("150")),
        "family": Tariff(club_id=cid, name="Семейный · месяц", kind=TariffKind.family, duration_days=30,
                         price=Decimal("1000"), max_members=4, freeze_days_allowed=7),
    }
    db.add_all(tariffs.values())
    db.add(PromoCode(club_id=cid, code="WELCOME10", discount_percent=10, valid_until=today + timedelta(days=60)))
    db.add(PromoCode(club_id=cid, code="FAMILY20", discount_percent=20, max_uses=50))
    db.flush()

    group_tariff = ["box12", "box12", "foot_m", "swim8", "unlim"]

    # ---------- Athletes
    athletes: list[Athlete] = []
    athlete_user = user(db, "athlete@grandfit.app", "Каримов Алишер", Role.athlete, cid)
    parent_user = user(db, "parent@grandfit.app", "Рахимова Мадина", Role.parent, cid)

    for i in range(40):
        gi = i % len(groups)
        g = groups[gi]
        gender = Gender.female if random.random() < 0.35 else Gender.male
        age_min = g.age_min or 18
        age_max = g.age_max or 40
        age = random.randint(age_min, age_max)
        a = Athlete(
            club_id=cid,
            full_name=person(gender),
            gender=gender,
            birth_date=today - timedelta(days=age * 365 + random.randint(0, 300)),
            phone=f"+992 9{random.randint(0, 9)} {random.randint(100, 999)} {random.randint(10, 99)} {random.randint(10, 99)}",
            branch_id=g.branch_id,
            goal=random.choice(["Похудение", "Соревнования", "Общая физподготовка", "Здоровье", None]),
            medical_cert_until=today + timedelta(days=random.randint(-20, 300)),
        )
        a.created_at = datetime.now() - timedelta(days=random.randint(5, 180))
        if i == 0:
            a.full_name = "Каримов Алишер"
            a.user_id = athlete_user.id
            a.gender = Gender.male
        if i == 3:
            a.full_name = "Рахимов Амир"
        db.add(a)
        db.flush()
        if i in (3, 8):
            a.parents.append(parent_user)
        role = MemberRole.member
        if g.is_team:
            role = MemberRole.captain if i == 2 else random.choice([MemberRole.main, MemberRole.main, MemberRole.reserve])
        db.add(GroupMember(group_id=g.id, athlete_id=a.id, role=role,
                           jersey_number=random.randint(1, 30) if g.is_team else None))
        athletes.append(a)

        # history of subscriptions (previous month + current)
        tariff = tariffs[group_tariff[gi]]
        prev = create_subscription(db, club_id=cid, athlete=a, tariff=tariff, start_date=today - timedelta(days=45))
        register_payment(db, club_id=cid, amount=prev.price, method=random.choice(list(PaymentMethod)),
                         subscription=prev, created_by=admin, paid_at=datetime.now() - timedelta(days=45))
        if random.random() < 0.85:
            start = today - timedelta(days=random.randint(0, 20))
            cur = create_subscription(db, club_id=cid, athlete=a, tariff=tariff, start_date=start,
                                      promo_code="WELCOME10" if random.random() < 0.15 else None)
            paid = cur.price if random.random() < 0.8 else (cur.price / 2).quantize(Decimal("1"))
            register_payment(db, club_id=cid, amount=paid, method=random.choice(list(PaymentMethod)),
                             subscription=cur, created_by=admin,
                             paid_at=datetime.combine(start, time(random.randint(9, 20), random.randint(0, 59))))
    db.flush()

    # older revenue for the finance chart (months 2..5 ago)
    for m in range(2, 6):
        for _ in range(random.randint(25, 40)):
            a = random.choice(athletes)
            register_payment(db, club_id=cid, amount=Decimal(random.choice([320, 350, 400, 600])),
                             method=random.choice(list(PaymentMethod)), athlete_id=a.id, note="Оплата абонемента",
                             paid_at=datetime.now() - timedelta(days=30 * m + random.randint(0, 25)))

    # ---------- Expenses
    for m in range(0, 6):
        base = today.replace(day=1) - timedelta(days=30 * m)
        for cat, amount in (("Аренда", 6000), ("Коммунальные услуги", 1200), ("Инвентарь", random.randint(300, 1500)),
                            ("Маркетинг", random.randint(200, 900))):
            db.add(Expense(club_id=cid, category=cat, amount=Decimal(amount), expense_date=base + timedelta(days=4),
                           branch_id=b1.id))

    # ---------- Schedule: 3 weeks back, 2 weeks ahead
    slots = [
        (groups[0], [0, 2, 4], time(16, 0), time(17, 30)),
        (groups[1], [0, 2, 4], time(18, 0), time(19, 30)),
        (groups[2], [1, 3, 5], time(15, 0), time(16, 30)),
        (groups[3], [1, 3], time(10, 0), time(11, 0)),
        (groups[4], [0, 1, 2, 3, 4], time(7, 30), time(8, 30)),
    ]
    start_day = today - timedelta(days=21)
    sessions: list[TrainingSession] = []
    for offset in range(36):
        day = start_day + timedelta(days=offset)
        for g, weekdays, t1, t2 in slots:
            if day.weekday() in weekdays:
                s = TrainingSession(club_id=cid, group_id=g.id, direction_id=g.direction_id, coach_id=g.coach_id,
                                    hall_id=g.hall_id, title=g.name, start_at=datetime.combine(day, t1),
                                    end_at=datetime.combine(day, t2), capacity=g.capacity)
                db.add(s)
                sessions.append(s)
    db.flush()

    # attendance for past sessions
    members_by_group: dict[int, list[Athlete]] = {}
    for a, gi in zip(athletes, [i % len(groups) for i in range(len(athletes))], strict=True):
        members_by_group.setdefault(groups[gi].id, []).append(a)
    now = datetime.now()
    # own generator: how many sessions are already over depends on the time of day, and it
    # must not shift the shared random sequence (names generated later stay the same)
    att_rng = random.Random(7)
    for s in sessions:
        if s.end_at > now:
            continue
        for a in members_by_group.get(s.group_id, []):
            r = att_rng.random()
            st = AttendanceStatus.present if r < 0.78 else AttendanceStatus.late if r < 0.85 else AttendanceStatus.absent
            att, _ = attendance_svc.mark(db, club_id=cid, athlete=a, session=s, status=st, user=admin)
            att.checked_at = s.start_at + timedelta(minutes=att_rng.randint(-10, 10))
    db.flush()

    # ---------- Stats
    templates = {t.sport_type: t for t in db.query(MetricTemplate).filter(MetricTemplate.club_id.is_(None))}
    for a, gi in zip(athletes, [i % len(groups) for i in range(len(athletes))], strict=True):
        direction_key = ["box", "box", "foot", "swim", "fit"][gi]
        for w in range(6):
            day = today - timedelta(days=7 * (5 - w))
            if direction_key == "box":
                vals = {"wins": random.randint(0, 2), "losses": random.randint(0, 1), "sparrings": random.randint(1, 4),
                        "weight": round(random.uniform(45, 80), 1)}
                t = templates[SportType.combat]
            elif direction_key == "foot":
                vals = {"matches": 1, "goals": random.choice([0, 0, 1, 1, 2, 3]), "assists": random.randint(0, 2),
                        "yellow_cards": random.choice([0, 0, 0, 1]), "minutes": random.randint(30, 60)}
                t = templates[SportType.team]
            elif direction_key == "swim":
                vals = {"distance": random.choice([400, 600, 800, 1000]), "time_sec": random.randint(35, 60) - w,
                        "style": "Вольный стиль"}
                t = templates[SportType.cyclic]
            else:
                vals = {"body_weight": round(85 - w * 0.6 + random.uniform(-0.5, 0.5), 1),
                        "body_fat": round(24 - w * 0.4, 1), "bench_press": 60 + w * 2.5, "squat": 80 + w * 5}
                t = templates[SportType.fitness]
            db.add(StatRecord(club_id=cid, athlete_id=a.id, template_id=t.id, recorded_on=day, values=vals,
                              recorded_by_id=admin.id))

    # ---------- History events
    db.add(AthleteEvent(club_id=cid, athlete_id=athletes[0].id, kind=AthleteEventKind.achievement,
                        title="1 место — Первенство города по боксу", event_date=today - timedelta(days=40)))
    db.add(AthleteEvent(club_id=cid, athlete_id=athletes[0].id, kind=AthleteEventKind.injury,
                        title="Ушиб кисти", description="Восстановление 2 недели", event_date=today - timedelta(days=90)))

    # ---------- CRM leads
    for name, st, src in (
        ("Шарипов Бехруз", LeadStatus.new, "Instagram"), ("Петрова Мария", LeadStatus.contacted, "Сайт клуба"),
        ("Хасанов Сухроб", LeadStatus.trial, "Рекомендация"), ("Облоков Амир", LeadStatus.new, "Instagram"),
        ("Иванов Максим", LeadStatus.lost, "Реклама"), ("Саидова Зарина", LeadStatus.trial, "Сайт клуба"),
    ):
        db.add(Lead(club_id=cid, full_name=name, status=st, source=src, phone="+992 93 555 55 55",
                    direction_id=random.choice(list(dirs.values())).id,
                    trial_at=datetime.combine(today + timedelta(days=2), time(17, 0)) if st == LeadStatus.trial else None))

    # ---------- Tournament
    t = Tournament(club_id=cid, name="Кубок GrandFit по боксу", format=TournamentFormat.single_elimination,
                   direction_id=dirs["box"].id, start_date=today, location="Ринг, Центральный филиал")
    db.add(t)
    db.flush()
    boxers = [a for a, gi in zip(athletes, [i % len(groups) for i in range(len(athletes))], strict=True) if gi in (0, 1)]
    for seed, a in enumerate(boxers[:6], start=1):
        t.participants.append(TournamentParticipant(tournament_id=t.id, name=a.full_name, athlete_id=a.id, seed=seed))
    db.flush()
    tournament_svc.generate(db, t)
    db.flush()
    for m in [m for m in t.matches if m.round == 1 and not m.is_bye][:1]:
        tournament_svc.set_result(t, m, 3, 1, None)

    rr = Tournament(club_id=cid, name="Лига U-12 (круговая)", format=TournamentFormat.round_robin,
                    direction_id=dirs["foot"].id, start_date=today - timedelta(days=7))
    db.add(rr)
    db.flush()
    for name in ("GrandFit U-12", "Барс", "Памир Juniors", "Олимп"):
        rr.participants.append(TournamentParticipant(tournament_id=rr.id, name=name))
    db.flush()
    tournament_svc.generate(db, rr)
    db.flush()
    for m in rr.matches[:3]:
        tournament_svc.set_result(rr, m, random.randint(0, 4), random.randint(0, 3), None)

    seed_wellness(db, cid, athletes[0], coach_user, athlete_user, parent_user, swim_user, today)
    seed_extra(db, cid=cid, today=today, admin=admin, make_user=lambda *a: user(db, *a), b1=b1, b2=b2,
               hall_ring=halls["ring"], hall_gym=halls["gym"], coach_user=coach_user, athletes=athletes,
               groups=groups, sessions=sessions)
    seed_club_applications(db)
    seed_shop(db, cid=cid)

    # someone who trains at home, without a club
    home = get_home_club(db)
    home_user = user(db, "home@grandfit.app", "Рахимов Сино", Role.home_athlete, home.id)
    db.add(Athlete(club_id=home.id, user_id=home_user.id, full_name=home_user.full_name, email=home_user.email,
                   gender=Gender.male, birth_date=date(today.year - 24, 3, 14), goal="Похудеть на 6 кг и подтянуть форму дома"))

    db.commit()
    db.close()
    print("✔ Demo data created. Login: admin@grandfit.app / demo1234")


def seed_wellness(db, cid, athlete, coach_user, athlete_user, parent_user, swim_user, today):
    """Training program, nutrition plan, personal planner, wellness log and chats for the demo athlete."""
    ex = lambda name, sets=None, reps=None, weight=None, rest=None, notes=None: {  # noqa: E731
        "name": name, "sets": sets, "reps": reps, "weight": weight, "rest_sec": rest, "notes": notes}
    db.add(TrainingPlan(
        club_id=cid, athlete_id=athlete.id, author_id=coach_user.id, title="Подготовка к первенству города",
        goal="Выносливость + скорость ударов", level="Средний", start_date=today - timedelta(days=14),
        end_date=today + timedelta(days=45),
        notes="Перед каждой тренировкой — 10 минут разминки. Пить воду между раундами.",
        days=[
            {"weekday": 0, "title": "Техника + скорость", "exercises": [
                ex("Скакалка", 3, "3 мин", rest=60), ex("Бой с тенью", 4, "3 мин", rest=60, notes="Акцент на джеб"),
                ex("Работа на лапах", 5, "2 мин", rest=60), ex("Пресс", 3, "20")]},
            {"weekday": 2, "title": "Силовая + ОФП", "exercises": [
                ex("Приседания со штангой", 4, "8-10", "50 кг", 90), ex("Отжимания", 4, "20", rest=60),
                ex("Подтягивания", 4, "8", "собств. вес", 90), ex("Планка", 3, "60 сек", rest=45)]},
            {"weekday": 4, "title": "Спарринг", "exercises": [
                ex("Разминка", 1, "15 мин"), ex("Спарринг", 5, "3 мин", rest=60), ex("Заминка + растяжка", 1, "10 мин")]},
            {"weekday": 5, "title": "Кросс", "exercises": [ex("Бег", 1, "5 км", notes="Пульс 140-150"), ex("Растяжка", 1, "15 мин")]},
        ],
    ))
    food = lambda f, g, k, p, fa, c: {"food": f, "grams": g, "kcal": k, "protein": p, "fat": fa, "carbs": c}  # noqa: E731
    db.add(NutritionPlan(
        club_id=cid, athlete_id=athlete.id, author_id=coach_user.id, title="Рацион: набор формы",
        goal="Поддержание веса 64 кг", calories=2600, protein=150, fat=80, carbs=320, water_ml=2500,
        notes="Последний приём пищи за 2 часа до сна.",
        meals=[
            {"name": "Завтрак", "time": "08:00", "items": [food("Овсянка на молоке", 250, 330, 12, 9, 50),
                                                           food("Яйца", 120, 186, 15, 13, 1), food("Банан", 120, 107, 1, 0, 27)]},
            {"name": "Обед", "time": "13:00", "items": [food("Рис", 200, 260, 5, 1, 57), food("Куриная грудка", 200, 330, 62, 7, 0),
                                                        food("Овощной салат", 200, 90, 3, 5, 9)]},
            {"name": "Перекус", "time": "16:00", "items": [food("Творог 5%", 200, 242, 34, 10, 6), food("Орехи", 30, 185, 5, 17, 4)]},
            {"name": "Ужин", "time": "20:00", "items": [food("Гречка", 180, 198, 8, 2, 38), food("Рыба (лосось)", 180, 374, 36, 25, 0)]},
        ],
    ))
    at = lambda d, h, m=0: datetime.combine(d, time(h, m))  # noqa: E731
    for offset in (0, 1, 2):
        d = today + timedelta(days=offset)
        db.add_all([
            PersonalEvent(club_id=cid, athlete_id=athlete.id, title="Школа", category="study", start_at=at(d, 8), end_at=at(d, 13)),
            PersonalEvent(club_id=cid, athlete_id=athlete.id, title="Домашнее задание", category="study", start_at=at(d, 14, 30), end_at=at(d, 15, 30)),
            PersonalEvent(club_id=cid, athlete_id=athlete.id, title="Сон", category="sleep", start_at=at(d, 22, 30), end_at=at(d, 23, 59)),
        ])
    db.add(PersonalEvent(club_id=cid, athlete_id=athlete.id, title="Растяжка и массаж", category="recovery",
                         start_at=at(today, 19, 45), end_at=at(today, 20, 30)))
    for i in range(14, 0, -1):
        d = today - timedelta(days=i)
        db.add(DailyLog(club_id=cid, athlete_id=athlete.id, log_date=d, water_ml=random.choice([1500, 2000, 2250, 2500, 2750]),
                        sleep_hours=round(random.uniform(6.5, 9), 1), mood=random.randint(3, 5),
                        weight=round(64.8 - (14 - i) * 0.05 + random.uniform(-0.2, 0.2), 1), completed=[]))

    def thread(u1, u2, lines):
        a, b = sorted((u1.id, u2.id))
        t = ChatThread(club_id=cid, user_a_id=a, user_b_id=b)
        db.add(t)
        db.flush()
        base = datetime.now() - timedelta(hours=len(lines) * 2)
        for n, (sender, body) in enumerate(lines):
            db.add(ChatMessage(thread_id=t.id, sender_id=sender.id, body=body, created_at=base + timedelta(hours=n * 2),
                               read_at=base + timedelta(hours=n * 2, minutes=5) if n < len(lines) - 1 else None))
        t.last_message_at = base + timedelta(hours=(len(lines) - 1) * 2)

    thread(athlete_user, coach_user, [
        (athlete_user, "Здравствуйте, Рустам! Можно в пятницу прийти на спарринг пораньше?"),
        (coach_user, "Привет, Алишер! Да, приходи к 17:30 — разомнёмся отдельно."),
        (athlete_user, "Спасибо! А по рациону — можно заменить рыбу на говядину?"),
        (coach_user, "Можно, 180 г отварной говядины. Я обновил тебе программу на неделю, посмотри в разделе «Тренировки и питание» 💪"),
    ])
    thread(parent_user, swim_user, [
        (parent_user, "Добрый день! Как успехи у Амира в плавании?"),
        (swim_user, "Здравствуйте! Амир молодец — уже уверенно проплывает 400 м вольным стилем."),
    ])


if __name__ == "__main__":
    main()
