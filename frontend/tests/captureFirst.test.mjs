// Test mô hình "ghi trước, định danh sau" ở tầng dữ liệu.
//
// IndexedDB giả: đủ cho localDb.js (get/put/getAll/delete) và repo.js.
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
              const index = table.findIndex((r) => (r.id ?? r.key) === key);
              if (index >= 0) table[index] = row;
              else table.push(row);
              return makeRequest(row.id);
            },
            get(id) {
              return makeRequest(table.find((r) => (r.id ?? r.key) === id));
            },
            getAll() {
              return makeRequest([...table]);
            },
            delete(id) {
              const index = table.findIndex((r) => (r.id ?? r.key) === id);
              if (index >= 0) table.splice(index, 1);
              return makeRequest(undefined);
            },
          };
          // localDb gán `transaction.oncomplete` SAU khi lấy request → setter
          // mới kích hoạt resolve (nếu không promise treo mãi).
          return {
            objectStore: () => store,
            error: null,
            get oncomplete() {
              return onComplete;
            },
            set oncomplete(fn) {
              onComplete = fn;
              queueMicrotask(() => fn?.());
            },
            set onerror(_) {},
          };
        },
      };
      request.onsuccess?.();
    });
    return request;
  },
};

const { createUnidentifiedPlace, identifyPlace, confirmPending, computeBands, spendPayload } =
  await import("../src/lib/repo.js");

function reset() {
  TABLES.places.length = 0;
  TABLES.spends.length = 0;
  TABLES.pending.length = 0;
  TABLES.settings.length = 0;
}

test("confirmPending không có tên → tạo quán chưa định danh, KHÔNG dùng tên từ QR", async () => {
  reset();
  TABLES.pending.push({
    id: "pend1",
    amount: 50000,
    party_size: 1,
    merchant_name: "NGUYEN VAN A",
    lat: 10.77,
    lon: 106.69,
    note: "",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend1", {});

  assert.equal(spend.place_name, "", "tên quán phải rỗng, không lấy tên chủ tài khoản");
  assert.equal(spend.place_status, "unidentified");
  assert.equal(TABLES.places.length, 1);
  assert.equal(TABLES.places[0].name, "");
  assert.equal(TABLES.places[0].status, "unidentified");
  assert.equal(TABLES.places[0].raw_qr_name, "NGUYEN VAN A");
  assert.equal(TABLES.spends[0].raw_qr_name, "NGUYEN VAN A");
  assert.equal(TABLES.spends[0].scan_lat, 10.77);
  assert.equal(TABLES.spends[0].scan_lon, 106.69);
});

test("quán chưa định danh bị loại khỏi thống kê p25–p75", async () => {
  reset();
  // 5 lần chi ở quán chưa định danh + 1 quán verified
  for (let i = 0; i < 5; i += 1) {
    const place = await createUnidentifiedPlace({ lat: 10.7, lon: 106.7, rawQrName: "CHU TK" });
    TABLES.spends.push({
      id: `s${i}`,
      place_id: place.id,
      amount: 100000,
      party_size: 1,
      occurred_at: Date.now(),
    });
  }
  const real = { id: "real1", name: "Cà phê A", normalized_name: "ca phe a", status: "verified", category: "cafe", lat: 10.7, lon: 106.7 };
  TABLES.places.push(real);
  TABLES.spends.push({ id: "sr", place_id: "real1", amount: 40000, party_size: 1, occurred_at: Date.now() });

  const bands = await computeBands();
  // Chỉ 1 mẫu verified → dùng band mặc định của cafe, KHÔNG bị 5 mẫu 100k làm lệch
  assert.equal(bands.cafe.isDefault, true);
  assert.equal(bands.cafe.low, 30000);
  assert.equal(bands.cafe.high, 60000);
  assert.equal(bands.other, undefined, "không được sinh band từ quán chưa định danh");
});

test("đặt tên chuyển sang verified và giữ nguyên place_id của spend", async () => {
  reset();
  const place = await createUnidentifiedPlace({ lat: 10.77, lon: 106.69, rawQrName: "TRAN THI B" });
  TABLES.spends.push({ id: "sp1", place_id: place.id, amount: 45000, party_size: 1, occurred_at: Date.now() });

  const updated = await identifyPlace(place.id, {
    name: "Bún cá cay Lê Lợi",
    dishes: "bún cá",
    lat: 10.771,
    lon: 106.691,
  });

  assert.equal(updated.status, "verified");
  assert.equal(updated.name, "Bún cá cay Lê Lợi");
  assert.equal(updated.category, "restaurant", "tự đoán loại từ món");
  assert.equal(TABLES.spends[0].place_id, place.id, "spend vẫn trỏ đúng quán");

  const payload = spendPayload(TABLES.spends[0], updated);
  assert.equal(payload.place_name, "Bún cá cay Lê Lợi");
  assert.equal(payload.place_status, "verified");
});

test("đặt tên trùng quán đã có trong 50m → gộp, không tạo bản ghi thứ hai", async () => {
  reset();
  TABLES.places.push({
    id: "existing",
    name: "Cà phê A",
    normalized_name: "ca phe a",
    status: "verified",
    category: "cafe",
    lat: 10.77,
    lon: 106.69,
  });
  const ghost = await createUnidentifiedPlace({ lat: 10.7701, lon: 106.6901 });
  TABLES.spends.push({ id: "sg", place_id: ghost.id, amount: 30000, party_size: 1, occurred_at: Date.now() });

  await identifyPlace(ghost.id, { name: "Cà phê A" });

  assert.equal(TABLES.places.length, 1, "bản chưa định danh phải bị xoá sau khi gộp");
  assert.equal(TABLES.spends[0].place_id, "existing", "spend được trỏ sang quán đã có");
});

test("đặt tên rỗng → báo lỗi, không đổi gì", async () => {
  reset();
  const place = await createUnidentifiedPlace({ lat: 10.7, lon: 106.7 });
  await assert.rejects(() => identifyPlace(place.id, { name: "   " }), /Nhập tên quán/);
  assert.equal(TABLES.places[0].status, "unidentified");
});

test("lần sau: tự khớp quán đã định danh trong 50m khi chỉ có MỘT ứng viên", async () => {
  reset();
  TABLES.places.push({
    id: "known1",
    name: "Cà phê A",
    normalized_name: "ca phe a",
    status: "verified",
    category: "cafe",
    lat: 10.77,
    lon: 106.69,
  });
  TABLES.pending.push({
    id: "pend2",
    amount: 45000,
    party_size: 1,
    merchant_name: "NGUYEN VAN A",
    lat: 10.7701,
    lon: 106.6901,
    note: "",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend2", {});

  assert.equal(spend.place_id, "known1", "phải ghim vào quán đã biết, không tạo mới");
  assert.equal(spend.place_name, "Cà phê A");
  assert.equal(spend.place_status, "verified");
  assert.equal(TABLES.places.length, 1, "không được tạo thêm quán");
});

test("có 2 quán trong 50m → KHÔNG tự gán, để chưa định danh", async () => {
  reset();
  TABLES.places.push(
    { id: "a", name: "Quán A", normalized_name: "quan a", status: "verified", category: "restaurant", lat: 10.77, lon: 106.69 },
    { id: "b", name: "Quán B", normalized_name: "quan b", status: "verified", category: "restaurant", lat: 10.7702, lon: 106.6902 },
  );
  TABLES.pending.push({
    id: "pend3",
    amount: 60000,
    party_size: 1,
    merchant_name: "TRAN THI B",
    lat: 10.7701,
    lon: 106.6901,
    note: "",
    created_at: Date.now(),
  });

  const spend = await confirmPending("pend3", {});

  assert.equal(spend.place_status, "unidentified", "gán bừa sẽ tính tiền nhầm quán bên cạnh");
  assert.equal(spend.place_name, "");
});
