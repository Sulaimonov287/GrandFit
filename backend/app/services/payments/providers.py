"""
Payment providers.

Every provider talks to the rest of GrandFit through one normalized contract:

1. `create_checkout(txn)`  -> URL where the payer enters the card / confirms the payment by phone.
2. The provider calls our webhook  POST /api/v1/payments/webhook/<code>; `parse_callback()` verifies
   the provider's own signature and turns the body into the normalized dict:
       {"event_id", "transaction_id" (our checkout_token), "provider_txn_id",
        "status": "paid"|"failed"|"cancelled"|"pending", "amount": "120.00", "currency": "TJS",
        "card_mask", "card_brand", "error"}
3. `fetch_status(txn)` is used by reconciliation (сверка) to double-check with the provider.

Two ways to pay at every provider that supports it:
* card  — Korti Milli / Visa / Mastercard / Humo card number;
* phone — the bank's wallet by phone number (Alif Mobi, DC Next, Humo Pay).

MODES
* live    — real money. Implemented for ALIF, following the published WebCheckout protocol
            (https://alifcapital.github.io/webcheckout): HMAC-SHA256 tokens, form POST to the gateway,
            JSON callback, /checktxn status. Turns on when ALIF_MERCHANT_ID + ALIF_SECRET are set.
* sandbox — GrandFit's own test payment page plays the bank (PAYMENTS_SANDBOX=true).
            Dushanbe City and Хумо publish no public API: their documentation is given to merchants
            under contract, so they stay in sandbox until that documentation arrives.
"""

import hashlib
import hmac
import json
from dataclasses import dataclass, field
from decimal import Decimal

import httpx

from app.core.config import settings


class ProviderError(Exception):
    pass


@dataclass(frozen=True)
class ProviderInfo:
    code: str
    name: str
    color: str
    description: str
    cards: tuple[str, ...] = field(default_factory=tuple)  # card brands accepted
    wallet: str | None = None  # name of the pay-by-phone wallet, None = cards only
    public_api: bool = False  # bank publishes an integration spec we implement


PROVIDERS_INFO: tuple[ProviderInfo, ...] = (
    ProviderInfo("alif", "Alif", "#0EA35A", "Карта Корти Милли / Visa или Alif Mobi по номеру телефона",
                 ("korti_milli", "visa", "mastercard"), wallet="Alif Mobi", public_api=True),
    ProviderInfo("dc", "Dushanbe City", "#E30613", "Карта Душанбе Сити или DC Next по номеру телефона",
                 ("korti_milli", "visa", "mastercard"), wallet="DC Next"),
    ProviderInfo("humo", "Хумо", "#1F5FAD", "Карта Хумо или Humo Pay по номеру телефона",
                 ("korti_milli", "humo", "visa"), wallet="Humo Pay"),
    ProviderInfo("card", "Visa / Mastercard", "#1A1F71", "Международные карты", ("visa", "mastercard", "mir", "unionpay")),
)


class Provider:
    def __init__(self, info: ProviderInfo):
        self.info = info
        prefix = info.code.upper()
        self.merchant_id: str = getattr(settings, f"{prefix}_MERCHANT_ID", "")
        self._secret: str = getattr(settings, f"{prefix}_SECRET", "")
        self.api_url: str = (getattr(settings, f"{prefix}_API_URL", "") or "").rstrip("/")

    @property
    def code(self) -> str:
        return self.info.code

    @property
    def live(self) -> bool:
        return bool(self.merchant_id and self._secret and self.api_url and self.code in LIVE_ADAPTERS)

    @property
    def mode(self) -> str:
        if self.live:
            return "live"
        return "sandbox" if settings.PAYMENTS_SANDBOX else "off"

    @property
    def enabled(self) -> bool:
        return self.mode != "off"

    @property
    def methods(self) -> list[str]:
        return ["card", "phone"] if self.info.wallet else ["card"]

    @property
    def sandbox_secret(self) -> bytes:
        return hmac.new(settings.SECRET_KEY.encode(), f"sandbox:{self.code}".encode(), hashlib.sha256).digest()

    # sandbox callbacks are signed by GrandFit's test bank (X-Signature header)
    def sign(self, body: bytes) -> str:
        return hmac.new(self.sandbox_secret, body, hashlib.sha256).hexdigest()

    def verify(self, body: bytes, signature: str | None) -> bool:
        return bool(signature) and hmac.compare_digest(self.sign(body), signature.strip().lower())

    @property
    def adapter(self) -> "LiveAdapter":
        return LIVE_ADAPTERS.get(self.code, LiveAdapter)(self)

    def create_checkout(self, txn) -> str:
        if self.mode == "sandbox":
            return f"/pay/{txn.checkout_token}"
        if self.mode == "live":
            return self.adapter.create_checkout(txn)
        raise ProviderError(f"Оплата через {self.info.name} отключена")

    def fetch_status(self, txn) -> dict | None:
        return self.adapter.fetch_status(txn) if self.mode == "live" else None

    def parse_callback(self, body: bytes, headers: dict) -> dict:
        """Verify the callback and return the normalized dict. Raises ProviderError when it is forged."""
        if self.mode == "live":
            return self.adapter.parse_callback(body, headers)
        if not self.verify(body, headers.get("x-signature")):
            raise ProviderError("Подпись webhook не прошла проверку")
        try:
            return json.loads(body)
        except ValueError as exc:
            raise ProviderError("Некорректный JSON") from exc

    def public(self) -> dict:
        return {
            "code": self.code,
            "name": self.info.name,
            "color": self.info.color,
            "description": self.info.description,
            "cards": list(self.info.cards),
            "wallet": self.info.wallet,
            "methods": self.methods,
            "mode": self.mode,
        }


# ---------------------------------------------------------------- live adapters
class LiveAdapter:
    """A bank without a public API: nothing to call until the bank hands over its documentation."""

    def __init__(self, provider: Provider):
        self.p = provider

    def _missing(self) -> ProviderError:
        return ProviderError(
            f"{self.p.info.name} не публикует открытый API эквайринга: документацию и ключи банк выдаёт по договору мерчанта. "
            f"После получения документации нужно реализовать адаптер в app/services/payments/providers.py."
        )

    def create_checkout(self, txn) -> str:
        raise self._missing()

    def fetch_status(self, txn) -> dict | None:
        raise self._missing()

    def parse_callback(self, body: bytes, headers: dict) -> dict:
        raise self._missing()

    def checkout_form(self, txn) -> tuple[str, dict]:
        raise self._missing()


def _h(data: str, key: str) -> str:
    return hmac.new(key.encode(), data.encode(), hashlib.sha256).hexdigest()


ALIF_STATUS = {"ok": "paid", "approved": "paid", "failed": "failed", "canceled": "cancelled", "cancelled": "cancelled",
               "partially_canceled": "paid", "pending": "pending", "to_approve": "pending"}


class AlifAdapter(LiveAdapter):
    """
    Alif WebCheckout — https://alifcapital.github.io/webcheckout
      secret = HMAC_SHA256(key=terminal_key, data=password)
      create:   token = HMAC_SHA256(secret, key + orderId + amount(2dp) + callbackUrl)  -> form POST to the gateway
      callback: token = HMAC_SHA256(secret, orderId + status + transactionId)
      status:   POST /checktxn {orderId, key, token = HMAC_SHA256(secret, key + orderId)}
    orderId = our checkout_token (hex, alphanumeric as Alif requires).
    """

    @property
    def secret(self) -> str:
        return _h(self.p._secret, self.p.merchant_id)

    def token(self, data: str) -> str:
        return _h(data, self.secret)

    def checkout_form(self, txn) -> tuple[str, dict]:
        """Gateway URL + fields the payer's browser posts (auto-submitted page, as in the spec)."""
        from app.services.payments.service import callback_url, return_url  # noqa: PLC0415 (avoid cycle)

        if txn.currency != "TJS":
            raise ProviderError("Alif принимает оплату только в сомони (TJS)")
        amount = f"{Decimal(txn.amount):.2f}"
        cb = callback_url(self.p.code)
        fields = {
            "key": self.p.merchant_id,
            "token": self.token(self.p.merchant_id + txn.checkout_token + amount + cb),
            "orderId": txn.checkout_token,
            "amount": amount,
            "gate": settings.ALIF_GATE_PHONE if txn.pay_method == "phone" else settings.ALIF_GATE_CARD,
            "callbackUrl": cb,
            "returnUrl": return_url(txn, absolute=True),
            "phone": (txn.payer_phone or "").removeprefix("+992"),
            "info": txn.description[:200],
        }
        return self.p.api_url + "/", fields

    def create_checkout(self, txn) -> str:
        self.checkout_form(txn)  # validate early (currency etc.)
        return f"{settings.API_PREFIX}/payments/redirect/{txn.checkout_token}"  # page that auto-posts the form

    def parse_callback(self, body: bytes, headers: dict) -> dict:
        try:
            data = json.loads(body)
            order_id, status, txn_id, token = str(data["orderId"]), str(data["status"]), str(data["transactionId"]), str(data["token"])
        except (ValueError, KeyError, TypeError) as exc:
            raise ProviderError("Некорректный callback Alif") from exc
        if not hmac.compare_digest(self.token(order_id + status + txn_id), token.lower()):
            raise ProviderError("Токен callback Alif не совпал")
        kind = data.get("transaction_type") or ""
        return {
            "event_id": f"alif:{txn_id}:{status}",
            "transaction_id": order_id,
            "provider_txn_id": txn_id,
            "status": ALIF_STATUS.get(status, "pending"),
            "amount": f"{Decimal(str(data.get('amount', 0))):.2f}",
            "currency": "TJS",
            "card_mask": data.get("account"),
            "card_brand": "Alif Mobi" if "wallet" in kind else kind.replace("_", " ").title() or None,
            "error": None if status in ("ok", "approved") else f"Alif: {status}",
        }

    def fetch_status(self, txn) -> dict | None:
        key = self.p.merchant_id
        try:
            r = httpx.post(f"{self.p.api_url}/checktxn", timeout=20, headers={"Accept": "application/json"},
                           json={"orderId": txn.checkout_token, "key": key, "token": self.token(key + txn.checkout_token)})
        except httpx.HTTPError as exc:
            raise ProviderError(f"Alif недоступен: {exc}") from exc
        if r.status_code == 404:
            return {"status": "not_found"}
        if r.status_code != 200:
            raise ProviderError(f"Alif /checktxn: HTTP {r.status_code} {r.text[:200]}")
        data = r.json()
        if "status" not in data:
            return {"status": "not_found"}
        normalized = self.parse_callback(json.dumps(data).encode(), {})
        return {"status": normalized["status"], "amount": normalized["amount"], "provider_txn_id": normalized["provider_txn_id"]}


LIVE_ADAPTERS: dict[str, type[LiveAdapter]] = {"alif": AlifAdapter}

REGISTRY: dict[str, Provider] = {info.code: Provider(info) for info in PROVIDERS_INFO}


def get_provider(code: str) -> Provider:
    provider = REGISTRY.get(code)
    if provider is None:
        raise ProviderError("Неизвестный платёжный провайдер")
    return provider


def enabled_providers() -> list[dict]:
    return [p.public() for p in REGISTRY.values() if p.enabled]
