from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings. Values are read from environment / .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    PROJECT_NAME: str = "GrandFit API"
    VERSION: str = "0.1.0"
    API_PREFIX: str = "/api/v1"
    DEBUG: bool = True

    # SQLite for local development, PostgreSQL in production:
    # postgresql+psycopg://user:password@localhost:5432/grandfit
    DATABASE_URL: str = "sqlite:///./grandfit.db"

    SECRET_KEY: str = "dev-secret-key-change-me-in-production-0123456789"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24

    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    # Notifications (optional). When empty, notifications are only stored in-app.
    TELEGRAM_BOT_TOKEN: str = ""

    # ---- Email (SMTP). Gmail: host=smtp.gmail.com, port=587, user=you@gmail.com,
    # password = 16-char *App Password* (Google Account → Security → 2-Step Verification → App passwords).
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_STARTTLS: bool = True  # port 465 uses implicit SSL automatically
    SMTP_FROM_EMAIL: str = ""  # defaults to SMTP_USER
    SMTP_FROM_NAME: str = "GrandFit"
    # Automatic emails for events (approvals, plans, absences, chat when offline). Needs SMTP.
    EMAIL_EVENTS: bool = True
    # Without SMTP, broadcast/test emails are saved here as .eml files (dev mode)
    EMAIL_OUTBOX_DIR: str = "outbox"
    # Photos users upload (marketplace products). Served at /uploads/...
    UPLOAD_DIR: str = "uploads"
    UPLOAD_MAX_MB: int = 10
    # Used for links inside emails
    PUBLIC_URL: str = "http://127.0.0.1:8000"

    # ---- «Войти через Google»: OAuth Client ID (Web) from console.cloud.google.com -> Credentials.
    # Empty = the button is hidden.
    GOOGLE_CLIENT_ID: str = ""

    # ---- AI assistant (Claude). Key from https://platform.claude.com -> API keys
    ANTHROPIC_API_KEY: str = ""
    AI_MODEL: str = "claude-opus-5-5"
    AI_EFFORT: str = "medium"  # low | medium | high — depth of reasoning per answer
    AI_MAX_TOOL_ROUNDS: int = 8
    # free local model via Ollama, used when ANTHROPIC_API_KEY is empty
    OLLAMA_URL: str = "http://127.0.0.1:11434"
    OLLAMA_MODEL: str = "qwen2.5:3b"

    # ---- Online payments (Alif, Dushanbe City, Хумо, Visa/Mastercard)
    # Sandbox: every provider works end-to-end through GrandFit's test payment page
    # (signed webhooks, idempotency, journal). Turn off in production.
    PAYMENTS_SANDBOX: bool = True
    PAYMENT_CHECKOUT_TTL_MINUTES: int = 30
    # Live credentials per provider (issued by the bank under a merchant agreement).
    # Webhook secret is used to verify the HMAC-SHA256 signature of callbacks.
    # Alif WebCheckout (https://alifcapital.github.io/webcheckout): MERCHANT_ID = terminal "key",
    # SECRET = terminal password. Test gateway: https://test-web.alif.tj, production: https://web.alif.tj
    ALIF_MERCHANT_ID: str = ""
    ALIF_SECRET: str = ""
    ALIF_API_URL: str = "https://test-web.alif.tj"
    ALIF_GATE_CARD: str = "km"  # Korti Milli card ("km" in the WebCheckout spec)
    ALIF_GATE_PHONE: str = "wallet"  # Alif Mobi wallet by phone number (confirm the gate name with Alif)
    DC_MERCHANT_ID: str = ""
    DC_SECRET: str = ""
    DC_API_URL: str = ""
    HUMO_MERCHANT_ID: str = ""
    HUMO_SECRET: str = ""
    HUMO_API_URL: str = ""
    CARD_MERCHANT_ID: str = ""
    CARD_SECRET: str = ""
    CARD_API_URL: str = ""

    # Android app (Flutter, mobile/): built by GitHub Actions, /download/android redirects here
    ANDROID_APK_URL: str = "https://github.com/Sulaimonov287/GrandFit/releases/latest/download/GrandFit.apk"

    # Background jobs (subscription expiry, reminders) interval in seconds
    SCHEDULER_INTERVAL_SECONDS: int = 3600
    # "Training in 1 hour" reminders are checked this often (seconds); 0 disables them
    REMINDER_INTERVAL_SECONDS: int = 300

    # ---- Backups: a daily portable archive (all tables + uploaded photos) that restores into
    # SQLite or PostgreSQL. Download them from the super admin panel to keep an off-server copy.
    BACKUP_DIR: str = "backups"
    BACKUP_KEEP_DAYS: int = 14
    BACKUP_HOUR: int = 3  # local hour of the daily backup
    # SQLite file to import once into an empty PostgreSQL (moving the platform to PostgreSQL)
    MIGRATE_FROM_SQLITE: str = ""

    # ---- Web Push (notifications on phones / computers). Generated and saved in
    # PUSH_KEYS_FILE on first start when empty; set them explicitly to keep them in env.
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_SUBJECT: str = "mailto:admin@grandfit.app"
    PUSH_KEYS_FILE: str = "vapid.json"

    # ---- Real email addresses: the domain must receive mail (DNS MX check) and the person confirms
    # the address with a code from the letter before registration completes.
    EMAIL_DNS_CHECK: bool = True
    EMAIL_DNS_TIMEOUT: int = 5

    # ---- Monitoring: server errors are journaled; super admins get one email per window
    ERROR_ALERT_MINUTES: int = 30


DEV_SECRET = "dev-secret-key-change-me-in-production-0123456789"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.DEBUG and (s.SECRET_KEY == DEV_SECRET or len(s.SECRET_KEY) < 32):
        raise RuntimeError("Production (DEBUG=false) needs a random SECRET_KEY of 32+ characters in the environment")
    return s


settings = get_settings()
