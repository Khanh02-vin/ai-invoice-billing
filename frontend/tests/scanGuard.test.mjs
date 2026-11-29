// Test khoá 3 hành vi chống lỗi ở luồng quét tự động:
//   1. Không quét đúp (camera đọc 2.5 khung/giây)
//   2. Không tự quét lại khi đang có phiên chờ
//   3. Sửa được số tiền + huỷ phiên không để lại rác
//
// Đọc source thay vì render React: các hành vi này nằm trong cấu trúc điều kiện
// của ScanView, không tách ra hàm thuần để test được.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const SRC = new URL("../src/ScanView.jsx", import.meta.url);
const load = () => readFile(SRC, "utf8");

test("có khoá chống quét đúp và được kiểm tra trước khi xử lý khung hình", async () => {
  const src = await load();
  assert.match(src, /scanLockRef/, "phải có khoá chống quét đúp");
  const guard = src.match(/readRef\.current = async \(text\) => \{[\s\S]{0,300}/);
  assert.ok(guard, "phải tìm thấy handler đọc QR");
  assert.match(
    guard[0],
    /if \(scanLockRef\.current\) return;/,
    "phải chặn ngay đầu handler — camera bắn nhiều khung/giây",
  );
});

test("khoá được nhả khi QR không có số tiền (để bấm nút mở ngân hàng)", async () => {
  const src = await load();
  const block = src.match(/if \(!effective\) \{[\s\S]{0,400}/);
  assert.ok(block, "phải có nhánh QR không có số tiền");
  assert.match(block[0], /scanLockRef\.current = false/, "phải nhả khoá");
});

test("camera không khởi động khi đang có phiên chờ", async () => {
  const src = await load();
  const effect = src.match(/useEffect\(\(\) => \{\s*let stream = null;[\s\S]{0,1200}/);
  assert.ok(effect, "phải tìm thấy effect mở camera");
  assert.match(
    effect[0],
    /if \(drafts\.length \|\| returnDraft\)/,
    "phải chặn camera khi còn phiên chờ — vuốt từ app NH về sẽ quét lại tờ QR",
  );
  assert.match(
    effect[0],
    /return undefined;/,
    "phải thoát sớm, không mở stream",
  );
});

test("effect camera phụ thuộc phiên chờ để mở lại sau khi xử lý xong", async () => {
  const src = await load();
  assert.match(
    src,
    /\}, \[attempt, drafts\.length, returnDraft\]\);/,
    "thiếu dep này thì camera không bao giờ mở lại",
  );
});

test("ô số tiền ở popup được điền sẵn từ phiên và cho sửa", async () => {
  const src = await load();
  assert.match(src, /Số tiền đã chuyển/, "popup phải có ô số tiền");
  // Không còn ràng buộc chỉ hiện ô khi amount = 0
  const popup = src.match(/Bạn đã chuyển khoản xong\?[\s\S]{0,1200}/);
  assert.ok(popup);
  assert.match(
    popup[0],
    /value=\{pendingAmount\}[\s\S]{0,200}onChange=\{\(e\) => setPendingAmount/,
    "ô phải điều khiển được và cho sửa",
  );
});

test("sửa số tiền được ghi vào phiên trước khi chốt", async () => {
  const src = await load();
  const start = src.indexOf("async function finishConfirm");
  assert.ok(start >= 0, "phải tìm thấy finishConfirm");
  // Lấy trọn thân hàm tới lần đóng cách 2 dấu cách.
  const body = src.slice(start, src.indexOf("\n  }\n", start) + 5);

  assert.match(body, /const amount = manual \|\|/, "số trong ô phải thắng số gốc của phiên");
  assert.match(body, /if \(d\.amount !== amount\)/, "phải phát hiện số bị sửa");
  assert.match(body, /putPending\(\{ \.\.\.d, amount \}\)/, "phải ghi số đã sửa vào phiên");
});

test("có nút huỷ phiên và nó xoá khỏi IndexedDB", async () => {
  const src = await load();
  assert.match(src, /Huỷ phiên này/, "phải có nút huỷ rõ ràng");
  const cancel = src.match(/Huỷ phiên này[\s\S]{0,900}/);
  assert.ok(cancel);
  const before = src.slice(0, src.indexOf("Huỷ phiên này"));
  const block = before.slice(before.lastIndexOf("onClick"));
  assert.match(block, /deletePending\(returnDraft\.id\)/, "huỷ phải xoá phiên, không để rác");
});

test("chỉ tự mở ngân hàng khi đúng VietQR (chặn quét nhầm mã Wi-Fi/Zalo)", async () => {
  const src = await load();
  const start = src.indexOf("readRef.current = async");
  assert.ok(start >= 0);
  const body = src.slice(start, src.indexOf("\n  };\n", start));

  assert.match(body, /isVietQr\(parsed\)/, "phải kiểm tra isVietQr trước khi mở");
  const gateAt = body.indexOf("isVietQr(parsed)");
  const openAt = body.indexOf("openBankOneTap");
  assert.ok(gateAt > 0 && openAt > gateAt, "gate phải chạy trước openBankOneTap");
});

test("camera được tắt tường minh trước khi mở app ngân hàng", async () => {
  const src = await load();
  assert.match(src, /stopCameraRef/, "phải có ref tắt camera");
  // Trong openBankOneTap: stopCameraRef phải gọi trước openBankApp
  const fn = src.slice(src.indexOf("async function openBankOneTap"));
  const body = fn.slice(0, fn.indexOf("\n  }\n"));
  const stopAt = body.indexOf("stopCameraRef.current?.()");
  const openAt = body.indexOf("openBankApp(");
  assert.ok(stopAt > 0, "phải tắt camera");
  assert.ok(openAt > stopAt, "tắt camera phải chạy TRƯỚC khi mở app");
});
