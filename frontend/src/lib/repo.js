// Nghiệp vụ chạy trên máy — thay cho các endpoint server cũ.
//
// Port của src/routers/spends.py (draft→confirm, ghim địa điểm) và src/routers/
// discover.py (band + chấm điểm), bỏ phần auth/HTTP.

import * as db from "../store/localDb";
import { normalizeName } from "./geo";
import { bandContains, bandFrom, score, DEFAULT_RADIUS_KM } from "./discovery";
import { haversineKm } from "./geo";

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
export async function resolvePlace({ placeName, category = "other", address = "", lat = null, lon = null }) {
  const name = (placeName || "").trim() || "Địa điểm chưa rõ";
  const normalized = normalizeName(name);
  const existing = await db.findPlaceMatch(normalized, lat, lon);
  if (existing) return existing;
  const place = {
    id: db.newId(),
    name,
    normalized_name: normalized,
    category: category || "other",
    address: address || "",
    lat,
    lon,
    created_at: Date.now(),
  };
  await db.putPlace(place);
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
export async function confirmPending(pendingId, { category = "other", placeName, note } = {}) {
  const pending = await db.getPending(pendingId);
  if (!pending) return null;
  const name = placeName || pending.merchant_name || "Địa điểm chưa rõ";
  const place = await resolvePlace({
    placeName: name,
    category,
    lat: pending.lat,
    lon: pending.lon,
  });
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

/** Tra địa chỉ từ toạ độ (Nominatim). Cần mạng; lỗi mạng thì trả chuỗi rỗng. */
export async function reverseGeocode(lat, lon) {
  if (lat == null || lon == null) return "";
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return "";
    const data = await res.json();
    return data?.display_name || "";
  } catch {
    return "";
  }
}
