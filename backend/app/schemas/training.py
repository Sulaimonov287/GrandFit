from datetime import date, datetime, time

from pydantic import Field, model_validator

from app.core.enums import AttendanceStatus, CheckInMethod, GroupLevel, MemberRole, SessionStatus
from app.schemas.common import Schema, partial_model


# ---------- Groups ----------
class GroupBase(Schema):
    name: str = Field(min_length=1, max_length=120)
    direction_id: int
    branch_id: int | None = None
    coach_id: int | None = None
    hall_id: int | None = None
    level: GroupLevel = GroupLevel.beginner
    age_min: int | None = Field(default=None, ge=0)
    age_max: int | None = Field(default=None, ge=0)
    capacity: int = Field(default=20, ge=1)
    is_team: bool = False
    description: str | None = None
    is_active: bool = True


GroupUpdate = partial_model(GroupBase)


class AthleteMini(Schema):
    id: int
    full_name: str
    photo_url: str | None = None
    birth_date: date | None = None


class GroupMemberRead(Schema):
    id: int
    athlete_id: int
    role: MemberRole
    jersey_number: int | None = None
    joined_at: date
    athlete: AthleteMini


class GroupRead(GroupBase):
    id: int
    members_count: int = 0
    created_at: datetime


class GroupDetail(GroupRead):
    members: list[GroupMemberRead] = []


class GroupMemberAdd(Schema):
    athlete_id: int
    role: MemberRole = MemberRole.member
    jersey_number: int | None = None


class GroupMemberUpdate(Schema):
    role: MemberRole | None = None
    jersey_number: int | None = None


class TransferIn(Schema):
    athlete_id: int
    to_group_id: int


# ---------- Sessions / Schedule ----------
class SessionBase(Schema):
    title: str = Field(min_length=1, max_length=160)
    group_id: int | None = None
    direction_id: int | None = None
    coach_id: int | None = None
    hall_id: int | None = None
    start_at: datetime
    end_at: datetime
    capacity: int | None = Field(default=None, ge=1)
    is_public: bool = True
    notes: str | None = None

    @model_validator(mode="after")
    def _check_time(self):
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        return self


class SessionCreate(SessionBase):
    pass


class SessionUpdate(Schema):
    title: str | None = None
    coach_id: int | None = None
    hall_id: int | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    capacity: int | None = None
    is_public: bool | None = None
    status: SessionStatus | None = None
    notes: str | None = None


class SessionRead(SessionBase):
    id: int
    status: SessionStatus
    booked_count: int = 0
    attended_count: int = 0
    # seats: capacity minus group members and bookings (None = unlimited)
    free_seats: int | None = None
    waitlist_count: int = 0
    # for athletes / parents: their own booking and place in the waitlist
    my_booked: bool = False
    my_waitlist_position: int | None = None


class BulkSessionCreate(Schema):
    """Создание повторяющегося расписания: например, Пн/Ср/Пт 18:00-19:30 на месяц."""

    group_id: int
    title: str | None = None
    hall_id: int | None = None
    coach_id: int | None = None
    weekdays: list[int] = Field(min_length=1, description="0=Пн ... 6=Вс")
    start_time: time
    end_time: time
    date_from: date
    date_to: date

    @model_validator(mode="after")
    def _check(self):
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        if self.date_to < self.date_from:
            raise ValueError("date_to must be >= date_from")
        if (self.date_to - self.date_from).days > 366:
            raise ValueError("Range is limited to one year")
        if any(d < 0 or d > 6 for d in self.weekdays):
            raise ValueError("weekdays must be in 0..6")
        return self


class BulkSessionResult(Schema):
    created: int
    skipped: list[dict]


# ---------- Attendance ----------
class AttendanceMarkItem(Schema):
    athlete_id: int
    status: AttendanceStatus
    note: str | None = None


class AttendanceBulkMark(Schema):
    items: list[AttendanceMarkItem]


class AttendanceRead(Schema):
    id: int
    session_id: int | None = None
    athlete_id: int
    subscription_id: int | None = None
    status: AttendanceStatus
    method: CheckInMethod
    checked_at: datetime
    note: str | None = None
    athlete: AthleteMini


class RosterItem(Schema):
    athlete: AthleteMini
    source: str  # group | booking
    attendance_status: AttendanceStatus | None = None
    has_subscription: bool
    visits_left: int | None = None


class ScanIn(Schema):
    qr_token: str
    session_id: int | None = None


class ScanResult(Schema):
    ok: bool
    message: str
    athlete: AthleteMini | None = None
    session_title: str | None = None
    visits_left: int | None = None
    subscription_end: date | None = None
    warning: str | None = None
