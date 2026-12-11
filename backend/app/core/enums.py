from enum import StrEnum


class Role(StrEnum):
    super_admin = "super_admin"
    club_admin = "club_admin"
    manager = "manager"
    coach = "coach"
    athlete = "athlete"
    parent = "parent"
    home_athlete = "home_athlete"  # trains on their own (at home), registers without a club


class ClubStatus(StrEnum):
    trial = "trial"
    active = "active"
    suspended = "suspended"
    cancelled = "cancelled"
    pending = "pending"  # application to open the club, waiting for the platform admin
    rejected = "rejected"  # application declined by the platform admin


class SportType(StrEnum):
    combat = "combat"  # Бокс, борьба, карате
    team = "team"  # Футбол, баскетбол, волейбол
    cyclic = "cyclic"  # Бег, плавание
    fitness = "fitness"
    other = "other"


class SalaryScheme(StrEnum):
    fixed = "fixed"  # фиксированная ставка за период
    per_session = "per_session"  # за проведённую тренировку
    per_athlete = "per_athlete"  # за каждого пришедшего спортсмена


class AthleteStatus(StrEnum):
    active = "active"
    archived = "archived"


class Gender(StrEnum):
    male = "male"
    female = "female"


class AthleteEventKind(StrEnum):
    injury = "injury"
    achievement = "achievement"
    note = "note"


class GroupLevel(StrEnum):
    beginner = "beginner"
    intermediate = "intermediate"
    advanced = "advanced"
    pro = "pro"


class MemberRole(StrEnum):
    member = "member"
    captain = "captain"
    main = "main"  # основной состав
    reserve = "reserve"  # запас


class TariffKind(StrEnum):
    time = "time"  # по времени
    visits = "visits"  # по количеству занятий
    unlimited = "unlimited"
    personal = "personal"
    family = "family"


class SubscriptionStatus(StrEnum):
    active = "active"
    frozen = "frozen"
    expired = "expired"
    cancelled = "cancelled"


class SessionStatus(StrEnum):
    scheduled = "scheduled"
    done = "done"
    cancelled = "cancelled"


class AttendanceStatus(StrEnum):
    present = "present"
    late = "late"
    absent = "absent"
    excused = "excused"


class CheckInMethod(StrEnum):
    manual = "manual"
    qr = "qr"


class PaymentMethod(StrEnum):
    cash = "cash"
    card = "card"
    online = "online"


class PaymentKind(StrEnum):
    income = "income"
    refund = "refund"


class LeadStatus(StrEnum):
    new = "new"
    contacted = "contacted"
    trial = "trial"
    converted = "converted"
    lost = "lost"


class MetricType(StrEnum):
    number = "number"
    text = "text"
    boolean = "boolean"


class TournamentFormat(StrEnum):
    single_elimination = "single_elimination"  # плей-офф
    round_robin = "round_robin"  # круговая


class TournamentStatus(StrEnum):
    draft = "draft"
    in_progress = "in_progress"
    finished = "finished"


COUNTED_ATTENDANCE = {AttendanceStatus.present, AttendanceStatus.late}
ADMIN_ROLES = (Role.club_admin, Role.manager)
STAFF_ROLES = (Role.club_admin, Role.manager, Role.coach)
# people who use their own athlete profile: plans, «Мой день», AI coach
SELF_ATHLETE_ROLES = (Role.athlete, Role.home_athlete)


class PersonalEventCategory(StrEnum):
    workout = "workout"  # своя тренировка
    meal = "meal"
    sleep = "sleep"
    study = "study"
    work = "work"
    recovery = "recovery"  # массаж, растяжка, баня
    other = "other"


class ApplicationStatus(StrEnum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class TxnStatus(StrEnum):
    pending = "pending"  # checkout created, waiting for the client to pay
    paid = "paid"
    failed = "failed"  # declined by the provider
    cancelled = "cancelled"  # client left / expired
    refunded = "refunded"


class TxnPurpose(StrEnum):
    subscription = "subscription"  # buy a new subscription (абонемент)
    debt = "debt"  # pay (part of) the debt of an existing subscription
    order = "order"  # marketplace order (sports goods)


class ProductCategory(StrEnum):
    combat = "combat"  # перчатки, бинты, шлемы, капы
    football = "football"  # мячи, щитки, гетры, бутсы
    swimming = "swimming"  # очки, шапочки, купальники
    fitness = "fitness"  # гантели, коврики, эспандеры
    clothing = "clothing"  # форма, футболки, костюмы
    shoes = "shoes"
    nutrition = "nutrition"  # спортивное питание
    accessories = "accessories"  # сумки, бутылки, скакалки


class ProductStatus(StrEnum):
    """Moderation of a product submitted by a club member."""

    pending = "pending"  # waiting for the club owner / manager
    approved = "approved"  # published in the marketplace (visible to every club)
    rejected = "rejected"


class OrderStatus(StrEnum):
    new = "new"  # placed, waiting for payment (online) or for pickup payment
    paid = "paid"  # paid online, club prepares it
    ready = "ready"  # ready for pickup / handed to courier
    completed = "completed"  # received by the buyer
    cancelled = "cancelled"


class DeliveryMethod(StrEnum):
    pickup = "pickup"  # забрать в клубе
    courier = "courier"  # доставка по адресу


class OrderPayment(StrEnum):
    card = "card"  # online: Alif / Dushanbe City / Хумо / Visa
    on_pickup = "on_pickup"  # cash/card when receiving


class EmailStatus(StrEnum):
    sent = "sent"  # accepted by the SMTP server
    saved = "saved"  # dev mode: written to the outbox folder
    failed = "failed"
