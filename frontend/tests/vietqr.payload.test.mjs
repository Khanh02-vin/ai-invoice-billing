// Dựng payload QR NAPAS 247 ngay trong app — không gọi vietqr.io.
// Backend src/qr.py đọc ngược đúng chuỗi này, nên tạo và quét khớp nhau.
import assert from "node:assert/strict";
import test from "node:test";

import { buildVietQrPayload, toAscii } from "../src/vietqrPayload.js";
import { BANKS, bankName } from "../src/banks.js";

function tlvFields(text) {
  const out = [];
  let i = 0;
  while (i + 4 <= text.length) {
    const tag = text.slice(i, i + 2);
    const size = Number(text.slice(i + 2, i + 4));
    if (!Number.isInteger(size)) break;
    out.push([tag, text.slice(i + 4, i + 4 + size)]);
    i += 4 + size;
  }
  return out;
}

function field(text, tag) {
  return tlvFields(text).find(([t]) => t === tag)?.[1];
}

function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

test("các tag cấp gốc theo thứ tự tăng dần: 00,01,38,53,54,58,62,63", () => {
  // Sai thứ tự thì app ngân hàng đọc tuần tự vẫn qua nhưng bỏ qua số tiền —
  // lỗi im lặng, không decode nào bắt được. Phải khóa bằng thứ tự.
  const p = buildVietQrPayload({
    bankBin: "970422",
    account: "0123456789",
    amount: 125000,
    content: "Ca phe",
  });
  const tags = tlvFields(p).map(([t]) => t);
  assert.deepEqual(tags, ["00", "01", "38", "53", "54", "58", "62", "63"]);
  assert.ok(p.endsWith("6304" + p.slice(-4)));
});

test("QR tĩnh: 54 không xuất hiện, 58 ngay sau 53", () => {
  const tags = tlvFields(buildVietQrPayload({ bankBin: "970422", account: "0123456789" })).map(
    ([t]) => t
  );
  assert.deepEqual(tags, ["00", "01", "38", "53", "58", "63"]);
});

test("QR động: tag 01 = 12, có tag 54, CRC đúng", () => {
  const p = buildVietQrPayload({
    bankBin: "970422",
    account: "0123456789",
    amount: 125000,
    content: "Ca phe",
  });
  assert.equal(field(p, "01"), "12");
  assert.equal(field(p, "54"), "125000");
  assert.equal(field(p, "53"), "704");
  assert.equal(field(p, "58"), "VN");
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test("QR tĩnh: tag 01 = 11, không có tag 54", () => {
  const p = buildVietQrPayload({ bankBin: "970422", account: "0123456789" });
  assert.equal(field(p, "01"), "11");
  assert.equal(field(p, "54"), undefined);
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test("tag 38 đủ GUI NAPAS + BIN + số tài khoản + service code QRIBFTTA", () => {
  const p = buildVietQrPayload({ bankBin: "970422", account: "0123456789" });
  const merchant = tlvFields(field(p, "38"));
  assert.equal(merchant.find(([t]) => t === "00")[1], "A000000727");
  assert.equal(merchant.find(([t]) => t === "02")[1], "QRIBFTTA");
  const beneficiary = tlvFields(merchant.find(([t]) => t === "01")[1]);
  assert.equal(beneficiary.find(([t]) => t === "00")[1], "970422");
  assert.equal(beneficiary.find(([t]) => t === "01")[1], "0123456789");
});

test("tag 62-08 là ASCII, độ dài TLV tính theo byte sau khi bỏ dấu", () => {
  const p = buildVietQrPayload({
    bankBin: "970422",
    account: "0123456789",
    amount: 50000,
    content: "Cà phê sáng Đặng",
  });
  const outer = tlvFields(field(p, "62"));
  const inner = outer.find(([t]) => t === "08")[1];
  assert.equal(inner, "Ca phe sang Dang");
  assert.equal(field(p, "62").length, 20); // 08 + "16" + 16 ký tự ASCII
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test("bỏ dấu tiếng Việt", () => {
  assert.equal(toAscii("Cà phê sáng Quanh Ta — Đặng"), "Ca phe sang Quanh Ta Dang");
  assert.equal(toAscii("  nhiều   khoảng   trắng  "), "nhieu khoang trang");
});

test("nội dung dài bị cắt còn 25 ký tự ASCII", () => {
  const p = buildVietQrPayload({
    bankBin: "970422",
    account: "0123456789",
    content: "a".repeat(60),
  });
  const inner = tlvFields(field(p, "62")).find(([t]) => t === "08")[1];
  assert.equal(inner.length, 25);
});

test("thiếu BIN hoặc số tài khoản thì báo lỗi", () => {
  assert.throws(() => buildVietQrPayload({ bankBin: "12", account: "0123456789" }));
  assert.throws(() => buildVietQrPayload({ bankBin: "970422", account: "" }));
  assert.throws(() => buildVietQrPayload({ bankBin: "970422", account: "abc" }));
});

test("bảng ngân hàng tĩnh có BIN 6 số và tra được tên", () => {
  for (const bin of Object.keys(BANKS)) assert.match(bin, /^\d{6}$/);
  assert.equal(bankName("970422"), "MB Bank");
  assert.equal(bankName("999999"), "BIN 999999");
  assert.equal(bankName(""), "");
});
