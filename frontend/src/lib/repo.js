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
    place_name: place?.name || "",
    place_status: place?.status || "verified",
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
 *
 * `status: "verified"` khi có tên thật; "unidentified" khi mới chỉ có toạ độ
 * (xem createUnidentifiedPlace).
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
    status: "verified",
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
 * Tạo địa điểm CHƯA ĐỊNH DANH — chỉ có toạ độ lúc quét.
 *
 * Mô hình "ghi trước, định danh sau": lúc trả tiền không bắt người dùng đặt tên.
 * Quán này bị loại khỏi thống kê p25–p75 cho tới khi được đặt tên (xem
 * identifyPlace), để không làm sai lệch khoảng chi bằng dữ liệu vô nghĩa.
 */
export async function createUnidentifiedPlace({ lat, lon, rawQrName = "" }) {
  const place = {
    id: db.newId(),
    name: "",
    normalized_name: "",
    status: "unidentified",
    // Không đoán loại khi chưa biết quán — "other" sẽ làm bẩn band.
    category: "other",
    address: "",
    lat: lat ?? null,
    lon: lon ?? null,
    dishes: "",
    tiktok_url: "",
    raw_qr_name: (rawQrName || "").trim(),
    created_at: Date.now(),
  };
  await db.putPlace(place);
  return place;
}

/**
 * Đặt tên cho quán chưa định danh → chuyển sang verified.
 * Giữ nguyên id nên mọi spend đã trỏ tới quán này tự động có tên.
 */
export async function identifyPlace(placeId, { name, category, address, dishes, tiktokUrl, lat, lon }) {
  const places = await db.listPlaces();
  const place = places.find((p) => p.id === placeId);
  if (!place) return null;

  const trimmed = (name || "").trim();
  if (!trimmed) throw new Error("Nhập tên quán.");

  const nextLat = lat ?? place.lat ?? null;
  const nextLon = lon ?? place.lon ?? null;

  // Trùng tên + gần → gộp: trỏ spend sang quán đã có rồi xoá bản chưa định danh.
  const duplicate = await db.findPlaceMatch(normalizeName(trimmed), nextLat, nextLon);
  if (duplicate && duplicate.id !== place.id) {
    const spends = await db.listSpends();
    for (const spend of spends) {
      if (spend.place_id === place.id) {
        spend.place_id = duplicate.id;
        await db.putSpend(spend);
      }
    }
    await db.deletePlace(place.id);
    return duplicate;
  }

  place.name = trimmed;
  place.normalized_name = normalizeName(trimmed);
  place.status = "verified";
  place.category =
    category && category !== "other" ? category : categoryFromText(trimmed, dishes);
  if (address) place.address = address;
  if (dishes) place.dishes = dishes.trim();
  if (tiktokUrl) place.tiktok_url = tiktokUrl.trim();
  place.lat = nextLat;
  place.lon = nextLon;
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
  } else if (placeName && placeName.trim()) {
    place = await resolvePlace({
      placeName,
      category,
      lat: pending.lat,
      lon: pending.lon,
      dishes,
      tiktokUrl,
    });
  } else {
    // Tự khớp quán đã định danh gần đây — NHƯNG chỉ khi có đúng MỘT ứng viên.
    // GPS trong nhà/quán ở VN lệch 15–40 m và quán hay sát vách, nên nếu có 2
    // quán trong 50 m thì gán bừa sẽ tính tiền quán này cho quán bên cạnh.
    // Nhiều ứng viên → để "chưa định danh", người dùng chọn ở bước truy tìm.
    const candidates = await nearbyPlaces(pending.lat, pending.lon, { radiusM: 50, limit: 3 });
    const sole = candidates.length === 1 ? candidates[0] : null;
    if (sole) {
      place = (await db.listPlaces()).find((p) => p.id === sole.id) || null;
      // Lần quay lại quán quen: bổ sung món nếu lần trước chưa có.
      if (place && !place.dishes && dishes) {
        place.dishes = dishes.trim();
        await db.putPlace(place);
      }
    }
  }

  if (!place) {
    // Không ai đặt tên (và không khớp được quán nào) → tạo quán CHƯA ĐỊNH DANH.
    // KHÔNG dùng pending.merchant_name làm tên: ở quán nhỏ đó là tên chủ tài
    // khoản ("NGUYEN VAN A"), ghi vào sẽ lặng lẽ làm sai dữ liệu.
    place = await createUnidentifiedPlace({
      lat: pending.lat,
      lon: pending.lon,
      rawQrName: pending.merchant_name || "",
    });
  }
  const spend = {
    id: db.newId(),
    place_id: place.id,
    amount: Math.round(Number(pending.amount) || 0),
    party_size: Math.max(1, Math.round(Number(pending.party_size) || 1)),
    note: (note ?? pending.note ?? "").slice(0, 200),
    occurred_at: Date.now(),
    // Toạ độ gốc của lần quét — giữ để gom cụm quán về sau.
    scan_lat: pending.lat ?? null,
    scan_lon: pending.lon ?? null,
    raw_qr_name: (pending.merchant_name || "").slice(0, 120),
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
    // Quán chưa định danh chưa có loại thật — đưa vào sẽ làm bẩn band p25–p75.
    if (row.place_status === "unidentified") continue;
    if (!row.spend_per_person) continue;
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
  // Khớp qua TÊN MÓN thì không lọc bán kính: gõ "bún bò" lúc ở nhà vẫn muốn thấy
  // quán bún bò đã lưu ở xa. Khớp qua tên quán thì vẫn lọc bán kính.
  let searchingDish = false;

  const scored = [];
  for (const place of places) {
    // Quán chưa định danh không có tên/loại thật → không gợi ý.
    if (place.status === "unidentified") continue;
    if (category && place.category !== category) continue;

    let matchedOn = null;
    if (needle) {
      const inName = String(place.normalized_name || "").includes(needle);
      const inDishes = String(normalizeName(place.dishes || "")).includes(needle);
      if (!inName && !inDishes) continue;
      matchedOn = inName ? "name" : "dishes";
      if (matchedOn === "dishes") searchingDish = true;
    }

    const stats = perPlace.get(place.id);
    const spendPerPerson = stats?.count ? Math.round(stats.total / stats.count) : null;
    const distanceKm =
      lat != null && lon != null && place.lat != null && place.lon != null
        ? haversineKm(lat, lon, place.lat, place.lon)
        : null;

    // Kết quả khớp qua món được giữ dù ở xa; khớp qua tên quán vẫn lọc bán kính.
    if (distanceKm != null && distanceKm > radiusKm && matchedOn !== "dishes") continue;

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
      matched_on: matchedOn,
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
  return {
    priced: priced.slice(0, limit),
    unpriced: unpriced.slice(0, limit),
    bands,
    searching_dish: searchingDish,
  };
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
 * Quán/món tương tự một quán đã biết.
 *
 * Tiêu chí (không cần AI, chỉ dùng thống kê sẵn có):
 *   - cùng loại quán (cafe / restaurant / drink…)
 *   - mức chi chênh lệch ≤ 30%
 *   - trong bán kính (mặc định 3 km)
 *   - khác chính nó
 *
 * Quán chưa có mức chi không tham gia: không có cơ sở để nói "tương tự".
 *
 * @param {string} placeId
 * @param {{lat?: number, lon?: number, radiusKm?: number, limit?: number}} [opts]
 */
export async function similarPlaces(placeId, { lat, lon, radiusKm = DEFAULT_RADIUS_KM, limit = 5 } = {}) {
  const [spends, places] = await Promise.all([db.listSpends(), db.listPlaces()]);
  const target = places.find((p) => p.id === placeId);
  if (!target || target.status === "unidentified") return [];

  const perPlace = new Map();
  for (const spend of spends) {
    const row = perPlace.get(spend.place_id) || { total: 0, count: 0 };
    row.total += spend.amount / Math.max(spend.party_size || 1, 1);
    row.count += 1;
    perPlace.set(spend.place_id, row);
  }

  const targetStats = perPlace.get(placeId);
  const targetPrice = targetStats?.count ? Math.round(targetStats.total / targetStats.count) : null;
  // Chưa có lần chi nào thì không có cơ sở nói "tương tự" — trả rỗng luôn.
  if (targetPrice == null) return [];
  const originLat = lat ?? target.lat;
  const originLon = lon ?? target.lon;

  const rows = [];
  for (const place of places) {
    if (place.id === placeId) continue;
    if (place.status === "unidentified") continue;
    if (place.category !== target.category) continue;

    const stats = perPlace.get(place.id);
    if (!stats?.count) continue; // chưa có mức chi → không có cơ sở so sánh
    const price = Math.round(stats.total / stats.count);

    // Chênh lệch ≤ 30% so với quán đang xem.
    if (targetPrice != null) {
      const gap = Math.abs(price - targetPrice) / Math.max(targetPrice, 1);
      if (gap > 0.3) continue;
    }

    const distanceKm =
      originLat != null && originLon != null && place.lat != null && place.lon != null
        ? haversineKm(originLat, originLon, place.lat, place.lon)
        : null;
    if (distanceKm != null && distanceKm > radiusKm) continue;

    rows.push({
      id: place.id,
      name: place.name,
      category: place.category,
      address: place.address || "",
      lat: place.lat ?? null,
      lon: place.lon ?? null,
      dishes: place.dishes || "",
      tiktok_url: place.tiktok_url || "",
      spend_per_person: price,
      visits: stats.count,
      distance_km: distanceKm,
    });
  }

  // Gần trước; cùng giá thì quán ghé nhiều hơn lên trên.
  rows.sort((a, b) => {
    const da = a.distance_km ?? Infinity;
    const db_ = b.distance_km ?? Infinity;
    if (Math.abs(da - db_) > 0.1) return da - db_;
    return b.visits - a.visits;
  });
  return rows.slice(0, limit);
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
