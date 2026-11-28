"""Cấu hình theo môi trường với fail-fast khi production thiếu secret.

Nguyên tắc (PLAN mục 3):
- Không commit secret, không dùng default JWT secret ở production.
- Production config từ chối JWT_SECRET mặc định hoặc thiếu.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

DEFAULT_DEV_SECRET = "dev-secret-change-me-please-32bytes-min"
_DEFAULT_DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]


def _bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _list_env(name: str, default: list[str]) -> list[str]:
    raw = os.getenv(name)
    if not raw:
        return default
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    """Cấu hình ứng dụng đọc từ biến môi trường."""

    environment: str = field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    debug: bool = field(default_factory=lambda: _bool_env("APP_DEBUG", default=False))

    # Auth
    jwt_secret: str = field(default_factory=lambda: os.getenv("JWT_SECRET", DEFAULT_DEV_SECRET))
    jwt_algorithm: str = field(default_factory=lambda: os.getenv("JWT_ALGO", "HS256"))
    jwt_expiry_days: int = field(default_factory=lambda: int(os.getenv("JWT_EXPIRY_DAYS", "7")))
    open_registration: bool = field(
        default_factory=lambda: _bool_env("OPEN_REGISTRATION", default=False)
    )
    # CORS
    cors_origins: list[str] = field(
        default_factory=lambda: _list_env("CORS_ORIGINS", _DEFAULT_DEV_ORIGINS)
    )

    # Base URL công khai của API — dùng cho link trong tài liệu/redirect.
    app_url: str = field(default_factory=lambda: os.getenv("APP_URL", ""))

    # Rate limiting (sliding window, per endpoint policy)
    # Format for env: RL_AUTH_LOGIN=5:60 means 5 requests per 60 seconds.
    rate_limit_auth_login: str = field(
        default_factory=lambda: os.getenv("RL_AUTH_LOGIN", "5:60")
    )
    rate_limit_auth_register: str = field(
        default_factory=lambda: os.getenv("RL_AUTH_REGISTER", "3:60")
    )
    rate_limit_auth_resend: str = field(
        default_factory=lambda: os.getenv("RL_AUTH_RESEND", "3:300")
    )
    # Quên mật khẩu: giới hạn chặt để tránh flooding Gmail (drop/spam) & dò tài khoản.
    rate_limit_auth_forgot: str = field(
        default_factory=lambda: os.getenv("RL_AUTH_FORGOT", "3:3600")
    )

    def rate_limit_policy(self, name: str) -> tuple[int, int]:
        """Trả về (max_requests, window_seconds) cho một chính sách.

        Mô env: "<max_requests>:<window_seconds>".
        """
        raw = getattr(self, name, "10:60")
        try:
            max_str, window_str = str(raw).split(":", 1)
            return int(max_str), int(window_str)
        except (ValueError, AttributeError):
            return 10, 60

    database_path: str = field(default_factory=lambda: os.getenv("DATABASE_PATH", "data/spends.db"))

    # Opt-in tường minh: bật /auth/dev-reset-password (đặt lại mật khẩu không cần
    # email). CHỈ dùng trên máy dev; production fail-fast từ chối bật cờ này.
    dev_password_reset: bool = field(
        default_factory=lambda: _bool_env("ALLOW_DEV_PASSWORD_RESET", default=False)
    )

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    def ensure_production_readiness(self) -> None:
        """Fail-fast: production phải có secret riêng, không dùng wildcard CORS."""
        if not self.is_production:
            return
        if self.jwt_secret in (DEFAULT_DEV_SECRET, ""):
            raise RuntimeError(
                "Production yêu cầu JWT_SECRET riêng (không được để mặc định). "
                "Hãy đặt biến môi trường JWT_SECRET."
            )
        if "*" in self.cors_origins:
            raise RuntimeError(
                "Production không cho phép CORS wildcard. "
                "Hãy đặt CORS_ORIGINS danh sách trắng cụ thể."
            )
        if self.debug:
            raise RuntimeError("Production không cho phép APP_DEBUG=true.")
        if self.dev_password_reset:
            raise RuntimeError(
                "Production KHÔNG ĐƯỢC bật ALLOW_DEV_PASSWORD_RESET: endpoint đó cho "
                "đổi mật khẩu mọi tài khoản mà không cần email."
            )


_settings: Settings | None = None
_overrides: dict = {}


def get_settings() -> Settings:
    """Trả về settings — đọc lại env mỗi lần để test monkeypatch hoạt động."""
    global _settings, _overrides
    # Luôn tạo Settings mới từ env hiện tại (để monkeypatch.setenv có hiệu lực)
    base = Settings()
    if _overrides:
        # Áp dụng override nếu có
        data = {}
        for f in base.__dataclass_fields__:
            data[f] = getattr(base, f)
        data.update(_overrides)
        base = Settings(**data)
    _settings = base
    return _settings


def override_settings(**kwargs) -> None:
    """Override settings (dùng cho test)."""
    global _overrides
    _overrides = dict(kwargs)


def reset_settings() -> None:
    """Reset cache (dùng cho test)."""
    global _settings, _overrides
    _settings = None
    _overrides = {}
