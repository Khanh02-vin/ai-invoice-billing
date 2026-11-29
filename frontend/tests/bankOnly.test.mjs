// Test phiên "Mở NH tự quét": không quét QR trước nên app không biết số tiền.
//
// Rủi ro chính cần khoá: không được lưu một khoản chi 0 đồng vào lịch sử.
import test from "node:test";
import assert from "node:assert/strict";

const TABLES = { places: [], spends: [], pending: [], settings: [] };

function makeRequest(result) {
  const req = { result, error: null, onsuccess: null, onerror: null };
  queueMicrotask(() => req.onsuccess?.());
  return req;
}

globalThis.indexedDB = {
  open() {
    const request = { result: null, error: null, onsuccess: null };
    queueMicrotask(() => {
      request.result = {
        objectStoreNames: { contains: () => true },
        transaction(storeName) {
          const table = (TABLES[storeName] ||= []);
          let onComplete = null;
          const store = {
            put(row) {
              const key = row.id ?? row.key;
              const i = table.findIndex((r) => (r.id ?? r.key) === key);
              if (i >= 0) table[i] = row;
              else table.push(row);
              return makeRequest(key);
            },
            get(id) {
              return makeRequest(table.find((r) => (r.id ?? r.key) === id));
            },
            getAll() {
              return makeRequest([...table]);
            },
            delete(id) {
              const i = table.findIndex((r) => (r.id ?? r.key) === id);
              if (i >= 0) table.splice(i, 1);
              return makeRequest(undefined);
            },
          };
          return {
            objectStore: () => store,
            error: null,
            get oncomplete() { return onComplete; },
            set oncomplete(fn) { onComplete = fn; queueMicrotask(() => fn?.()); },
            set onerror(_) {},
          };
        },
      };
      request.onsuccess?.();
    });
    return request;
  },
};

const { confirmPending, createUnidentifiedPlace } = await import("../src/lib/repo.js");

function reset() {
  for (const key of Object.keys(TABLES)) TABLES[key].length = 0;
}

test("phiên không có số tiền: confirmPending vẫn tạo spend 0đ — nên UI phải chặn trước", async () => {
  reset();
  TABLES.pending.push({
    id: "pend_bankonly",
    amount: 0,
    party_size: 1,
    merchant_name: "",
    lat: 10.77,
    lon: 106.69,
    note: "",
    source: "bank-only",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend_bankonly", {});

  // Hành vi tầng dữ liệu: ghi đúng số tiền nhận được (0). Việc chặn 0đ là
  // trách nhiệm của UI (finishConfirm kiểm tra trước khi gọi).
  assert.equal(spend.amount, 0);
  assert.equal(spend.place_status, "unidentified");
});

test("phiên bank-only không có tên quán → chưa định danh, không bịa tên", async () => {
  reset();
  TABLES.pending.push({
    id: "pend_bo2",
    amount: 45000,
    party_size: 1,
    merchant_name: "",
    lat: 10.77,
    lon: 106.69,
    note: "",
    source: "bank-only",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend_bo2", {});
  assert.equal(spend.place_name, "");
  assert.equal(spend.place_status, "unidentified");
});

test("nhập số tiền sau khi mở NH: ghi lại phiên rồi chốt đúng số", async () => {
  reset();
  const pending = {
    id: "pend_bo3",
    amount: 0,
    party_size: 1,
    merchant_name: "",
    lat: 10.77,
    lon: 106.69,
    note: "",
    source: "bank-only",
    created_at: Date.now(),
  };
  TABLES.pending.push(pending);

  // UI ghi số người dùng nhập vào phiên trước khi chốt (ScanView.finishConfirm).
  await (await import("../src/store/localDb.js")).putPending({ ...pending, amount: 72000 });
  const spend = await confirmPending("pend_bo3", {});

  assert.equal(spend.amount, 72000);
});

test("phiên bank-only không có toạ độ thì không khớp quán nào (đúng: không đoán)", async () => {
  reset();
  const known = {
    id: "p_known",
    name: "Quán A",
    normalized_name: "quan a",
    status: "verified",
    category: "restaurant",
    lat: 10.77,
    lon: 106.69,
  };
  TABLES.places.push(known);
  TABLES.pending.push({
    id: "pend_bo4",
    amount: 50000,
    party_size: 1,
    merchant_name: "",
    lat: null,
    lon: null,
    note: "",
    source: "bank-only",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend_bo4", {});
  assert.equal(spend.place_status, "unidentified");
  assert.equal(TABLES.places.length, 2, "tạo quán chưa định danh mới, không ghim bừa");
});

test("createUnidentifiedPlace chấp nhận không có toạ độ", async () => {
  reset();
  const place = await createUnidentifiedPlace({ lat: null, lon: null, rawQrName: "" });
  assert.equal(place.status, "unidentified");
  assert.equal(place.lat, null);
});
