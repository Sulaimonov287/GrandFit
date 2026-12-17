"""What each person wants to receive by email. Push and in-app always follow the event itself."""

from app.models import User

# category -> (title for the settings screen, description, default for email)
EMAIL_CATEGORIES: dict[str, tuple[str, str, bool]] = {
    "schedule": ("Расписание и запись", "Запись в группу, освободилось место в листе ожидания, пропуски", True),
    "reminders": ("Напоминания о тренировке", "Письмо за час до занятия", False),
    "subscriptions": ("Абонементы и оплаты", "Абонемент заканчивается, продлён, оплата прошла", True),
    "chat": ("Сообщения в чате", "Когда вам пишут, а вы не в сети (не чаще раза в 15 минут)", True),
    "plans": ("Тренировки и питание", "Тренер назначил новый план", True),
    "club": ("Клуб и команда", "Рассылки клуба, заявки тренеров, решения по вашим заявкам", True),
    "shop": ("Магазин", "Ваши товары и заказы", True),
}

# notification kind -> category
KIND_CATEGORY = {
    "group_joined": "schedule",
    "waitlist_promoted": "schedule",
    "absence": "schedule",
    "session_reminder": "reminders",
    "subscription_expiring": "subscriptions",
    "subscription_renewed": "subscriptions",
    "payment_success": "subscriptions",
    "chat": "chat",
    "plan_assigned": "plans",
    "broadcast": "club",
    "coach_approved": "club",
    "coach_application": "club",
    "product_submitted": "shop",
    "product_approved": "shop",
    "product_rejected": "shop",
    "product_sold": "shop",
}


def email_prefs(user: User) -> dict[str, bool]:
    saved = ((user.notify_prefs or {}).get("email") or {}) if isinstance(user.notify_prefs, dict) else {}
    return {key: bool(saved.get(key, default)) for key, (_, _, default) in EMAIL_CATEGORIES.items()}


def wants_email(user: User, kind: str) -> bool:
    """Email goes only to a confirmed address and only for categories the person keeps on."""
    if not user.email or not user.is_active or user.email_verified_at is None:
        return False
    category = KIND_CATEGORY.get(kind)
    if category is None:  # service messages without a category (e.g. club news) follow the address check only
        return True
    return email_prefs(user)[category]


def set_email_prefs(user: User, changes: dict[str, bool]) -> dict[str, bool]:
    current = email_prefs(user)
    for key, value in changes.items():
        if key in current:
            current[key] = bool(value)
    prefs = dict(user.notify_prefs or {})
    prefs["email"] = current
    user.notify_prefs = prefs  # reassign: JSON columns are not change-tracked in place
    return current
