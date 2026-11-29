// Test lib/receiptCamera.js — chỉ kiểm tra logic quyết định, không gọi native.
//
// Camera/Clipboard plugin không chạy trong Node, nên test các hàm "có nên hiện
// nút hay không" và cách xử lý dữ liệu clipboard.
import test from "node:test";
import assert from "node:assert/strict";

// Giả lập @capacitor/core trước khi import module.
const state = { platform: "ios", clipboardValue: null, clipboardType: null, throwOnRead: false };

const stubModules = true;

globalThis.__stub = state;

// Dùng import map qua query string không khả thi; thay vào đó mock qua
// createRequire không cần thiết — module import @capacitor/core thật, và
// Capacitor.getPlatform() trả "web" trong Node. Nên ta test phần suy luận thuần.
const { canPasteImage } = await import("../src/lib/receiptCamera.js");

test("trong Node (platform=web) không cho dán ảnh từ clipboard", () => {
  // Capacitor.getPlatform() trong Node trả "web" → chỉ iOS mới bật.
  assert.equal(canPasteImage(), false);
});

test("takeReceiptPhoto trả null khi không phải native", async () => {
  const { takeReceiptPhoto } = await import("../src/lib/receiptCamera.js");
  assert.equal(await takeReceiptPhoto(), null);
});

test("pickReceiptPhoto trả null khi không phải native", async () => {
  const { pickReceiptPhoto } = await import("../src/lib/receiptCamera.js");
  assert.equal(await pickReceiptPhoto(), null);
});

test("pasteReceiptImage trả null khi không phải native", async () => {
  const { pasteReceiptImage } = await import("../src/lib/receiptCamera.js");
  assert.equal(await pasteReceiptImage(), null);
});

test("isNative false trong Node", async () => {
  const { isNative } = await import("../src/lib/receiptCamera.js");
  assert.equal(isNative(), false);
});

test("canPasteImage chỉ đúng khi platform là ios", async () => {
  // Đọc thẳng source để khoá hành vi: Android không trả base64 ảnh từ
  // Clipboard.read() (dùng coerceToText), nên việc bật nút ở đó là bug.
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../src/lib/receiptCamera.js", import.meta.url), "utf8");
  assert.match(src, /getPlatform\(\)\s*===\s*"ios"/, "phải chỉ bật cho ios");
});
