from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    # Dipisah koma. Dipakai berurutan bila model utama penuh, habis kuota, atau tidak tersedia.
    gemini_fallback_models: str = "gemini-3.5-flash-lite,gemini-3.1-flash-lite"
    gemini_embed_model: str = "gemini-embedding-2"

    google_client_id: str = ""
    google_client_secret: str = ""
    demo_mode: bool = True
    email_override_to: str = ""

    midtrans_server_key: str = ""
    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v23.0"
    whatsapp_template: str = ""
    # live: lowongan asli dari papan resmi. sample: lowongan fiktif, seluruh alur email bisa didemokan.
    job_source: Literal["live", "sample"] = "live"
    jooble_api_key: str = ""
    # Tiap negara punya indeks sendiri. Dibatasi ke domain Jooble karena kunci ikut di URL.
    jooble_host: Annotated[str, Field(pattern=r"^([a-z]{2}\.)?jooble\.org$")] = "jooble.org"

    frontend_url: str = "http://localhost:8081"
    backend_url: str = "http://localhost:8000"
    vapid_subject: str = "mailto:admin@example.com"

    var_dir: Path = ROOT / "var"
    inbox_interval: float = 10
    gmail_interval: float = 30
    # Jeda balasan HR simulasi (detik)
    sim_reply_min: float = 8
    sim_reply_max: float = 45

    # Selama uji coba semua fitur gratis. Ubah ke false untuk mengaktifkan lagi batas dan paywall.
    all_features_free: bool = True
    free_apply_limit: int = 5
    match_threshold: int = 90
    price_apply_all: int = 29_000
    price_simulator: int = 19_000
    price_bundle: int = 39_000
    max_upload_bytes: int = 10 * 1024 * 1024
    max_documents: int = 8

    @property
    def gemini_models(self) -> list[str]:
        names = [self.gemini_model, *self.gemini_fallback_models.split(",")]
        return list(dict.fromkeys(n.strip() for n in names if n.strip()))

    @property
    def gmail_ready(self) -> bool:
        """Gmail nyata hanya aktif bila alamat pengalihan demo sudah diisi."""
        configured = bool(self.google_client_id and self.google_client_secret)
        return configured and (not self.demo_mode or bool(self.email_override_to))

    @property
    def prices(self) -> dict[str, int]:
        return {
            "apply_all": self.price_apply_all,
            "simulator": self.price_simulator,
            "bundle": self.price_bundle,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
