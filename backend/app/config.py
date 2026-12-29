from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def direct(url: str) -> str:
    """Neon's pooled address forgets settings between queries, so the direct one is used. asyncpg doesn't know `channel_binding`."""
    parts = urlsplit(url)
    query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if k != "channel_binding"])
    login, at, host = parts.netloc.rpartition("@")
    if host.partition(":")[0].endswith(".neon.tech"):
        host = host.replace("-pooler.", ".")
    return urlunsplit(parts._replace(netloc=login + at + host, query=query))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql://postgres:postgres@localhost:5432/chargeguard"
    # All tables live in this schema, away from the ones Neon Auth makes.
    database_schema: str = Field("chargeguard", pattern=r"^[a-z_][a-z0-9_]*$")
    # Ends in /auth. Without it, only the demo store can be opened.
    neon_auth_base_url: str = ""
    # Encrypts gateway keys. Changing it makes saved keys unreadable.
    secret_key: str = "local-only-secret-change-me"
    # On AWS, jobs are announced here and the worker function runs them. Empty: they run inside this service.
    sqs_queue_url: str = ""
    # Address of the website. Requests from any other site are refused.
    site_url: str = "http://localhost:3000"
    # Public address of this API. PayPal webhooks are only set up when it is https. Empty: the website's own /api.
    public_url: str = ""

    # Which commit is running, set by the deploy.
    commit_sha: str = ""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-latest"
    drafts_per_day: int = 25

    resend_api_key: str = ""
    mail_from: str = "ChargeGuard <onboarding@resend.dev>"

    @property
    def live(self) -> bool:
        return self.site_url.startswith("https://")

    @model_validator(mode="after")
    def check_secrets(self):
        if self.live and len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY needs 32 characters or more when the site is live")
        self.site_url = self.site_url.rstrip("/")
        if self.live and not self.public_url:
            self.public_url = f"{self.site_url}/api"
        self.database_url = direct(self.database_url)
        return self


@lru_cache
def settings() -> Settings:
    return Settings()
