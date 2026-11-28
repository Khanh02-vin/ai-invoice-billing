// Test bảng deeplink app ngân hàng.
import test from "node:test";
import assert from "node:assert/strict";
import { BANK_APPS, BANK_OPTIONS, bankApp, bankName } from "../src/banks.js";

test("bankApp tra ve scheme + package cho BIN da biet", () => {
  const target = bankApp("970422");
  assert.equal(target.scheme, "mbmobile://");
  assert.equal(target.package, "com.mbmobile");
});

test("BIN la khong co trong bang -> null (chi chep clipboard)", () => {
  assert.equal(bankApp("999999"), null);
  assert.equal(bankApp(""), null);
  assert.equal(bankApp(undefined), null);
});

test("ngan hang khong khai bao app -> null", () => {
  // Standard Chartered có app: "" trong BANKS
  assert.equal(bankApp("970410"), null);
  assert.equal(bankName("970410"), "Standard Chartered");
});

test("moi entry trong BANK_APPS deu co scheme va package", () => {
  for (const [key, info] of Object.entries(BANK_APPS)) {
    assert.ok(info.scheme, `${key} thiếu scheme`);
    assert.ok(info.package, `${key} thiếu package`);
    assert.match(info.scheme, /^[a-z][a-z0-9+.-]*:\/\//, `${key} scheme sai định dạng`);
    assert.ok(info.package.includes("."), `${key} package sai định dạng`);
  }
});

test("moi app trong BANKS deu ton tai trong BANK_APPS (khong tro toi key chet)", () => {
  for (const option of BANK_OPTIONS) {
    if (!option.app) continue;
    assert.ok(BANK_APPS[option.app], `${option.name} trỏ tới app "${option.app}" không có trong BANK_APPS`);
  }
});
