"""Client IP sau reverse proxy — chống giả mạo X-Forwarded-For, chống gộp bucket.

Caddy APPEND IP thật vào CUỐI XFF và mặc định KHÔNG set X-Real-IP. Vì vậy:
- lấy phần tử cuối (đầu do client tự gửi → giả mạo được, không được tin);
- không đọc X-Real-IP (giá trị đó đến thẳng từ client).
"""

from __future__ import annotations

from src.security.api_rate_limit import _client_ip_from_scope

TRUSTED = {"172.28.0.10"}


def scope(client: str, **headers: str) -> dict:
    return {
        "client": (client, 12345),
        "headers": [(k.replace("_", "-").lower().encode(), v.encode()) for k, v in headers.items()],
    }


def test_uses_last_forwarded_for_from_caddy():
    # "6.6.6.6" do client gửi; Caddy nối IP thật vào cuối.
    s = scope("172.28.0.10", x_forwarded_for="6.6.6.6, 203.0.113.9")
    assert _client_ip_from_scope(s, TRUSTED) == "203.0.113.9"


def test_spoofed_leading_entry_cannot_change_bucket():
    a = scope("172.28.0.10", x_forwarded_for="6.6.6.1, 203.0.113.9")
    b = scope("172.28.0.10", x_forwarded_for="9.9.9.9, 203.0.113.9")
    assert _client_ip_from_scope(a, TRUSTED) == _client_ip_from_scope(b, TRUSTED)


def test_ignores_x_real_ip_from_client():
    # Caddy không set X-Real-IP → header này là do client gửi, phải bị bỏ qua.
    s = scope("172.28.0.10", x_real_ip="7.7.7.7")
    assert _client_ip_from_scope(s, TRUSTED) == "172.28.0.10"


def test_ignores_headers_from_untrusted_peer():
    s = scope("198.51.100.7", x_forwarded_for="1.2.3.4")
    assert _client_ip_from_scope(s, TRUSTED) == "198.51.100.7"


def test_no_trusted_proxies_means_no_header():
    s = scope("127.0.0.1", x_forwarded_for="1.2.3.4")
    assert _client_ip_from_scope(s, set()) == "127.0.0.1"


def test_garbage_header_falls_back_to_peer():
    s = scope("172.28.0.10", x_forwarded_for="not-an-ip")
    assert _client_ip_from_scope(s, TRUSTED) == "172.28.0.10"
