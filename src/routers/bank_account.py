"""Tài khoản ngân hàng của user — dùng để nhận tiền và để mở app khi chuyển khoản."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..api.deps import current_user
from ..api.deps import user_repo as _get_repo
from ..errors import AppError
from ..models import User

router = APIRouter(prefix="/auth/bank-account", tags=["bank-account"])

_BIN_RE = re.compile(r"^\d{6}$")
_ACCOUNT_RE = re.compile(r"^\d{6,19}$")


class BankAccountIn(BaseModel):
    bank_bin: str = Field(default="", max_length=6)
    account: str = Field(default="", max_length=19)
    account_name: str = Field(default="", max_length=64)
    bank_app_id: str = Field(default="", max_length=32)


def _payload(row) -> dict | None:
    if row is None:
        return None
    return {
        "bank_bin": row.bank_bin,
        "account": row.account,
        "account_name": row.account_name,
        "bank_app_id": row.bank_app_id,
    }


@router.get("")
def get_bank_account(user: User = Depends(current_user)):
    """Tài khoản đã liên kết, hoặc `null` nếu chưa liên kết."""
    return {"account": _payload(_get_repo().get_linked_bank(user.id))}


@router.put("")
def put_bank_account(payload: BankAccountIn, user: User = Depends(current_user)):
    bank_bin = payload.bank_bin.strip()
    account = payload.account.strip()
    if not _BIN_RE.match(bank_bin):
        raise AppError("INVALID_BANK_BIN", "Mã ngân hàng (BIN) phải là 6 chữ số.", status=400)
    if not _ACCOUNT_RE.match(account):
        raise AppError("INVALID_ACCOUNT", "Số tài khoản phải gồm 6-19 chữ số.", status=400)
    row = _get_repo().upsert_linked_bank(
        user.id,
        bank_bin=bank_bin,
        account=account,
        account_name=payload.account_name.strip(),
        bank_app_id=payload.bank_app_id.strip(),
    )
    return {"account": _payload(row)}


@router.delete("")
def delete_bank_account(user: User = Depends(current_user)):
    if not _get_repo().delete_linked_bank(user.id):
        raise AppError("NOT_LINKED", "Chưa có tài khoản ngân hàng nào được liên kết.", status=404)
    return {"message": "Đã bỏ liên kết tài khoản ngân hàng."}
