// Đoán loại địa điểm từ tên quán / tên món.
//
// Một quán bún bò (ăn no, 45–70k) và quán trà chanh (20–35k) có mức chi rất khác
// nhau, nên xếp đúng rổ thì band p25–p75 mới có nghĩa.
//
// Thứ tự kiểm tra quan trọng: "trà sữa" phải khớp drink TRƯỚC "trà" (cafe), và
// "bánh kem" phải khớp bakery TRƯỚC "bánh mì" (restaurant).

import { normalizeName } from "./geo.js";

// Từ khoá đã bỏ dấu sẵn để so trực tiếp với normalizeName(text).
//
// OVERRIDES chạy trước RULES: "tiệm bánh mì" phải là restaurant chứ không phải
// bakery, vì cả hai đều chứa "banh".
const OVERRIDES = [
  { category: "restaurant", keywords: ["banh mi", "banh xeo", "banh cuon", "banh canh"] },
];

const RULES = [
  {
    category: "drink",
    keywords: [
      "tra sua", "tra chanh", "tra dao", "tra tac", "nuoc ep", "sinh to",
      "suong sao", "nuoc mia", "nuoc dua", "che", "kem trai cay", "smoothie",
    ],
  },
  {
    category: "bakery",
    keywords: [
      "tiem banh", "bakery", "banh ngot", "banh kem", "banh flan", "cake",
      "croissant", "tart", "macaron", "banh quy", "tiramisu",
    ],
  },
  {
    category: "bar",
    keywords: [
      "quay bar", "cocktail bar", "bia hoi", "bia tuoi", "pub", "lounge",
      "cocktail", "beer", "ruou", "whisky",
    ],
  },
  {
    category: "restaurant",
    keywords: [
      "pho", "bun", "mi", "mien", "com", "lau", "nuong", "banh mi",
      "hu tieu", "chao", "xoi", "goi", "oc", "quan an", "nha hang",
      "banh xeo", "banh cuon", "nem", "cha", "bo", "ga", "vit", "hai san",
      "buffet", "bbq", "pizza", "sushi", "ramen", "udon", "dimsum",
      "com tam", "com ga", "quan nhau", "do an vat",
    ],
  },
  {
    category: "cafe",
    keywords: [
      "ca phe", "cafe", "coffee", "espresso", "latte", "cappuccino",
      "americano", "bac xiu", "matcha", "tra", "tranh", "quan nuoc",
      "roastery", "brew",
    ],
  },
];

/**
 * Đoán category từ một hoặc nhiều đoạn text (tên quán, món gợi ý, ghi chú).
 * Trả "other" khi không khớp gì — thà để người dùng tự chọn còn hơn đoán bừa.
 * @param {...(string|null|undefined)} texts
 * @returns {string} cafe | restaurant | drink | bakery | bar | other
 */
export function categoryFromText(...texts) {
  const haystack = texts
    .filter(Boolean)
    .map((text) => ` ${normalizeName(String(text))} `)
    .join(" ");
  if (!haystack.trim()) return "other";

  for (const rule of OVERRIDES) {
    for (const keyword of rule.keywords) {
      if (haystack.includes(` ${keyword} `)) return rule.category;
    }
  }
  for (const rule of RULES) {
    for (const keyword of rule.keywords) {
      // Bọc khoảng trắng để "mi" không khớp giữa "mieng", "com" không khớp "combo"
      if (haystack.includes(` ${keyword} `)) return rule.category;
    }
  }
  return "other";
}
