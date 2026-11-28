#!/usr/bin/env python3
"""Đặt lại mật khẩu khi không có email/SMTP — chạy trực tiếp trên server.

Không có endpoint HTTP nào làm việc này (tránh lỗ hổng đổi mật khẩu người khác),
nên quản trị viên chạy tay:

    python3 scripts/reset-password.py <username> [--password MẬT_KHẨU]

Không truyền --password thì script hỏi (không lộ mật khẩu vào shell history).
Đổi mật khẩu xong sẽ thu hồi mọi refresh token của user đó.
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from datetime import UTC, datetime

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main() -> int:
    parser = argparse.ArgumentParser(description="Đặt lại mật khẩu Quanh Ta")
    parser.add_argument("username", help="Tên đăng nhập")
    parser.add_argument("--password", help="Mật khẩu mới (bỏ trống để hỏi)")
    args = parser.parse_args()

    password = args.password
    if not password:
        password = getpass.getpass("Mật khẩu mới: ")
        if password != getpass.getpass("Nhập lại: "):
            print("Mật khẩu nhập lại không khớp.", file=sys.stderr)
            return 1
    if len(password) < 6:
        print("Mật khẩu phải có ít nhất 6 ký tự.", file=sys.stderr)
        return 1

    from src.auth.security import hash_password
    from src.config import get_settings
    from src.store.sql_repository import UserRepository, init_database

    db = init_database(get_settings().database_path)
    repo = UserRepository(db)
    user = repo.get_by_username(args.username)
    if user is None:
        print(f"Không tìm thấy user '{args.username}'.", file=sys.stderr)
        return 1

    if not repo.update_password(user.id, hash_password(password)):
        print("Cập nhật mật khẩu thất bại.", file=sys.stderr)
        return 1

    from sqlmodel import select

    from src.models import RefreshToken

    with db.get_session() as session:
        rows = session.exec(
            select(RefreshToken).where(RefreshToken.user_id == user.id)
        ).all()
        for row in rows:
            row.revoked = True
            session.add(row)
        session.commit()

    print(
        f"Đã đặt lại mật khẩu cho '{args.username}' và thu hồi {len(rows)} phiên "
        f"lúc {datetime.now(UTC).isoformat(timespec='seconds')}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
