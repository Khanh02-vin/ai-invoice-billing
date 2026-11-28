"""Refresh/revoke token. Đăng nhập bằng mật khẩu thuần — không email, không OAuth."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from pydantic import BaseModel

from ..api.deps import user_repo as _get_repo
from ..auth.security import create_refresh_token, create_token, decode_refresh_token
from ..errors import AppError

router = APIRouter(prefix="/auth", tags=["auth-ext"])


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest):
    """Refresh access token via refresh token."""
    decoded = decode_refresh_token(payload.refresh_token)
    if not decoded:
        raise AppError("INVALID_TOKEN", "Refresh token khong hop le.", status=401)
    user_id, jti = decoded
    user_repo = _get_repo()
    valid_user_id = user_repo.is_refresh_token_valid(jti)
    if not valid_user_id or valid_user_id != user_id:
        raise AppError("INVALID_TOKEN", "Refresh token khong hop le hoac da thu hoi.", status=401)
    # Issue new refresh token (rotation).
    new_jti = secrets.token_urlsafe(32)
    expires_at = (datetime.now(UTC) + timedelta(days=30)).isoformat()
    user_repo.revoke_refresh_token(jti)
    user_repo.store_refresh_token(new_jti, user_id, expires_at)
    new_refresh = create_refresh_token(user_id, new_jti)
    new_access = create_token(user_id)
    return TokenResponse(access_token=new_access, refresh_token=new_refresh)


@router.post("/revoke")
def revoke(payload: RefreshRequest):
    """Revoke a refresh token."""
    decoded = decode_refresh_token(payload.refresh_token)
    if not decoded:
        # Gracefully return success to avoid token enumeration.
        return {"message": "Refresh token da duoc thu hoi."}
    _, jti = decoded
    user_repo = _get_repo()
    user_repo.revoke_refresh_token(jti)
    return {"message": "Refresh token da duoc thu hoi."}
