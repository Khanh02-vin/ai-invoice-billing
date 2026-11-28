"""Tài khoản ngân hàng theo user — GET/PUT/DELETE, cần Bearer token."""

from __future__ import annotations


def test_bank_account_lifecycle(make_user, client):
    _, headers = make_user("bankuser")
    url = "/auth/bank-account"

    r = client.get(url, headers=headers)
    assert r.status_code == 200 and r.json() == {"account": None}

    r = client.put(
        url,
        headers=headers,
        json={
            "bank_bin": "970422",
            "account": "0123456789",
            "account_name": "NGUYEN VAN A",
            "bank_app_id": "mb",
        },
    )
    assert r.status_code == 200
    assert r.json()["account"]["bank_bin"] == "970422"

    r = client.get(url, headers=headers)
    assert r.json()["account"]["account"] == "0123456789"

    # Ghi đè (một dòng/user, không nhân đôi)
    r = client.put(
        url,
        headers=headers,
        json={"bank_bin": "970436", "account": "999999999"},
    )
    assert r.status_code == 200
    assert r.json()["account"]["bank_bin"] == "970436"
    assert r.json()["account"]["account_name"] == ""

    assert client.delete(url, headers=headers).status_code == 200
    assert client.delete(url, headers=headers).status_code == 404


def test_bank_account_requires_auth(client):
    assert client.get("/auth/bank-account").status_code == 401
    assert client.put("/auth/bank-account", json={}).status_code == 401


def test_bank_account_validation(make_user, client):
    _, headers = make_user("bankuser2")
    url = "/auth/bank-account"

    assert client.put(url, headers=headers, json={"bank_bin": "12", "account": "0123456789"}).status_code == 400
    assert client.put(url, headers=headers, json={"bank_bin": "970422", "account": "abc"}).status_code == 400
    assert client.put(url, headers=headers, json={"bank_bin": "970422", "account": "12345"}).status_code == 400


def test_bank_account_is_per_user(make_user, client):
    _, headers_a = make_user("bankuser3")
    _, headers_b = make_user("bankuser4")
    payload = {"bank_bin": "970422", "account": "0123456789"}

    assert client.put("/auth/bank-account", headers=headers_a, json=payload).status_code == 200
    assert client.get("/auth/bank-account", headers=headers_b).json() == {"account": None}
