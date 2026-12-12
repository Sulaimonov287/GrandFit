"""Create (or update) a platform super admin.

    python create_superuser.py <email> <password> ["Full name"] [--if-missing]

If the email already exists, the account becomes a super admin and gets the new password
(with --if-missing an existing account is left untouched).
"""

import sys

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.enums import Role
from app.core.security import hash_password
from app.models import User


def main() -> None:
    if_missing = "--if-missing" in sys.argv
    sys.argv = [a for a in sys.argv if a != "--if-missing"]
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    email, password = sys.argv[1].strip().lower(), sys.argv[2]
    name = sys.argv[3] if len(sys.argv) > 3 else "Администратор"
    try:
        validate_email(email, check_deliverability=False)
    except EmailNotValidError as e:
        sys.exit(f"Неверный email: {e}")
    if len(password) < 6:
        sys.exit("Пароль должен быть не короче 6 символов")
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        created = user is None
        if not created and if_missing:
            print(f"{email} already exists, left unchanged")
            return
        if created:
            user = User(email=email, full_name=name)
            db.add(user)
        elif len(sys.argv) > 3:
            user.full_name = name
        user.role, user.club_id, user.is_active = Role.super_admin, None, True
        user.hashed_password = hash_password(password)
        db.commit()
        print(f"{'Создан' if created else 'Обновлён'} суперадмин #{user.id}: {email}")


if __name__ == "__main__":
    main()
