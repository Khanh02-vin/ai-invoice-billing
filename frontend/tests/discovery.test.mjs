// Test port src/geo.py + src/discovery.py.
import test from "node:test";
import assert from "node:assert/strict";
import { haversineKm, normalizeName } from "../src/lib/geo.js";
import { bandFrom, priceFit, distanceScore, percentile, MIN_SAMPLES } from "../src/lib/discovery.js";

test("haversine: cùng một điểm = 0 km", () => {
  assert.equal(haversineKm(10.7769, 106.7009, 10.7769, 106.7009), 0);
});

test("haversine: Hà Nội → TP.HCM ≈ 1145 km", () => {
  const km = haversineKm(21.0278, 105.8342, 10.8231, 106.6297);
  assert.ok(km > 1130 && km < 1170, `nhận được ${km}`);
});

test("normalizeName bỏ dấu và gộp khoảng trắng", () => {
  assert.equal(normalizeName("Cà Phê Sữa"), "ca phe sua");
  assert.equal(normalizeName("  ĐỒNG   XANH "), "dong xanh");
});

test("band mặc định khi chưa đủ mẫu", () => {
  const band = bandFrom([50000], "cafe");
  assert.equal(band.isDefault, true);
  assert.equal(band.low, 30000);
  assert.equal(band.high, 60000);
});

test("loại không có band mặc định + ít mẫu → null", () => {
  assert.equal(bandFrom([50000], "other"), null);
});

test("đủ mẫu thì dùng p25/p75, không mặc định", () => {
  const samples = [20000, 30000, 40000, 50000, 60000];
  assert.equal(samples.length >= MIN_SAMPLES, true);
  const band = bandFrom(samples, "cafe");
  assert.equal(band.isDefault, false);
  assert.equal(band.sampleSize, 5);
  assert.ok(band.low <= band.high);
});

test("percentile nội suy tuyến tính", () => {
  assert.equal(percentile([], 0.5), 0);
  assert.equal(percentile([40000], 0.5), 40000);
  // [20,40] ở 0.5 → 30 (làm tròn nghìn)
  assert.equal(percentile([20000, 40000], 0.5), 30000);
});

test("priceFit: trong band = 1, ngoài band giảm dần", () => {
  const band = { low: 30000, high: 60000 };
  assert.equal(priceFit(45000, band), 1);
  assert.equal(priceFit(null, band), 0);
  assert.ok(priceFit(0, band) === 0);
  // cách band 15000, độ rộng 30000 → 0.5
  assert.equal(priceFit(15000, band), 0.5);
});

test("distanceScore giảm tuyến tính trong bán kính", () => {
  assert.equal(distanceScore(0, 3), 1);
  assert.equal(distanceScore(1.5, 3), 0.5);
  assert.equal(distanceScore(5, 3), 0);
  assert.equal(distanceScore(null, 3), 0);
});
