// Chấm điểm địa điểm theo mức chi tiêu ghi nhận — port của src/discovery.py.
//
// Không AI: chỉ thống kê và lọc. Mọi con số ở đây là *mức chi ghi nhận tại địa
// điểm* (tổng bill chia số người), không phải giá món hay giá niêm yết.

// Trọng số chưa tinh chỉnh — giữ đúng như Python để đo lại bằng dữ liệu thật.
export const WEIGHTS = { price: 0.35, distance: 0.3, category: 0.2, history: 0.15 };

export const MIN_SAMPLES = 3;

// Band khởi điểm cho 3 loại phổ biến (VND/người). Loại khác không có band mặc
// định — thà nói "chưa đủ dữ liệu" còn hơn bịa một khoảng giá.
export const DEFAULT_BANDS = {
  cafe: [30_000, 60_000],
  restaurant: [50_000, 120_000],
  drink: [25_000, 50_000],
};

export const DEFAULT_RADIUS_KM = 3.0;
const ROUND_TO = 1_000;

function roundVnd(value) {
  return Math.round(value / ROUND_TO) * ROUND_TO;
}

/** Nội suy tuyến tính — dữ liệu mẫu rất nhỏ, không cần thư viện thống kê. */
export function percentile(values, fraction) {
  const ordered = [...values].sort((a, b) => a - b);
  if (!ordered.length) return 0;
  if (ordered.length === 1) return ordered[0];
  const pos = (ordered.length - 1) * fraction;
  const low = Math.trunc(pos);
  const high = Math.min(low + 1, ordered.length - 1);
  const weight = pos - low;
  return roundVnd(ordered[low] * (1 - weight) + ordered[high] * weight);
}

/**
 * Band của `category` từ lịch sử chi tiêu; null khi không đủ dữ liệu và loại
 * địa điểm không có band mặc định.
 */
export function bandFrom(spendPerPerson, category) {
  const samples = (spendPerPerson || []).filter((v) => v > 0);
  if (samples.length >= MIN_SAMPLES) {
    const low = percentile(samples, 0.25);
    const high = percentile(samples, 0.75);
    return { category, low, high: Math.max(low, high), sampleSize: samples.length, isDefault: false };
  }
  const fallback = DEFAULT_BANDS[category];
  if (!fallback) return null;
  return { category, low: fallback[0], high: fallback[1], sampleSize: samples.length, isDefault: true };
}

export function bandContains(band, value) {
  return band != null && value != null && band.low <= value && value <= band.high;
}

/**
 * 1.0 trong band, giảm dần ra ngoài trên độ rộng một band.
 * Không có giá ghi nhận → 0.0 (không bao giờ được điểm giá).
 */
export function priceFit(value, band) {
  if (value == null || band == null) return 0;
  if (band.low <= value && value <= band.high) return 1;
  const span = Math.max(band.high - band.low, 1);
  const gap = value < band.low ? band.low - value : value - band.high;
  return Math.max(0, 1 - gap / span);
}

export function distanceScore(distanceKm, radiusKm = DEFAULT_RADIUS_KM) {
  if (distanceKm == null || radiusKm <= 0) return 0;
  return Math.max(0, 1 - Math.min(distanceKm / radiusKm, 1));
}

/** Quán đã ghi 3 lần trở lên = quán quen (1.0). */
export function visitAffinity(visitsAtPlace) {
  return Math.min(Math.max(visitsAtPlace || 0, 0) / 3, 1);
}

/** Trả `{ total, parts }` để UI giải thích được thứ hạng. */
export function score({
  spendPerPerson,
  band,
  distanceKm,
  categoryAffinity,
  historyAffinity,
  radiusKm = DEFAULT_RADIUS_KM,
}) {
  const parts = {
    price: priceFit(spendPerPerson, band),
    distance: distanceScore(distanceKm, radiusKm),
    category: Math.min(Math.max(categoryAffinity, 0), 1),
    history: Math.min(Math.max(historyAffinity, 0), 1),
  };
  const total = Object.entries(WEIGHTS).reduce((sum, [key, w]) => sum + w * parts[key], 0);
  const rounded = {};
  for (const [key, value] of Object.entries(parts)) rounded[key] = Math.round(value * 1e4) / 1e4;
  return { total: Math.round(total * 1e4) / 1e4, parts: rounded };
}
