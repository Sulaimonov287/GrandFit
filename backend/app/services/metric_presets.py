"""Global metric templates available to every club out of the box."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import SportType
from app.models import MetricTemplate


def _m(key, label, unit=None, type_="number", higher=True):
    return {"key": key, "label": label, "unit": unit, "type": type_, "higher_is_better": higher}


PRESETS = [
    {
        "name": "Единоборства",
        "sport_type": SportType.combat,
        "description": "Бокс, борьба, карате, ММА",
        "metrics": [
            _m("wins", "Победы"),
            _m("losses", "Поражения", higher=False),
            _m("draws", "Ничьи"),
            _m("knockouts", "Нокауты"),
            _m("sparrings", "Спарринги"),
            _m("weight", "Вес", "кг", higher=False),
            _m("belt", "Пояс / разряд", type_="text"),
        ],
    },
    {
        "name": "Командные виды",
        "sport_type": SportType.team,
        "description": "Футбол, баскетбол, волейбол, хоккей",
        "metrics": [
            _m("matches", "Матчи"),
            _m("goals", "Голы / очки"),
            _m("assists", "Передачи"),
            _m("rebounds", "Подборы"),
            _m("yellow_cards", "Жёлтые карточки", higher=False),
            _m("red_cards", "Красные карточки", higher=False),
            _m("minutes", "Минуты на поле", "мин"),
        ],
    },
    {
        "name": "Циклические виды",
        "sport_type": SportType.cyclic,
        "description": "Бег, плавание, велоспорт",
        "metrics": [
            _m("distance", "Дистанция", "м"),
            _m("time_sec", "Время", "сек", higher=False),
            _m("pace", "Темп", "мин/км", higher=False),
            _m("heart_rate", "Пульс ср.", "уд/мин", higher=False),
            _m("style", "Стиль / дисциплина", type_="text"),
        ],
    },
    {
        "name": "Фитнес",
        "sport_type": SportType.fitness,
        "description": "Тренажёрный зал, функциональный тренинг",
        "metrics": [
            _m("body_weight", "Вес тела", "кг", higher=False),
            _m("body_fat", "Жир", "%", higher=False),
            _m("bench_press", "Жим лёжа", "кг"),
            _m("squat", "Присед", "кг"),
            _m("deadlift", "Становая тяга", "кг"),
            _m("pull_ups", "Подтягивания", "повт."),
        ],
    },
]


def ensure_presets(db: Session) -> None:
    existing = set(db.scalars(select(MetricTemplate.name).where(MetricTemplate.club_id.is_(None))))
    for preset in PRESETS:
        if preset["name"] not in existing:
            db.add(MetricTemplate(club_id=None, **preset))
    db.commit()
