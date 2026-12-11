"""
Home training: people who train on their own register without a club.

Every account needs a tenant, so they all live in one hidden service space «GrandFit Home».
Nobody manages it: each home athlete sees only their own profile, plans and day log
(the same per-athlete rules as club members), and the space is never shown in club
directories, the marketplace or the platform's club list.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ClubStatus
from app.models import Club

HOME_CLUB_SLUG = "grandfit-home"


def get_home_club(db: Session) -> Club:
    club = db.scalar(select(Club).where(Club.slug == HOME_CLUB_SLUG))
    if club is None:
        club = Club(
            name="GrandFit Home",
            slug=HOME_CLUB_SLUG,
            description="Служебное пространство для тех, кто тренируется самостоятельно.",
            status=ClubStatus.active,
        )
        db.add(club)
        db.flush()
    return club


def is_home_club(club_id: int | None, db: Session) -> bool:
    return club_id is not None and db.scalar(select(Club.slug).where(Club.id == club_id)) == HOME_CLUB_SLUG


# filter for queries that list real clubs
NOT_HOME = Club.slug != HOME_CLUB_SLUG
