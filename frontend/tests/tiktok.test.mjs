// Chọn địa chỉ → mở TikTok: khóa cả URL lẫn cách mở trên web và trong APK/IPA.
import assert from "node:assert/strict";
import test from "node:test";

import { openTiktok, tiktokSearchUrl } from "../src/labels.js";

const NAME = "Cà phê Nhà Gỗ";
const URL = "https://www.tiktok.com/search?q=C%C3%A0%20ph%C3%AA%20Nh%C3%A0%20G%E1%BB%97";

function withWindow(value, fn) {
  const hadWindow = Object.hasOwn(globalThis, "window");
  const original = globalThis.window;
  globalThis.window = value;
  try {
    return fn();
  } finally {
    if (hadWindow) globalThis.window = original;
    else delete globalThis.window;
  }
}

test("tiktokSearchUrl mã hoá tên quán có dấu và khoảng trắng", () => {
  assert.equal(tiktokSearchUrl(NAME), URL);
  assert.equal(tiktokSearchUrl(""), "https://www.tiktok.com/search?q=");
});

test("web/PWA mở TikTok trong tab mới", () => {
  const calls = [];
  withWindow({ open: (...args) => { calls.push(args); return {}; } }, () => openTiktok(NAME));
  assert.deepEqual(calls, [[URL, "_blank", "noopener,noreferrer"]]);
});

test("Capacitor đẩy TikTok ra trình duyệt hệ thống", () => {
  const calls = [];
  withWindow({
    Capacitor: { isNativePlatform: () => true },
    location: { assign: (url) => calls.push(url) },
  }, () => openTiktok(NAME));
  assert.deepEqual(calls, [URL]);
});
