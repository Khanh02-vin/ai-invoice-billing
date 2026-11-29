// Test đoán loại địa điểm từ tên quán / tên món.
import test from "node:test";
import assert from "node:assert/strict";
import { categoryFromText } from "../src/lib/category.js";

test("món ăn no → restaurant", () => {
  for (const text of ["Bún bò Huế", "Phở Hà Nội", "Cơm tấm", "Quán lẩu", "Bánh mì"]) {
    assert.equal(categoryFromText(text), "restaurant", text);
  }
});

test("đồ uống → drink (khớp trước 'tra' của cafe)", () => {
  for (const text of ["Trà sữa", "Trà chanh", "Sinh tố", "Nước ép"]) {
    assert.equal(categoryFromText(text), "drink", text);
  }
});

test("cà phê → cafe", () => {
  for (const text of ["Cà phê sữa", "Tiệm cà phê", "Espresso bar"]) {
    assert.equal(categoryFromText(text), "cafe", text);
  }
});

test("tiệm bánh → bakery, nhưng tiệm bánh mì vẫn là restaurant", () => {
  assert.equal(categoryFromText("Tiệm bánh kem"), "bakery");
  assert.equal(categoryFromText("Bánh ngọt"), "bakery");
  assert.equal(categoryFromText("Tiệm bánh mì"), "restaurant");
  assert.equal(categoryFromText("Bánh xèo"), "restaurant");
});

test("quán nhậu → bar", () => {
  assert.equal(categoryFromText("Beer garden"), "bar");
  assert.equal(categoryFromText("Bia hơi Hà Nội"), "bar");
});

test("tên chủ tài khoản trên QR không đoán bừa", () => {
  assert.equal(categoryFromText("NGUYEN VAN A"), "other");
  assert.equal(categoryFromText(""), "other");
  assert.equal(categoryFromText(null, undefined), "other");
});

test("gộp nhiều đoạn text — món gợi ý cứu tên quán mơ hồ", () => {
  assert.equal(categoryFromText("Quán Cô Ba", "bún bò nem nướng"), "restaurant");
  assert.equal(categoryFromText("Tiệm Nhỏ", "trà sữa matcha"), "drink");
});

test("không khớp giữa từ (mi không dính miếng)", () => {
  assert.equal(categoryFromText("Miếng ngon"), "other");
});
