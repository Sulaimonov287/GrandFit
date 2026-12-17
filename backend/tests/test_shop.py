import json

import pytest
from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.models import Payment, PaymentEvent
from app.services.payments.providers import get_provider
from tests.conftest import API, _login, email_code

OK_CARD = {"card_number": "9762 0000 0005 1234", "exp": "12/30", "cvc": "123"}
DECLINE_CARD = {"card_number": "9762 0000 0007 0002", "exp": "12/30", "cvc": "123"}
BUYER = {"buyer_name": "Покупатель Тест", "phone": "+992 900 00 00 01"}


def _product(client, name):
    return next(p for p in client.get(f"{API}/public/shop/products", params={"q": name}).json() if p["name"] == name)


def _token(url):
    return url.removeprefix("/pay/")


@pytest.fixture(autouse=True)
def _signed_in_buyer(client):
    """Buying needs an account: requests in these tests go as a signed-in parent unless they pass their own headers."""
    client.headers["Authorization"] = _login(client, "parent@grandfit.app")["Authorization"]
    yield
    client.headers.pop("Authorization", None)


def test_guest_can_browse_but_not_buy(client):
    client.headers.pop("Authorization", None)
    p = client.get(f"{API}/public/shop/products").json()[0]
    assert client.get(f"{API}/public/shop/products/{p['id']}").status_code == 200
    r = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": p["id"]}], "payment": "on_pickup"})
    assert r.status_code == 401 and r.json()["detail"] == "Сначала войдите в систему"
    assert client.post(f"{API}/public/shop/orders/whatever/pay", json={"provider": "alif"}).status_code == 401
    # even a half-filled form gets the same answer: sign in first
    assert client.post(f"{API}/public/shop/orders", json={"buyer_name": "x"}).json()["detail"] == "Сначала войдите в систему"


# ---------------------------------------------------------------- catalog
def test_catalog(client):
    cats = {c["value"]: c["count"] for c in client.get(f"{API}/public/shop/categories").json()}
    assert cats["combat"] >= 5 and cats["football"] >= 4

    gloves = client.get(f"{API}/public/shop/products", params={"category": "combat"}).json()
    assert gloves and all(p["category"] == "combat" for p in gloves)
    assert {p["seller"]["slug"] for p in gloves} >= {"grandfit-arena", "club-0"}

    balls = client.get(f"{API}/public/shop/products", params={"q": "мяч"}).json()
    assert any("мяч" in p["name"].lower() for p in balls)
    cheap = client.get(f"{API}/public/shop/products", params={"price_max": 100, "sort": "price_asc"}).json()
    prices = [p["price"] for p in cheap]
    assert prices == sorted(prices) and max(prices) <= 100
    sale = client.get(f"{API}/public/shop/products", params={"on_sale": True}).json()
    assert sale and all(p["discount_percent"] > 0 for p in sale)
    instock = client.get(f"{API}/public/shop/products", params={"in_stock": True}).json()
    assert all(p["stock"] > 0 for p in instock)
    assert {s["slug"] for s in client.get(f"{API}/public/shop/sellers").json()} >= {"grandfit-arena", "club-0", "club-1"}
    # suspended club's goods are never listed
    assert all(p["seller"]["slug"] != "club-3" for p in client.get(f"{API}/public/shop/products").json())


# ---------------------------------------------------------------- orders + online payment
def test_order_paid_by_card(client, admin):
    gloves = _product(client, "Боксёрские перчатки Pro Fight")
    wraps = _product(client, "Бинты боксёрские 4.5 м")
    body = {**BUYER, "items": [{"product_id": gloves["id"], "size": "12 oz", "qty": 1}, {"product_id": wraps["id"], "qty": 2}],
            "payment": "card", "provider": "alif"}

    # size is required for gloves
    bad = client.post(f"{API}/public/shop/orders", json={**body, "items": [{"product_id": gloves["id"], "qty": 1}]})
    assert bad.status_code == 400

    r = client.post(f"{API}/public/shop/orders", json=body, headers={"Idempotency-Key": "order-1"})
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["total"] == gloves["price"] + 2 * wraps["price"] and order["status"] == "new" and not order["is_paid"]
    assert order["checkout_url"].startswith("/pay/")
    # double click -> the same order
    assert client.post(f"{API}/public/shop/orders", json=body, headers={"Idempotency-Key": "order-1"}).json()["id"] == order["id"]
    # stock is reserved
    assert _product(client, "Боксёрские перчатки Pro Fight")["stock"] == gloves["stock"] - 1

    page = client.get(f"{API}/payments/checkout/{_token(order['checkout_url'])}").json()
    assert page["amount"] == order["total"] and page["return_url"] == f"/market/order/{order['token']}"

    paid = client.post(f"{API}/payments/checkout/{_token(order['checkout_url'])}/pay", json=OK_CARD)
    assert paid.status_code == 200 and paid.json()["status"] == "paid"

    after = client.get(f"{API}/public/shop/orders/{order['token']}").json()
    assert after["is_paid"] and after["status"] == "paid"
    assert any(p["method"] == "online" and p["amount"] == order["total"] for p in client.get(f"{API}/finance/payments", headers=admin).json())

    # club processes the order
    assert client.patch(f"{API}/shop/orders/{order['id']}", json={"status": "ready"}, headers=admin).json()["status"] == "ready"
    assert client.patch(f"{API}/shop/orders/{order['id']}", json={"status": "completed"}, headers=admin).json()["status"] == "completed"
    assert client.patch(f"{API}/shop/orders/{order['id']}", json={"status": "new"}, headers=admin).status_code == 409


def test_declined_card_then_retry_with_other_provider(client):
    ball = _product(client, "Футбольный мяч Pro Match")
    order = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": ball["id"], "size": "5"}], "payment": "card", "provider": "dc"}).json()
    r = client.post(f"{API}/payments/checkout/{_token(order['checkout_url'])}/pay", json=DECLINE_CARD)
    assert r.json()["status"] == "failed"
    view = client.get(f"{API}/public/shop/orders/{order['token']}").json()
    assert not view["is_paid"] and "средств" in view["payment_error"]

    retry = client.post(f"{API}/public/shop/orders/{order['token']}/pay", json={"provider": "card"}).json()
    assert retry["checkout_url"] != order["checkout_url"]
    ok = client.post(f"{API}/payments/checkout/{_token(retry['checkout_url'])}/pay", json={**OK_CARD, "card_number": "4111 1111 1111 1111"})
    assert ok.json()["status"] == "paid"
    assert client.get(f"{API}/public/shop/orders/{order['token']}").json()["is_paid"]


def test_stock_limits_and_one_seller_per_order(client):
    bag = _product(client, "Мешок боксёрский 30 кг")
    shorts = _product(client, "Шорты для бокса")
    assert client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": bag["id"], "qty": bag["stock"] + 1}], "payment": "on_pickup"}).status_code == 409
    assert client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": shorts["id"], "size": "M"}], "payment": "on_pickup"}).status_code == 409
    gloves = _product(client, "Боксёрские перчатки Pro Fight")
    mixed = client.post(f"{API}/public/shop/orders", json={**BUYER, "payment": "on_pickup",
                                                          "items": [{"product_id": bag["id"]}, {"product_id": gloves["id"], "size": "10 oz"}]})
    assert mixed.status_code == 400 and "каждого клуба" in mixed.json()["detail"]
    courier = client.post(f"{API}/public/shop/orders", json={**BUYER, "delivery": "courier", "payment": "on_pickup", "items": [{"product_id": bag["id"]}]})
    assert courier.status_code == 400


def test_pay_on_pickup_and_cancel_returns_stock(client, admin):
    bottle = _product(client, "Бутылка для воды 750 мл")
    order = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": bottle["id"], "qty": 3}], "payment": "on_pickup"}).json()
    assert order["checkout_url"] is None
    assert _product(client, "Бутылка для воды 750 мл")["stock"] == bottle["stock"] - 3
    cancelled = client.patch(f"{API}/shop/orders/{order['id']}", json={"status": "cancelled"}, headers=admin).json()
    assert cancelled["status"] == "cancelled"
    assert _product(client, "Бутылка для воды 750 мл")["stock"] == bottle["stock"]

    order2 = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": bottle["id"]}], "payment": "on_pickup"}).json()
    done = client.patch(f"{API}/shop/orders/{order2['id']}", json={"status": "completed"}, headers=admin).json()
    assert done["is_paid"]  # paid in cash on pickup -> recorded in finance
    assert any(p["method"] == "cash" and order2["number"] in (p["note"] or "") for p in client.get(f"{API}/finance/payments", headers=admin).json())


def test_signed_in_buyer_sees_my_orders(client, athlete):
    cap = _product(client, "Шапочка силиконовая")
    r = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": cap["id"]}], "payment": "on_pickup"}, headers=athlete)
    assert r.status_code == 201
    mine = client.get(f"{API}/me/orders", headers=athlete).json()
    assert mine[0]["id"] == r.json()["id"]


def test_shop_admin_rbac_and_products(client, admin, coach, athlete):
    assert client.get(f"{API}/shop/products", headers=coach).status_code == 403
    assert client.get(f"{API}/shop/orders", headers=athlete).status_code == 403
    p = client.post(f"{API}/shop/products", json={"name": "Перчатки детские", "category": "combat", "price": 300, "stock": 4,
                                                 "sizes": ["6 oz", " ", "8 oz"]}, headers=admin)
    assert p.status_code == 201 and p.json()["sizes"] == ["6 oz", "8 oz"]
    pid = p.json()["id"]
    assert any(x["id"] == pid for x in client.get(f"{API}/public/shop/products", params={"q": "Перчатки детские"}).json())
    client.patch(f"{API}/shop/products/{pid}", json={"is_active": False}, headers=admin)
    assert client.get(f"{API}/public/shop/products/{pid}").status_code == 404
    summary = client.get(f"{API}/shop/summary", headers=admin).json()
    assert summary["products"] >= 18 and summary["top"]


# ---------------------------------------------------------------- subscriptions bought online + payment safety
def test_buy_subscription_online(client, athlete, admin):
    shop = client.get(f"{API}/payments/shop", headers=athlete).json()
    t = next(x for x in shop["tariffs"] if x["name"] == "Бокс · 12 занятий")
    q = client.post(f"{API}/payments/quote", json={"tariff_id": t["id"], "promo_code": "welcome10"}, headers=athlete).json()
    assert q["discount_percent"] == 10
    headers = {**athlete, "Idempotency-Key": "buy-1"}
    txn = client.post(f"{API}/payments/checkout", json={"provider": "humo", "tariff_id": t["id"], "promo_code": "WELCOME10"}, headers=headers).json()
    assert client.post(f"{API}/payments/checkout", json={"provider": "humo", "tariff_id": t["id"]}, headers=headers).json()["id"] == txn["id"]
    # Humo does not accept Mastercard
    assert client.post(f"{API}/payments/checkout/{_token(txn['checkout_url'])}/pay", json={**OK_CARD, "card_number": "5555 0000 0004 4444"}).status_code == 400
    assert client.post(f"{API}/payments/checkout/{_token(txn['checkout_url'])}/pay", json=OK_CARD).json()["status"] == "paid"
    detail = client.get(f"{API}/payments/transactions/{txn['id']}", headers=athlete).json()
    assert detail["subscription_id"]
    assert client.get(f"{API}/payments/transactions/{txn['id']}/receipt", headers=athlete).content[:4] == b"%PDF"


def test_webhook_signature_and_idempotency(client, athlete, admin):
    t = next(x for x in client.get(f"{API}/payments/shop", headers=athlete).json()["tariffs"] if x["name"] == "Безлимит · месяц")
    txn = client.post(f"{API}/payments/checkout", json={"provider": "humo", "tariff_id": t["id"]}, headers={**athlete, "Idempotency-Key": "hook-1"}).json()
    payload = {"event_id": "evt-1", "transaction_id": _token(txn["checkout_url"]), "status": "paid", "amount": f"{txn['amount']:.2f}", "currency": txn["currency"]}
    body = json.dumps(payload).encode()
    assert client.post(f"{API}/payments/webhook/humo", content=body, headers={"X-Signature": "bad"}).status_code == 401
    wrong = json.dumps({**payload, "event_id": "evt-0", "amount": "1.00"}).encode()
    assert client.post(f"{API}/payments/webhook/humo", content=wrong, headers={"X-Signature": get_provider("humo").sign(wrong)}).status_code == 400
    sig = get_provider("humo").sign(body)
    assert client.post(f"{API}/payments/webhook/humo", content=body, headers={"X-Signature": sig}).json()["status"] == "paid"
    assert client.post(f"{API}/payments/webhook/humo", content=body, headers={"X-Signature": sig}).json()["duplicate"] is True
    sub_id = client.get(f"{API}/payments/transactions/{txn['id']}", headers=athlete).json()["subscription_id"]
    with SessionLocal() as db:
        assert db.scalar(select(func.count(Payment.id)).where(Payment.subscription_id == sub_id)) == 1
        assert db.scalar(select(func.count(PaymentEvent.id)).where(PaymentEvent.kind == "signature_invalid")) >= 1
    rec = client.post(f"{API}/payments/admin/reconcile", headers=admin).json()
    assert rec["issues"] == []


def test_partial_debt_payment(client, parent, admin):
    child = client.get(f"{API}/me/athletes", headers=parent).json()[0]["athlete"]
    t = next(x for x in client.get(f"{API}/payments/shop", params={"athlete_id": child["id"]}, headers=parent).json()["tariffs"] if x["price"] > 100)
    sub = client.post(f"{API}/subscriptions", json={"athlete_id": child["id"], "tariff_id": t["id"]}, headers=admin).json()
    r = client.post(f"{API}/payments/checkout", json={"purpose": "debt", "provider": "card", "athlete_id": child["id"], "subscription_id": sub["id"], "amount": 50},
                    headers={**parent, "Idempotency-Key": "debt-1"})
    assert r.status_code == 201, r.text
    assert client.post(f"{API}/payments/checkout/{_token(r.json()['checkout_url'])}/pay", json={**OK_CARD, "card_number": "4111 1111 1111 1111"}).json()["status"] == "paid"
    assert client.get(f"{API}/subscriptions/{sub['id']}", headers=admin).json()["paid_amount"] == 50


def test_payments_rbac(client, athlete, coach):
    assert client.get(f"{API}/payments/admin/transactions", headers=coach).status_code == 403
    assert client.get(f"{API}/payments/shop", params={"athlete_id": 5}, headers=athlete).status_code == 404


# ---------------------------------------------------------------- pay by phone number (wallet)
def _phone_order(client, provider="alif", product="Капа одночелюстная"):
    p = _product(client, product)
    r = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": p["id"]}], "payment": "card", "provider": provider, "pay_method": "phone"})
    assert r.status_code == 201, r.text
    return r.json()


def test_pay_by_phone_with_sms_code(client):
    order = _phone_order(client)
    token = _token(order["checkout_url"])
    page = client.get(f"{API}/payments/checkout/{token}").json()
    assert page["pay_method"] == "phone" and page["provider"]["wallet"] == "Alif Mobi" and "phone" in page["provider"]["methods"]

    assert client.post(f"{API}/payments/checkout/{token}/phone", json={"phone": "+7 912 345 67 89"}).status_code == 400
    sent = client.post(f"{API}/payments/checkout/{token}/phone", json={"phone": "+992 93 123 45 67"}).json()
    assert sent["phone"] == "+992 93 ••• 45 67" and len(sent["test_code"]) == 4
    assert client.post(f"{API}/payments/checkout/{token}/phone/confirm", json={"code": "9999" if sent["test_code"] != "9999" else "0000"}).status_code == 400
    ok = client.post(f"{API}/payments/checkout/{token}/phone/confirm", json={"code": sent["test_code"]}).json()
    assert ok["status"] == "paid" and ok["card_mask"] == "+992 93 ••• 45 67"
    assert client.get(f"{API}/public/shop/orders/{order['token']}").json()["is_paid"]


def test_phone_wallet_declined_and_card_only_provider(client):
    order = _phone_order(client, "dc")
    token = _token(order["checkout_url"])
    sent = client.post(f"{API}/payments/checkout/{token}/phone", json={"phone": "931230000"}).json()
    r = client.post(f"{API}/payments/checkout/{token}/phone/confirm", json={"code": sent["test_code"]}).json()
    assert r["status"] == "failed" and "кошельке" in r["error"]
    p = _product(client, "Капа одночелюстная")
    bad = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": p["id"]}], "payment": "card", "provider": "card", "pay_method": "phone"})
    assert bad.status_code == 400


# ---------------------------------------------------------------- Alif WebCheckout (live protocol)
import hashlib  # noqa: E402
import hmac as _hmac  # noqa: E402

from app.services.payments.providers import REGISTRY  # noqa: E402


def _h(data, key):
    return _hmac.new(key.encode(), data.encode(), hashlib.sha256).hexdigest()


def test_alif_spec_test_vector():
    # https://alifcapital.github.io/webcheckout — password pre-hash example
    assert _h("cztef62wrwcysyubbbdnhlk1rs2cztfsqgwww7j0", "44444444") == "3a60036f4a425d879a3f4708c3a1a2b333ca361a1685a7d91d3a4b6183ae2457"


def test_alif_live_checkout_and_callback(client, monkeypatch):
    alif = REGISTRY["alif"]
    monkeypatch.setattr(alif, "merchant_id", "44444444")
    monkeypatch.setattr(alif, "_secret", "cztef62wrwcysyubbbdnhlk1rs2cztfsqgwww7j0")
    assert alif.mode == "live"
    secret = _h("cztef62wrwcysyubbbdnhlk1rs2cztfsqgwww7j0", "44444444")

    p = _product(client, "Скакалка скоростная")
    order = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": p["id"]}], "payment": "card", "provider": "alif", "pay_method": "phone"}).json()
    assert order["checkout_url"].startswith("/api/v1/payments/redirect/")
    order_id = order["checkout_url"].rsplit("/", 1)[1]

    page = client.get(order["checkout_url"]).text  # auto-submitted form to the Alif gateway
    assert 'action="https://test-web.alif.tj/"' in page and 'name="gate" value="wallet"' in page and 'name="phone" value="900000001"' in page
    amount = f"{order['total']:.2f}"
    from app.core.config import settings
    cb = f"{settings.PUBLIC_URL.rstrip('/')}/api/v1/payments/webhook/alif"
    assert f'name="token" value="{_h("44444444" + order_id + amount + cb, secret)}"' in page

    body = {"orderId": order_id, "transactionId": "92938922", "status": "ok", "amount": float(amount), "account": "+992***0001", "transaction_type": "wallet"}
    forged = {**body, "token": "0" * 64}
    assert client.post(f"{API}/payments/webhook/alif", json=forged).status_code == 401
    signed = {**body, "token": _h(order_id + "ok" + "92938922", secret)}
    r = client.post(f"{API}/payments/webhook/alif", json=signed)
    assert r.status_code == 200 and r.json()["status"] == "paid"
    assert client.post(f"{API}/payments/webhook/alif", json=signed).json()["duplicate"] is True  # Alif retries
    view = client.get(f"{API}/public/shop/orders/{order['token']}").json()
    assert view["is_paid"] and view["status"] == "paid"


def test_alif_reconcile_picks_up_missed_callback(client, admin, monkeypatch):
    import httpx

    alif = REGISTRY["alif"]
    monkeypatch.setattr(alif, "merchant_id", "44444444")
    monkeypatch.setattr(alif, "_secret", "cztef62wrwcysyubbbdnhlk1rs2cztfsqgwww7j0")
    secret = _h("cztef62wrwcysyubbbdnhlk1rs2cztfsqgwww7j0", "44444444")
    p = _product(client, "Скакалка скоростная")
    order = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": p["id"]}], "payment": "card", "provider": "alif"}).json()
    order_id = order["checkout_url"].rsplit("/", 1)[1]
    calls = []

    def fake_post(url, json=None, **kw):  # noqa: A002
        calls.append((url, json))
        if json["orderId"] != order_id:
            return httpx.Response(404, json={"code": 404, "message": "Not found"})
        assert json["token"] == _h("44444444" + order_id, secret)
        return httpx.Response(200, json={"orderId": order_id, "transactionId": "555", "status": "ok", "amount": order["total"],
                                         "token": _h(order_id + "ok" + "555", secret)})

    monkeypatch.setattr(httpx, "post", fake_post)
    rec = client.post(f"{API}/payments/admin/reconcile", headers=admin).json()
    assert any(u.endswith("/checktxn") for u, _ in calls)
    assert client.get(f"{API}/public/shop/orders/{order['token']}").json()["is_paid"]
    assert all("555" not in i["problem"] for i in rec["issues"])


# ---------------------------------------------------------------- members publish products (moderation) + product page
def test_member_submits_product_and_admin_approves(client, athlete, admin):
    body = {"name": "Шлем боксёрский б/у", "category": "combat", "brand": "Title", "price": 250, "stock": 1,
            "sizes": ["M"], "description": "Почти новый"}
    r = client.post(f"{API}/me/products", json=body, headers=athlete)
    assert r.status_code == 201 and r.json()["status"] == "pending"
    pid = r.json()["id"]
    # not public before moderation
    assert client.get(f"{API}/public/shop/products/{pid}").status_code == 404
    assert all(p["id"] != pid for p in client.get(f"{API}/public/shop/products", params={"q": "Шлем боксёрский б/у"}).json())

    pending = client.get(f"{API}/shop/products", params={"status": "pending"}, headers=admin).json()
    item = next(p for p in pending if p["id"] == pid)
    assert item["submitted_by_name"] and client.get(f"{API}/shop/summary", headers=admin).json()["pending"] >= 1

    assert client.post(f"{API}/shop/products/{pid}/approve", headers=admin).json()["status"] == "approved"
    public = client.get(f"{API}/public/shop/products/{pid}").json()
    assert public["seller"]["slug"] == "grandfit-arena" and public["seller_person"].endswith(".")
    assert "reject_reason" not in public and "submitted_by_name" not in public  # moderation data stays internal

    # author edits -> goes back to moderation and disappears from the shop
    assert client.patch(f"{API}/me/products/{pid}", json={"price": 230}, headers=athlete).json()["status"] == "pending"
    assert client.get(f"{API}/public/shop/products/{pid}").status_code == 404


def test_reject_with_reason_and_ownership(client, athlete, parent, admin, coach):
    pid = client.post(f"{API}/me/products", json={"name": "Кимоно детское", "category": "clothing", "price": 200, "stock": 1, "sizes": ["130"]},
                      headers=athlete).json()["id"]
    assert client.post(f"{API}/shop/products/{pid}/reject", json={"reason": "Нет фото"}, headers=coach).status_code == 403
    r = client.post(f"{API}/shop/products/{pid}/reject", json={"reason": "Добавьте фото"}, headers=admin).json()
    assert r["status"] == "rejected" and r["reject_reason"] == "Добавьте фото"
    mine = client.get(f"{API}/me/products", headers=athlete).json()
    assert any(p["id"] == pid and p["reject_reason"] == "Добавьте фото" for p in mine)
    # another member cannot touch it
    assert client.patch(f"{API}/me/products/{pid}", json={"price": 1}, headers=parent).status_code == 404
    assert client.delete(f"{API}/me/products/{pid}", headers=parent).status_code == 404
    assert client.delete(f"{API}/me/products/{pid}", headers=athlete).status_code == 204


def test_published_products_are_visible_to_every_club(client, superadmin):
    # a product of another club (Champion Boxing) is in the same public catalog
    all_sellers = {p["seller"]["slug"] for p in client.get(f"{API}/public/shop/products").json()}
    assert {"grandfit-arena", "club-0", "club-1"} <= all_sellers
    # a fresh club admin of a NEW club sees goods of other clubs in the marketplace
    r = client.post(f"{API}/auth/register-club", json={"club_name": "BasketballTeam", "full_name": "Тренер Баскет",
                                                       "email": "basket@test.app", "email_code": email_code(client, "basket@test.app"), "password": "secret12"})
    assert r.status_code == 201
    app_ = next(a for a in client.get(f"{API}/platform/club-applications", headers=superadmin).json() if a["email"] == "basket@test.app")
    client.post(f"{API}/platform/club-applications/{app_['id']}/approve", headers=superadmin)
    tok = client.post(f"{API}/auth/login", data={"username": "basket@test.app", "password": "secret12"}).json()["access_token"]
    basket = {"Authorization": f"Bearer {tok}"}
    seen = client.get(f"{API}/public/shop/products", headers=basket).json()
    assert any(p["seller"]["slug"] == "grandfit-arena" for p in seen)
    # and its own product, once created by the owner, is published immediately for everyone
    own = client.post(f"{API}/shop/products", json={"name": "Мяч баскетбольный Spalding", "category": "accessories", "price": 380, "stock": 5},
                      headers=basket).json()
    assert own["status"] == "approved"
    assert client.get(f"{API}/public/shop/products/{own['id']}").json()["seller"]["name"] == "BasketballTeam"


def test_related_products(client):
    gloves = _product(client, "Боксёрские перчатки Pro Fight")
    rel = client.get(f"{API}/public/shop/products/{gloves['id']}/related").json()
    assert rel and all(p["id"] != gloves["id"] for p in rel)
    assert rel[0]["category"] == "combat"


def test_member_product_sale_notifies_author(client, athlete):
    used = _product(client, "Перчатки б/у Venum 12 oz")
    order = client.post(f"{API}/public/shop/orders", json={**BUYER, "items": [{"product_id": used["id"], "size": "12 oz"}], "payment": "on_pickup"})
    assert order.status_code == 201
    notes = client.get(f"{API}/me/notifications", headers=athlete).json()
    assert any(n["kind"] == "product_sold" for n in notes)
