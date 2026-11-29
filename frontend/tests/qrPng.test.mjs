// Test vẽ QR ra PNG cho chức năng "Lưu mã QR".
//
// Không có canvas thật trong Node nên giả lập tối thiểu — kiểm tra đúng phần
// dễ sai: vùng lặng (quiet zone) và việc module nào được vẽ.
import test from "node:test";
import assert from "node:assert/strict";

const calls = [];
let canvasSize = 0;

globalThis.document = {
  createElement(tag) {
    assert.equal(tag, "canvas");
    const ctx = {
      fillStyle: "",
      fillRect(x, y, w, h) {
        calls.push({ fill: ctx.fillStyle, x, y, w, h });
      },
    };
    return {
      width: 0,
      height: 0,
      set width(v) { canvasSize = v; this._w = v; },
      get width() { return this._w; },
      set height(v) { this._h = v; },
      get height() { return this._h; },
      getContext() { return ctx; },
      toDataURL(type) {
        assert.equal(type, "image/png");
        return "data:image/png;base64,FAKE";
      },
    };
  },
};

const { qrPngDataUrl } = await import("../src/qrSvg.js");
const { buildVietQrPayload } = await import("../src/vietqrPayload.js");

test("trả về data URL PNG", () => {
  calls.length = 0;
  const payload = buildVietQrPayload({ bankBin: "970436", account: "0011000123456", amount: 50000 });
  const out = qrPngDataUrl(payload, 720);
  assert.match(out, /^data:image\/png;base64,/);
});

test("canvas đúng kích thước yêu cầu", () => {
  calls.length = 0;
  const payload = buildVietQrPayload({ bankBin: "970436", account: "0011000123456" });
  qrPngDataUrl(payload, 720);
  assert.equal(canvasSize, 720);
});

test("tô nền trắng toàn canvas trước khi vẽ module", () => {
  calls.length = 0;
  const payload = buildVietQrPayload({ bankBin: "970436", account: "0011000123456" });
  qrPngDataUrl(payload, 400);
  const first = calls[0];
  assert.equal(first.fill, "#fff");
  assert.equal(first.x, 0);
  assert.equal(first.y, 0);
  assert.equal(first.w, 400);
  assert.equal(first.h, 400);
});

test("có vẽ module đen (không phải ảnh trắng trơn)", () => {
  calls.length = 0;
  const payload = buildVietQrPayload({ bankBin: "970436", account: "0011000123456" });
  qrPngDataUrl(payload, 400);
  const dark = calls.filter((c) => c.fill === "#111");
  assert.ok(dark.length > 10, `phải vẽ nhiều module, nhận được ${dark.length}`);
});

test("có chừa vùng lặng: module đầu không bắt đầu ở toạ độ 0", () => {
  calls.length = 0;
  const payload = buildVietQrPayload({ bankBin: "970436", account: "0011000123456" });
  qrPngDataUrl(payload, 400, 4);
  const dark = calls.filter((c) => c.fill === "#111");
  const minX = Math.min(...dark.map((c) => c.x));
  const minY = Math.min(...dark.map((c) => c.y));
  assert.ok(minX > 0, "phải có lề trắng bên trái");
  assert.ok(minY > 0, "phải có lề trắng phía trên");
});
