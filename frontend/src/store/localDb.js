// Kho dữ liệu trên máy — IndexedDB thuần, không thư viện ngoài.
//
// Không có server: mọi bản ghi chi tiêu, địa điểm, phiên giao dịch chờ và cài
// đặt đều nằm ở đây. Ảnh biên lai lưu dạng Blob (không base64) để không phình DB.

const DB_NAME = "quanh-ta";
const DB_VERSION = 1;
const STORES = ["spends", "places", "pending", "settings"];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: name === "settings" ? "key" : "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, run) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const result = run(transaction.objectStore(store));
        transaction.oncomplete = () => resolve(result?.result ?? result);
        transaction.onerror = () => reject(transaction.error);
        if (result && "onsuccess" in result) result.onerror = () => reject(result.error);
      }),
  );
}

// iOS 15.0–15.3 chưa có crypto.randomUUID (chỉ có từ Safari 15.4) nên phải dò.
export function newId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  }
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// --- spends ---

export function putSpend(spend) {
  return tx("spends", "readwrite", (s) => s.put(spend));
}

export function listSpends() {
  return tx("spends", "readonly", (s) => s.getAll()).then((rows) =>
    (rows || []).sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at))),
  );
}

export function deleteSpend(id) {
  return tx("spends", "readwrite", (s) => s.delete(id));
}

export function getSpend(id) {
  return tx("spends", "readonly", (s) => s.get(id));
}

// --- places ---

export function putPlace(place) {
  return tx("places", "readwrite", (s) => s.put(place));
}

export function deletePlace(id) {
  return tx("places", "readwrite", (s) => s.delete(id));
}

export function listPlaces() {
  return tx("places", "readonly", (s) => s.getAll()).then((rows) => rows || []);
}

/**
 * Tìm địa điểm trùng: cùng tên đã chuẩn hoá và nằm trong 50 m.
 * Không có toạ độ thì chỉ so tên.
 *
 * Bỏ qua quán "unidentified" (chưa có tên) — chúng không thể trùng tên được, và
 * nếu tính vào thì một lần quét chưa đặt tên sẽ "nuốt" lần đặt tên sau.
 */
export function findPlaceMatch(normalizedName, lat, lon) {
  return listPlaces().then((places) => {
    const sameName = places.filter(
      (p) => p.status !== "unidentified" && p.normalized_name === normalizedName,
    );
    if (!sameName.length) return null;
    if (lat == null || lon == null) return sameName[0];
    const withDistance = sameName.map((p) => ({
      place: p,
      km: p.lat == null || p.lon == null ? Infinity : haversine(lat, lon, p.lat, p.lon),
    }));
    withDistance.sort((a, b) => a.km - b.km);
    return withDistance[0].km <= 0.05 ? withDistance[0].place : null;
  });
}

function haversine(lat1, lon1, lat2, lon2) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

// --- pending (phiên giao dịch chờ) ---

export function putPending(pending) {
  return tx("pending", "readwrite", (s) => s.put(pending));
}

export function listPending() {
  return tx("pending", "readonly", (s) => s.getAll()).then((rows) =>
    (rows || []).sort((a, b) => (b.created_at || 0) - (a.created_at || 0)),
  );
}

export function getPending(id) {
  return tx("pending", "readonly", (s) => s.get(id));
}

export function deletePending(id) {
  return tx("pending", "readwrite", (s) => s.delete(id));
}

/** Bỏ hết phiên chờ — dùng khi ghi đè lịch nhắc để không tồn đọng. */
export function clearPending() {
  return tx("pending", "readwrite", (s) => s.clear());
}

// --- settings ---

export async function getSetting(key, fallback = null) {
  const row = await tx("settings", "readonly", (s) => s.get(key));
  return row ? row.value : fallback;
}

export async function getAllSettings() {
  const rows = await tx("settings", "readonly", (s) => s.getAll());
  const out = {};
  for (const row of rows || []) out[row.key] = row.value;
  return out;
}

export function setSetting(key, value) {
  return tx("settings", "readwrite", (s) => s.put({ key, value }));
}
