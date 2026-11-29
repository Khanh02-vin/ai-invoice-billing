// Test tìm theo tên món và gợi ý quán tương tự.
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

const { discoverPlaces, similarPlaces } = await import("../src/lib/repo.js");
const { normalizeName } = await import("../src/lib/geo.js");

const BASE_LAT = 10.7769;
const BASE_LON = 106.7009;

function place(id, name, category, dishes, latOffset, lonOffset = 0) {
  return {
    id,
    name,
    normalized_name: normalizeName(name),
    status: "verified",
    category,
    lat: BASE_LAT + latOffset,
    lon: BASE_LON + lonOffset,
    dishes,
    tiktok_url: "",
  };
}

function seed() {
  TABLES.places.length = 0;
  TABLES.spends.length = 0;
  TABLES.places.push(
    place("p_bun", "Quán Cô Ba", "restaurant", "bún bò, nem nướng", 0.001),
    place("p_pho", "Phở Thìn", "restaurant", "phở bò", 0.002),
    // Quán bún rất xa (≈120 km) — dùng để test tìm theo món không lọc bán kính
    place("p_far", "Quán Xa Xôi", "restaurant", "bún bò", 1.1),
    place("p_cafe", "Cà phê A", "cafe", "cà phê sữa", 0.003),
  );
  // Mỗi quán 1 lần chi
  TABLES.spends.push(
    { id: "s1", place_id: "p_bun", amount: 60000, party_size: 1, occurred_at: Date.now() },
    { id: "s2", place_id: "p_pho", amount: 70000, party_size: 1, occurred_at: Date.now() },
    { id: "s3", place_id: "p_far", amount: 65000, party_size: 1, occurred_at: Date.now() },
    { id: "s4", place_id: "p_cafe", amount: 40000, party_size: 1, occurred_at: Date.now() },
  );
}

test("tìm theo tên món khớp trường dishes", async () => {
  seed();
  const out = await discoverPlaces({ lat: BASE_LAT, lon: BASE_LON, radiusKm: 3, q: "bún bò" });
  const ids = [...out.priced, ...out.unpriced].map((p) => p.id);
  assert.ok(ids.includes("p_bun"), "phải tìm thấy quán có món bún bò");
  assert.ok(!ids.includes("p_cafe"), "không được trả quán cà phê");
});

test("tìm theo món KHÔNG giới hạn bán kính (quán ở xa vẫn ra)", async () => {
  seed();
  const out = await discoverPlaces({ lat: BASE_LAT, lon: BASE_LON, radiusKm: 3, q: "bún bò" });
  const ids = [...out.priced, ...out.unpriced].map((p) => p.id);
  assert.ok(ids.includes("p_far"), "quán bún ở xa phải hiện khi tìm theo món");
  assert.equal(out.searching_dish, true);
});

test("tìm theo tên quán vẫn lọc theo bán kính", async () => {
  seed();
  const out = await discoverPlaces({ lat: BASE_LAT, lon: BASE_LON, radiusKm: 3, q: "Quán Xa Xôi" });
  const ids = [...out.priced, ...out.unpriced].map((p) => p.id);
  assert.equal(out.searching_dish, false, "khớp tên quán thì không phải tìm theo món");
  assert.ok(!ids.includes("p_far"), "quán ở 120km phải bị lọc khỏi tìm theo tên quán");
});

test("đánh dấu matched_on = dishes khi khớp qua món", async () => {
  seed();
  const out = await discoverPlaces({ q: "nem nướng" });
  const hit = [...out.priced, ...out.unpriced].find((p) => p.id === "p_bun");
  assert.equal(hit.matched_on, "dishes");
});

test("quán tương tự: cùng loại + chênh giá ≤30% + trong 3km", async () => {
  seed();
  const rows = await similarPlaces("p_bun", { lat: BASE_LAT, lon: BASE_LON, radiusKm: 3 });
  const ids = rows.map((r) => r.id);
  // p_pho: cùng restaurant, 70k vs 60k → chênh 16.7% → đủ điều kiện
  assert.ok(ids.includes("p_pho"));
  // p_cafe: khác loại
  assert.ok(!ids.includes("p_cafe"), "khác loại quán thì không gợi ý");
  // p_far: cùng loại, giá 65k nhưng ở 120km
  assert.ok(!ids.includes("p_far"), "quá bán kính thì không gợi ý");
});

test("quán tương tự: loại bỏ khi chênh giá quá 30%", async () => {
  seed();
  // Quán cà phê 100k vs cà phê 40k → chênh 150% → bỏ
  TABLES.places.push(place("p_cafe2", "Cà phê Đắt", "cafe", "cà phê", 0.0031));
  TABLES.spends.push({ id: "s5", place_id: "p_cafe2", amount: 100000, party_size: 1, occurred_at: Date.now() });

  const rows = await similarPlaces("p_cafe", { lat: BASE_LAT, lon: BASE_LON, radiusKm: 3 });
  assert.ok(!rows.some((r) => r.id === "p_cafe2"), "chênh 150% phải bị loại");
});

test("quán tương tự: không tính quán chưa định danh và không tự trả chính nó", async () => {
  seed();
  TABLES.places.push({
    id: "p_ghost",
    name: "",
    normalized_name: "",
    status: "unidentified",
    category: "restaurant",
    lat: BASE_LAT,
    lon: BASE_LON,
  });
  TABLES.spends.push({ id: "s6", place_id: "p_ghost", amount: 60000, party_size: 1, occurred_at: Date.now() });

  const rows = await similarPlaces("p_bun", { lat: BASE_LAT, lon: BASE_LON, radiusKm: 3 });
  assert.ok(!rows.some((r) => r.id === "p_bun"), "không trả chính nó");
  assert.ok(!rows.some((r) => r.id === "p_ghost"), "quán chưa định danh không có cơ sở so sánh");
});

test("quán tương tự của quán chưa có mức chi → mảng rỗng", async () => {
  seed();
  TABLES.places.push(place("p_new", "Quán Mới", "restaurant", "", 0.0015));
  const rows = await similarPlaces("p_new", { lat: BASE_LAT, lon: BASE_LON, radiusKm: 3 });
  assert.deepEqual(rows, []);
});
