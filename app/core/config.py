from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Warehouse Pro"
    app_env: str = "dev"
    database_url: str = "sqlite:///./warehouse_pro.db"
    secret_key: str = "change-me-in-production"
    access_token_expire_minutes: int = 60
    log_level: str = "INFO"
    cors_origins: str = "*"


@lru_cache
def get_settings() -> Settings:
    return Settings()
