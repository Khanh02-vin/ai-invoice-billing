// Test nearbyPlaces: lọc bán kính + xếp theo khoảng cách + mức chi trung bình.
//
// repo.js đọc qua IndexedDB nên phải giả lập tối thiểu phía dưới. Chỉ dùng đúng
// API mà localDb.js gọi: open() → transaction(store) → objectStore() → getAll().
import test from "node:test";
import assert from "node:assert/strict";

// Toạ độ mốc: chợ Bến Thành, TP.HCM
const LAT = 10.7725;
const LON = 106.698;

const TABLES = {
  places: [
    { id: "p1", name: "Quán Sát Vách", lat: LAT, lon: LON },
    // ~22 m về phía bắc
    { id: "p2", name: "Quán Bên Cạnh", lat: LAT + 0.0002, lon: LON },
    // ~110 m
    { id: "p3", name: "Quán Xa", lat: LAT + 0.001, lon: LON },
    // không có toạ độ → phải bị bỏ qua
    { id: "p4", name: "Quán Không Toạ Độ", lat: null, lon: null },
  ],
  spends: [
    { id: "s1", place_id: "p1", amount: 100000, party_size: 1 },
    { id: "s2", place_id: "p1", amount: 60000, party_size: 1 },
    // 2 người → 90k/người
    { id: "s3", place_id: "p2", amount: 180000, party_size: 2 },
  ],
  pending: [],
  settings: [],
};

// --- IndexedDB giả: đủ cho localDb.js đọc ---
// localDb.js gán `transaction.oncomplete` SAU khi lấy request, nên dùng setter
// để chỉ resolve đúng lúc đó (nếu không promise treo mãi).
globalThis.indexedDB = {
  open() {
    const request = { result: null, error: null, onsuccess: null };
    queueMicrotask(() => {
      request.result = {
        objectStoreNames: { contains: () => true },
        transaction(storeName) {
          const req = { result: TABLES[storeName] || [], error: null, onsuccess: null, onerror: null };
          const tx = {
            error: null,
            onerror: null,
            set oncomplete(fn) {
              queueMicrotask(() => {
                req.onsuccess?.();
                fn?.();
              });
            },
          };
          return {
            objectStore: () => ({ getAll: () => req }),
            __tx: tx,
            get oncomplete() {
              return tx.oncomplete;
            },
            set oncomplete(fn) {
              tx.oncomplete = fn;
            },
            set onerror(fn) {
              tx.onerror = fn;
            },
            error: null,
          };
        },
      };
      request.onsuccess?.();
    });
    return request;
  },
};

const { nearbyPlaces } = await import("../src/lib/repo.js");

test("bán kính 50 m chỉ trả quán trong 50 m", async () => {
  const rows = await nearbyPlaces(LAT, LON, { radiusM: 50 });
  const ids = rows.map((r) => r.id);
  assert.ok(ids.includes("p1"));
  assert.ok(ids.includes("p2"));
  assert.ok(!ids.includes("p3"), "quán 110 m phải bị loại");
});

test("sắp theo khoảng cách tăng dần", async () => {
  const rows = await nearbyPlaces(LAT, LON, { radiusM: 50 });
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i - 1].distance_m <= rows[i].distance_m);
  }
});

test("bỏ quán không có toạ độ", async () => {
  const rows = await nearbyPlaces(LAT, LON, { radiusM: 1000 });
  assert.ok(!rows.some((r) => r.id === "p4"));
});

test("mức chi trung bình = tổng bill chia số người, rồi chia số lần", async () => {
  const rows = await nearbyPlaces(LAT, LON, { radiusM: 50 });
  const p1 = rows.find((r) => r.id === "p1");
  assert.equal(p1.spend_per_person, 80000);
  assert.equal(p1.visits, 2);

  const p2 = rows.find((r) => r.id === "p2");
  assert.equal(p2.spend_per_person, 90000);
  assert.equal(p2.visits, 1);
});

test("giới hạn số ứng viên", async () => {
  const rows = await nearbyPlaces(LAT, LON, { radiusM: 5000, limit: 2 });
  assert.equal(rows.length, 2);
});

test("không có toạ độ đầu vào → mảng rỗng", async () => {
  assert.deepEqual(await nearbyPlaces(null, null), []);
  assert.deepEqual(await nearbyPlaces(undefined, 106), []);
});
