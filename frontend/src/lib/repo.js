// Nghiệp vụ chạy trên máy — thay cho các endpoint server cũ.
//
// Port của src/routers/spends.py (draft→confirm, ghim địa điểm) và src/routers/
// discover.py (band + chấm điểm), bỏ phần auth/HTTP.

import * as db from "../store/localDb.js";
import { normalizeName } from "./geo.js";
import { categoryFromText } from "./category.js";
import { bandContains, bandFrom, score, DEFAULT_RADIUS_KM } from "./discovery.js";
import { haversineKm } from "./geo.js";

/** Dựng payload spend cho UI — cùng hình dạng với response cũ. */
export function spendPayload(spend, place) {
  const amount = spend.amount || 0;
  const party = Math.max(spend.party_size || 1, 1);
  return {
    id: spend.id,
    place_id: spend.place_id,
    place_name: place?.name || "Địa điểm chưa rõ",
    category: place?.category || "other",
    address: place?.address || "",
    lat: place?.lat ?? null,
    lon: place?.lon ?? null,
    dishes: place?.dishes || "",
    tiktok_url: place?.tiktok_url || "",
    amount,
    party_size: party,
    spend_per_person: Math.round(amount / party),
    occurred_at: spend.occurred_at,
    note: spend.note || "",
    has_receipt: Boolean(spend.receipt_blob),
  };
}

/** Tất cả chi tiêu kèm thông tin địa điểm. */
export async function listSpendPayloads() {
  const [spends, places] = await Promise.all([db.listSpends(), db.listPlaces()]);
  const byId = new Map(places.map((p) => [p.id, p]));
  return spends.map((s) => spendPayload(s, byId.get(s.place_id)));
}

/**
 * Tìm hoặc tạo địa điểm: cùng tên đã chuẩn hoá trong 50 m → dùng lại;
 * không có thì tạo mới. Bản port của `SpendDraftConfirm` + `find_match`.
 */
export async function resolvePlace({
  placeName,
  category = "other",
  address = "",
  lat = null,
  lon = null,
  dishes = "",
  tiktokUrl = "",
}) {
  const name = (placeName || "").trim() || "Địa điểm chưa rõ";
  const normalized = normalizeName(name);
  const existing = await db.findPlaceMatch(normalized, lat, lon);
  if (existing) return existing;
  const place = {
    id: db.newId(),
    name,
    normalized_name: normalized,
    // Đoán loại từ tên quán + món gợi ý khi người dùng không chỉ định rõ.
    category: category && category !== "other" ? category : categoryFromText(name, dishes),
    address: address || "",
    lat,
    lon,
    dishes: (dishes || "").trim(),
    tiktok_url: (tiktokUrl || "").trim(),
    created_at: Date.now(),
  };
  await db.putPlace(place);
  return place;
}

/**
 * Lưu một quán chưa ghé (chưa có lần chi nào). Dùng khi lướt thấy quán hay,
 * hoặc khi ghim trên bản đồ. Quán nằm ở nhóm "chưa rõ giá" cho tới lần chi đầu.
 */
export async function savePlace({ name, category, address, lat, lon, dishes, tiktokUrl }) {
  const place = await resolvePlace({
    placeName: name,
    category,
    address,
    lat,
    lon,
    dishes,
    tiktokUrl,
  });
  return place;
}

/** Ghi một lần chi tiêu (thay POST /spends). */
export async function createSpend({ placeName, category, address, lat, lon, placeId, amount, partySize, note }) {
  let place = placeId ? { id: placeId, name: placeName, category, address, lat, lon } : null;
  if (!place) place = await resolvePlace({ placeName, category, address, lat, lon });
  const spend = {
    id: db.newId(),
    place_id: place.id,
    amount: Math.round(Number(amount) || 0),
    party_size: Math.max(1, Math.round(Number(partySize) || 1)),
    note: (note || "").slice(0, 200),
    occurred_at: Date.now(),
    receipt_blob: null,
    created_at: Date.now(),
  };
  await db.putSpend(spend);
  return spendPayload(spend, place);
}

/** Gắn ảnh biên lai (thay POST /spends/{id}/receipt). */
export async function attachReceipt(spendId, blob) {
  const spend = await db.getSpend(spendId);
  if (!spend) return null;
  spend.receipt_blob = blob;
  await db.putSpend(spend);
  return spend;
}

/**
 * Chốt một phiên chờ thành chi tiêu: ghim địa điểm + tạo spend + xoá phiên.
 * Bản port của POST /spends/drafts/{id}/confirm.
 */
export async function confirmPending(
  pendingId,
  { category = "other", placeName, note, placeId, dishes = "", tiktokUrl = "" } = {},
) {
  const pending = await db.getPending(pendingId);
  if (!pending) return null;

  // Người dùng đã chạm chọn một quán có sẵn trong 50 m → ghim vào đúng quán đó
  // thay vì tạo mới theo tên chủ tài khoản trên QR.
  let place = placeId ? (await db.listPlaces()).find((p) => p.id === placeId) : null;

  if (place) {
    // Bổ sung thông tin còn thiếu nhưng không ghi đè dữ liệu đã có.
    let dirty = false;
    if (!place.dishes && dishes) { place.dishes = dishes.trim(); dirty = true; }
    if (!place.tiktok_url && tiktokUrl) { place.tiktok_url = tiktokUrl.trim(); dirty = true; }
    if ((!place.category || place.category === "other") && category !== "other") {
      place.category = category; dirty = true;
    }
    if (dirty) await db.putPlace(place);
  } else {
    const name = placeName || pending.merchant_name || "Địa điểm chưa rõ";
    place = await resolvePlace({
      placeName: name,
      category,
      lat: pending.lat,
      lon: pending.lon,
      dishes,
      tiktokUrl,
    });
  }
  const spend = {
    id: db.newId(),
    place_id: place.id,
    amount: Math.round(Number(pending.amount) || 0),
    party_size: Math.max(1, Math.round(Number(pending.party_size) || 1)),
    note: (note ?? pending.note ?? "").slice(0, 200),
    occurred_at: Date.now(),
    receipt_blob: null,
    created_at: Date.now(),
  };
  await db.putSpend(spend);
  await db.deletePending(pendingId);
  return spendPayload(spend, place);
}

/**
 * Tìm quán gần toạ độ vừa quét.
 *
 * QR cá nhân ở quán nhỏ chỉ ghi tên chủ tài khoản ("NGUYEN VAN A"), nên không
 * thể dùng tên từ QR để nhận ra quán. Toạ độ lúc quét mới là tín hiệu đáng tin.
 *
 * GPS trong nhà/quán ở VN lệch 15–40 m, và quán hay sát vách trong cùng hẻm —
 * nên KHÔNG tự chọn quán gần nhất. Trả về vài ứng viên để người dùng chạm chọn.
 *
 * @param {number} lat
 * @param {number} lon
 * @param {{radiusM?: number, limit?: number}} [opts]
 * @returns {Promise<Array<{id, name, category, address, lat, lon, dishes, tiktok_url, distance_m, spend_per_person, visits}>>}
 */
export async function nearbyPlaces(lat, lon, { radiusM = 50, limit = 3 } = {}) {
  if (lat == null || lon == null) return [];
  const [places, spends] = await Promise.all([db.listPlaces(), db.listSpends()]);

  const stats = new Map();
  for (const spend of spends) {
    const row = stats.get(spend.place_id) || { total: 0, count: 0 };
    row.total += spend.amount / Math.max(spend.party_size || 1, 1);
    row.count += 1;
    stats.set(spend.place_id, row);
  }

  const radiusKm = radiusM / 1000;
  const rows = [];
  for (const place of places) {
    if (place.lat == null || place.lon == null) continue;
    const km = haversineKm(lat, lon, place.lat, place.lon);
    if (km > radiusKm) continue;
    const row = stats.get(place.id);
    rows.push({
      id: place.id,
      name: place.name,
      category: place.category || "other",
      address: place.address || "",
      lat: place.lat,
      lon: place.lon,
      dishes: place.dishes || "",
      tiktok_url: place.tiktok_url || "",
      distance_m: Math.round(km * 1000),
      spend_per_person: row?.count ? Math.round(row.total / row.count) : null,
      visits: row?.count || 0,
    });
  }
  rows.sort((a, b) => a.distance_m - b.distance_m);
  return rows.slice(0, limit);
}

/** Band mức chi mỗi người theo loại (thay GET /discover/bands). */
export async function computeBands() {
  const rows = await listSpendPayloads();
  const byCategory = {};
  for (const row of rows) {
    (byCategory[row.category] ||= []).push(row.spend_per_person);
  }
  const out = {};
  for (const [category, values] of Object.entries(byCategory)) {
    const band = bandFrom(values, category);
    if (band) out[category] = band;
  }
  return out;
}

/**
 * Gợi ý địa điểm theo mức chi (thay GET /discover).
 * `coords` = { lat, lon } | null; `q` lọc theo tên.
 */
export async function discoverPlaces({ lat, lon, radiusKm = DEFAULT_RADIUS_KM, category, q, limit = 20 } = {}) {
  const [spends, places] = await Promise.all([db.listSpends(), db.listPlaces()]);
  const bands = await computeBands();

  const perPlace = new Map();
  for (const spend of spends) {
    const row = perPlace.get(spend.place_id) || { total: 0, count: 0, last: 0 };
    row.total += spend.amount / Math.max(spend.party_size || 1, 1);
    row.count += 1;
    row.last = Math.max(row.last, spend.occurred_at || 0);
    perPlace.set(spend.place_id, row);
  }

  const needle = normalizeName(q || "");
  const scored = [];
  for (const place of places) {
    if (category && place.category !== category) continue;
    if (needle && !String(place.normalized_name || "").includes(needle)) continue;

    const stats = perPlace.get(place.id);
    const spendPerPerson = stats?.count ? Math.round(stats.total / stats.count) : null;
    const distanceKm =
      lat != null && lon != null && place.lat != null && place.lon != null
        ? haversineKm(lat, lon, place.lat, place.lon)
        : null;

    if (distanceKm != null && distanceKm > radiusKm) continue;

    const { total } = score({
      spendPerPerson,
      band: bands[place.category] || null,
      distanceKm,
      categoryAffinity: category ? 1 : 0.5,
      historyAffinity: Math.min((stats?.count || 0) / 3, 1),
      radiusKm,
    });

    scored.push({
      id: place.id,
      name: place.name,
      category: place.category,
      address: place.address || "",
      lat: place.lat ?? null,
      lon: place.lon ?? null,
      dishes: place.dishes || "",
      tiktok_url: place.tiktok_url || "",
      spend_per_person: spendPerPerson,
      visits: stats?.count || 0,
      distance_km: distanceKm,
      fits: bandContains(bands[place.category] || null, spendPerPerson),
      score: total,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const priced = scored.filter((p) => p.spend_per_person != null);
  const unpriced = scored.filter((p) => p.spend_per_person == null);
  return { priced: priced.slice(0, limit), unpriced: unpriced.slice(0, limit), bands };
}

/**
 * Tra địa chỉ chữ → toạ độ (Nominatim/OSM). Cần mạng, không cần API key.
 *
 * Dùng khi bạn copy địa chỉ quán từ TikTok/Facebook lúc đang ở nhà, rồi dán vào
 * app — không phải lúc đứng trước quán.
 *
 * Độ chính xác phụ thuộc cách viết (đã thử thực tế):
 *   "146 Pasteur, Ho Chi Minh City"     → đúng số nhà
 *   "Bun bo Hue Nguyen Du Ho Chi Minh"  → đúng quán
 *   "Pasteur, Quan 1, Ho Chi Minh"      → KHÔNG tìm thấy
 * Nên kết quả luôn là GỢI Ý để người dùng xác nhận, không tự lưu.
 *
 * @returns {Promise<Array<{name, address, lat, lon}>>} tối đa 3 kết quả
 */
export async function geocodeAddress(text, limit = 3) {
  const query = (text || "").trim();
  if (!query) return [];
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2" +
      `&accept-language=vi&limit=${limit}&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const rows = await res.json();
    return (rows || [])
      .map((row) => ({
        name: (row.name || "").trim(),
        address: row.display_name || "",
        lat: Number(row.lat),
        lon: Number(row.lon),
      }))
      .filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon));
  } catch {
    return [];
  }
}

/**
 * Tra ngược toạ độ → tên địa điểm (Nominatim/OSM). Cần mạng.
 *
 * Chỉ trả tên khi OSM thật sự có POI tại toạ độ đó. Quán nhỏ không có trên OSM
 * thì `name` rỗng — không đoán bừa tên từ tên đường.
 *
 * @returns {Promise<{name: string, address: string, isPoi: boolean}>}
 */
export async function reverseGeocode(lat, lon) {
  const empty = { name: "", address: "", isPoi: false };
  if (lat == null || lon == null) return empty;
  try {
    const url =
      "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18" +
      `&addressdetails=1&accept-language=vi&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return empty;

    const data = await res.json();
    // `name` chỉ có khi toạ độ trúng một POI (quán, cửa hàng, toà nhà có tên).
    // Không có name thì chỉ còn tên đường — không dùng làm tên quán.
    const name = (data?.name || "").trim();
    const addr = data?.address || {};
    const street = addr.road || addr.pedestrian || addr.footway || "";
    return {
      name,
      address: data?.display_name || "",
      isPoi: Boolean(name) && name !== street,
    };
  } catch {
    return empty;
  }
}
