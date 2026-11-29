// Test geocodeAddress: parser kết quả Nominatim.
//
// Gọi mạng thật trong test là không ổn định, nên chỉ kiểm tra phần bóc dữ liệu
// và cách xử lý lỗi — phần logic thật sự dễ sai.
import test from "node:test";
import assert from "node:assert/strict";
import { geocodeAddress } from "../src/lib/repo.js";

function stubFetch(payload, ok = true) {
  globalThis.fetch = async () => ({
    ok,
    json: async () => payload,
  });
}

test("bóc lat/lon từ kết quả Nominatim", async () => {
  stubFetch([
    { name: "Highlands Coffee", display_name: "Highlands Coffee, Đường Nguyễn Du", lat: "10.77", lon: "106.69" },
  ]);
  const rows = await geocodeAddress("Highlands Nguyen Du");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lat, 10.77);
  assert.equal(rows[0].lon, 106.69);
  assert.equal(rows[0].name, "Highlands Coffee");
});

test("bỏ kết quả có toạ độ không hợp lệ", async () => {
  stubFetch([
    { name: "A", display_name: "x", lat: "10.5", lon: "abc" },
    { name: "B", display_name: "y", lat: "10.6", lon: "106.7" },
  ]);
  const rows = await geocodeAddress("test");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "B");
});

test("không tìm thấy → mảng rỗng", async () => {
  stubFetch([]);
  assert.deepEqual(await geocodeAddress("Pasteur, Quan 1"), []);
});

test("HTTP lỗi → mảng rỗng, không ném", async () => {
  stubFetch(null, false);
  assert.deepEqual(await geocodeAddress("bất kỳ"), []);
});

test("mất mạng → mảng rỗng, không ném", async () => {
  globalThis.fetch = async () => {
    throw new Error("network down");
  };
  assert.deepEqual(await geocodeAddress("bất kỳ"), []);
});

test("địa chỉ rỗng → không gọi mạng", async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return { ok: true, json: async () => [] };
  };
  assert.deepEqual(await geocodeAddress("   "), []);
  assert.equal(called, false);
});
