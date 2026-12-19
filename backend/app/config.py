from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # On Supabase: the session pooler address (port 5432).
    database_url: str = "postgresql://postgres:postgres@localhost:5432/chargeguard"
    # All tables live in this schema, so one Supabase project can hold several apps.
    database_schema: str = Field("chargeguard", pattern=r"^[a-z_][a-z0-9_]*$")
    supabase_url: str = ""
    supabase_anon_key: str = ""
    # Encrypts gateway keys. Changing it makes saved keys unreadable.
    secret_key: str = "local-only-secret-change-me"
    # The scheduler sends this to run due jobs.
    job_secret: str = "local-only"
    # Address of the website. Requests from any other site are refused.
    site_url: str = "http://localhost:3000"
    # Public address of this API. PayPal webhooks are only set up when it is https.
    public_url: str = ""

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
        if self.live and (len(self.secret_key) < 32 or len(self.job_secret) < 32):
            raise ValueError("SECRET_KEY and JOB_SECRET need 32 characters or more when the site is live")
        if ":6543" in self.database_url:
            raise ValueError("Use the session pooler on port 5432. Port 6543 forgets settings between queries")
        return self


@lru_cache
def settings() -> Settings:
    return Settings()
