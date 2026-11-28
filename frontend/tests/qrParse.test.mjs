// Test port src/qr.py — đọc số tiền từ nội dung QR.
import test from "node:test";
import assert from "node:assert/strict";
import { parseQrText } from "../src/lib/qrParse.js";
import { buildVietQrPayload } from "../src/vietqrPayload.js";

test("JSON có amount + tên quán", () => {
  const r = parseQrText(JSON.stringify({ amount: 125000, merchant_name: "Cà phê A" }));
  assert.equal(r.amount, 125000);
  assert.equal(r.merchant_name, "Cà phê A");
});

test("JSON khoá tiếng Việt + party size", () => {
  const r = parseQrText(JSON.stringify({ sotien: "85.000đ", songuoi: 3 }));
  assert.equal(r.amount, 85000);
  assert.equal(r.party_size, 3);
});

test('"125k" nhân 1000', () => {
  assert.equal(parseQrText(JSON.stringify({ total: "125k" })).amount, 125000);
});

test("URL query string", () => {
  const r = parseQrText("https://x.vn/pay?amount=50000&tenquan=Quan%20B");
  assert.equal(r.amount, 50000);
  assert.equal(r.merchant_name, "Quan B");
});

test("chuỗi số thuần", () => {
  assert.equal(parseQrText("75000").amount, 75000);
});

test("số ngoài khoảng hợp lý → null", () => {
  assert.equal(parseQrText("500").amount, null);
  assert.equal(parseQrText("200000000").amount, null);
});

test("không hiểu gì → null, không đoán bừa", () => {
  const r = parseQrText("xin chao");
  assert.equal(r.amount, null);
  assert.equal(r.raw, "xin chao");
});

test("party_size ngoài 1..50 bị bỏ", () => {
  assert.equal(parseQrText(JSON.stringify({ amount: 50000, songuoi: 99 })).party_size, null);
});

test("EMVCo TLV sinh từ buildVietQrPayload → đọc lại đúng số tiền + tài khoản", () => {
  // Nội dung chuyển khoản đi vào tag 62-08 (additional data), không phải tag 59
  // (merchant name) — nên merchant_name là null là đúng chuẩn.
  const payload = buildVietQrPayload({
    bankBin: "970422",
    account: "0011000123456",
    amount: 125000,
    content: "Quan An",
  });
  const r = parseQrText(payload);
  assert.equal(r.amount, 125000);
  assert.equal(r.bank_bin, "970422");
  assert.equal(r.account, "0011000123456");
});

test("tag 59 là tên đơn vị nhận tiền → đọc thành merchant_name", () => {
  // TLV: 00 02 "01" | 53 03 "704" | 59 07 "QUAN AN"
  const payload = "000201" + "5303704" + "5907QUAN AN";
  assert.equal(parseQrText(payload).merchant_name, "QUAN AN");
});

test("QR tĩnh (không số tiền) vẫn đọc được ngân hàng + tài khoản", () => {
  const payload = buildVietQrPayload({ bankBin: "970422", account: "0011000123456" });
  const r = parseQrText(payload);
  assert.equal(r.amount, null);
  assert.equal(r.bank_bin, "970422");
  assert.equal(r.account, "0011000123456");
});

test("TLV không có tag 53 → không phải QR thanh toán", () => {
  assert.equal(parseQrText("0002010102125802VN6304ABCD").amount, null);
});
