from functools import lru_cache
import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_database_url() -> str:
    # Amvera persistent volume
    if os.getenv("AMVERA"):
        return "sqlite:////data/miogames.db"
    # Vercel filesystem is read-only except /tmp
    if os.getenv("VERCEL"):
        return "sqlite:////tmp/miogames.db"
    return "sqlite:///./miogames.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Default marketplace source adapter: mock | avito | wildberries | ozon
    source_adapter: str = "mock"
    database_url: str = _default_database_url()
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,"
        "https://miogames.ru,https://www.miogames.ru,"
        "https://solar.miogames.ru,https://www.solar.miogames.ru,"
        "https://games.devastation.ru,"
        "https://miogames.vercel.app"
    )

    # Process role: api (HTTP only) | worker (scraping/queues) | all (dev/single container)
    app_role: str = "all"

    # Media stays local for existing installations; stage uses a private S3 bucket.
    media_storage: str = "local"
    media_local_root: str = ""
    s3_endpoint_url: str = ""
    s3_region: str = "fra1"
    s3_bucket: str = ""
    s3_access_key_id: str = ""
    s3_secret_access_key: str = ""

    # Credits: 1 game entry = N credits; new wallets start empty (no signup bonus)
    credits_per_check: int = 1
    credits_initial_balance: int = 0

    # Local auth session lifetime (days)
    auth_session_days: int = 30

    # Admins: comma-separated emails and/or Telegram usernames (without @).
    # Managed in Vault/env — no hardcoded accounts in code.
    admin_emails: str = ""
    admin_telegram_usernames: str = ""
    # When a user is promoted to admin and wallet is empty, grant this many credits
    # so they can create the stage campaign pool (0 = do not grant).
    admin_bootstrap_credits: int = 10_000

    # Telegram notifications
    tg_bot_token: str = ""
    tg_chat_ids: str = ""
    # Optional proxy only for Bot API (api.telegram.org)
    # Formats: host:port | login:pass@host:port | http://… | socks5://…
    tg_proxy: str = ""
    tg_bot_username: str = ""
    # Public site URL for webhook, e.g. https://miogames.ru
    public_base_url: str = "https://miogames.ru"
    tg_webhook_secret: str = ""

    # Shared credits ledger on Skachuha (docker: http://pricewatch-app-1)
    skachuha_internal_url: str = ""
    skachuha_internal_key: str = ""

    # Solar Game Platform API (pilot). mode: mock | live
    solar_api_mode: str = "mock"
    solar_api_base_url: str = "https://solar-api.devastation.ru"
    solar_app_id: str = ""
    solar_client_secret: str = ""
    solar_redirect_uri: str = "https://games.devastation.ru/auth/solar/callback"
    # Credits charged when granting a promo via Solar API
    solar_promo_credits_cost: int = 100

    # Optional SMTP (email alerts); empty = disabled
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False

    @property
    def smtp_from_address(self) -> str:
        return (self.smtp_from or self.smtp_user or "").strip()

    @property
    def cors_origins_list(self) -> list[str]:
        raw = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        if raw == ["*"]:
            return ["*"]
        return raw

    @property
    def tg_chat_id_list(self) -> list[str]:
        return [cid.strip() for cid in self.tg_chat_ids.split(",") if cid.strip()]

    @property
    def admin_email_set(self) -> set[str]:
        return {
            e.strip().lower()
            for e in self.admin_emails.split(",")
            if e.strip()
        }

    @property
    def admin_telegram_username_set(self) -> set[str]:
        return {
            u.strip().lstrip("@").lower()
            for u in self.admin_telegram_usernames.split(",")
            if u.strip()
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
