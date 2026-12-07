"""Demo goods for GrandFit Marketplace: three clubs sell sports equipment."""

from decimal import Decimal

from sqlalchemy import select

from app.core.enums import ProductCategory as C
from app.core.enums import ProductStatus
from app.models import Club, Product, User

GLOVES = ["8 oz", "10 oz", "12 oz", "14 oz", "16 oz"]
CLOTHES = ["XS", "S", "M", "L", "XL", "XXL"]

# (name, category, brand, price, old_price, stock, sizes, sold, description)
ARENA = [
    ("Боксёрские перчатки Pro Fight", C.combat, "Everlast", 650, 790, 14, GLOVES[1:], 37,
     "Натуральная кожа, плотная пена с тремя слоями, липучка с широким манжетом. Для спаррингов и мешка."),
    ("Бинты боксёрские 4.5 м", C.combat, "Title", 75, None, 40, [], 64, "Эластичные, с петлёй под большой палец. Пара."),
    ("Шлем для спарринга", C.combat, "Everlast", 520, None, 6, ["S", "M", "L"], 9, "Защита скул и подбородка, регулируемый затылок."),
    ("Капа одночелюстная", C.combat, "Venum", 90, 120, 25, [], 41, "Термопластичная, с футляром."),
    ("Футбольный мяч Pro Match", C.football, "Adidas", 450, None, 18, ["4", "5"], 29, "Термосклейка, FIFA Quality. Для газона и искусственного покрытия."),
    ("Тренировочный мяч", C.football, "Nike", 220, 260, 30, ["3", "4", "5"], 52, "Прочная камера, подходит для детских тренировок."),
    ("Щитки футбольные", C.football, "Puma", 160, None, 12, ["S", "M", "L"], 15, "Лёгкий пластик, мягкая подкладка, фиксаторы на голеностоп."),
    ("Гетры клубные GrandFit", C.football, "GrandFit", 70, None, 50, ["S", "M", "L"], 33, "Цвета клуба, анатомическая пятка."),
    ("Очки для плавания Racing", C.swimming, "Speedo", 180, 220, 20, [], 26, "Антифог, UV-защита, 3 сменные переносицы."),
    ("Шапочка силиконовая", C.swimming, "Arena", 85, None, 35, [], 47, "Не тянет волосы, плотная посадка."),
    ("Форма клуба GrandFit (футболка)", C.clothing, "GrandFit", 190, None, 40, CLOTHES, 58, "Дышащая ткань, логотип клуба. Для тренировок и турниров."),
    ("Спортивный костюм", C.clothing, "Adidas", 890, 1090, 8, CLOTHES[1:], 7, "Олимпийка на молнии и брюки, трикотаж."),
    ("Кроссовки для зала", C.shoes, "Nike", 980, None, 9, ["38", "39", "40", "41", "42", "43", "44"], 11, "Устойчивая подошва для функционального тренинга."),
    ("Коврик для йоги 6 мм", C.fitness, "Reebok", 260, None, 15, [], 19, "Нескользящий TPE, ремешок для переноски."),
    ("Гантели неопреновые 2×3 кг", C.fitness, "Torres", 240, None, 10, [], 14, "Пара, не скользят в руке."),
    ("Скакалка скоростная", C.accessories, "Everlast", 95, None, 22, [], 36, "Стальной трос в оплётке, подшипники."),
    ("Бутылка для воды 750 мл", C.accessories, "GrandFit", 60, None, 60, [], 71, "Без BPA, с клапаном."),
    ("Протеин сывороточный 900 г", C.nutrition, "Optimum Nutrition", 520, 590, 12, ["Шоколад", "Ваниль", "Клубника"], 22, "24 г белка в порции."),
]
CHAMPION = [
    ("Перчатки снарядные", C.combat, "Title", 380, None, 10, ["S/M", "L/XL"], 12, "Для работы на мешке и лапах."),
    ("Лапы боксёрские изогнутые", C.combat, "Venum", 420, 480, 5, [], 6, "Пара, усиленная ручка."),
    ("Мешок боксёрский 30 кг", C.combat, "Everlast", 1450, None, 3, [], 2, "Кожзам, цепи в комплекте."),
    ("Шорты для бокса", C.clothing, "Venum", 260, None, 0, CLOTHES, 9, "Сатин, широкая резинка."),
]
AQUA = [
    ("Очки детские для плавания", C.swimming, "Speedo", 130, None, 16, [], 18, "Мягкий силикон, для детей 4–12 лет."),
    ("Купальник спортивный", C.swimming, "Arena", 540, 640, 7, ["XS", "S", "M", "L"], 5, "Хлорустойчивая ткань."),
    ("Ласты тренировочные", C.swimming, "Mad Wave", 310, None, 9, ["33-35", "36-38", "39-41", "42-44"], 8, "Короткие лопасти для техники."),
    ("Доска для плавания", C.swimming, "Arena", 120, None, 14, [], 10, "EVA-пена."),
]


def _add(db, club_id: int, items) -> None:
    for name, cat, brand, price, old, stock, sizes, sold, desc in items:
        db.add(Product(club_id=club_id, name=name, category=cat, brand=brand, price=Decimal(price),
                       old_price=Decimal(old) if old else None, stock=stock, sizes=sizes, sold=sold, description=desc, images=[]))


def seed_shop(db, *, cid: int) -> None:
    _add(db, cid, ARENA)
    # goods proposed by a club member: one already approved, one waiting for moderation
    member = db.scalar(select(User).where(User.email == "athlete@grandfit.app"))
    if member is not None:
        db.add(Product(club_id=cid, name="Перчатки б/у Venum 12 oz", category=C.combat, brand="Venum", price=Decimal(300),
                       old_price=Decimal(520), stock=1, sizes=["12 oz"], images=[], submitted_by_id=member.id,
                       status=ProductStatus.approved, description="Пользовался полгода, состояние отличное. Отдам в клубе."))
        db.add(Product(club_id=cid, name="Скакалка с подсчётом прыжков", category=C.accessories, brand="Xiaomi", price=Decimal(150),
                       stock=2, sizes=[], images=[], submitted_by_id=member.id, status=ProductStatus.pending,
                       description="Новая, в упаковке."))
    clubs = {c.slug: c for c in db.scalars(select(Club).where(Club.slug.in_(["club-0", "club-1"])))}
    if "club-0" in clubs:
        clubs["club-0"].phone = clubs["club-0"].phone or "+992 92 700 10 10"
        _add(db, clubs["club-0"].id, CHAMPION)
    if "club-1" in clubs:
        clubs["club-1"].phone = clubs["club-1"].phone or "+992 92 700 20 20"
        _add(db, clubs["club-1"].id, AQUA)
    db.flush()
