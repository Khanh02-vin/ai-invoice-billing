// Test khoá hành vi lưu mã QR theo nền tảng.
//
// Lỗi đã từng xảy ra: ghi ảnh vào Directory.Documents trên iOS — đó là sandbox
// của app, KHÔNG phải Thư viện ảnh, nên app ngân hàng không thấy ảnh. Đó là lỗi
// chặn toàn bộ luồng tự điền số tiền.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const SRC = new URL("../src/lib/qrSave.js", import.meta.url);

test("iOS không ghi vào Documents — phải qua share sheet để lưu vào Ảnh", async () => {
  const src = await readFile(SRC, "utf8");
  // Lấy đoạn nhánh iOS
  const iosBlock = src.split('getPlatform() === "ios"')[1]?.split("Android: Pictures")[0] || "";
  assert.ok(iosBlock.length > 0, "phải có nhánh riêng cho iOS");
  assert.match(iosBlock, /shareQrImage/, "iOS phải đi qua shareQrImage mở share sheet");
  assert.doesNotMatch(
    iosBlock,
    /Directory\.Documents/,
    "iOS không được dùng Directory.Documents — đó là sandbox, app ngân hàng không đọc được",
  );
});

test("Android ghi vào ExternalStorage (hiện trong Thư viện ảnh)", async () => {
  const src = await readFile(SRC, "utf8");
  assert.match(
    src,
    /directory:\s*Directory\.ExternalStorage/,
    "Android phải ghi vào ExternalStorage/Pictures để app khác thấy được",
  );
});

test("Info.plist có NSPhotoLibraryAddUsageDescription", async () => {
  const { default: plistlib } = await import("node:fs/promises").then(() => ({ default: null }));
  // plistlib không có trong Node; đọc thô và kiểm tra chuỗi key.
  const plist = await readFile(new URL("../ios/App/App/Info.plist", import.meta.url), "utf8");
  assert.match(
    plist,
    /<key>NSPhotoLibraryAddUsageDescription<\/key>/,
    "thiếu key này thì iOS kill app khi ghi vào Thư viện ảnh",
  );
});
