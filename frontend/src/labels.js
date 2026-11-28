// Nhãn hiển thị dùng chung giữa các view.
export const CATEGORY_LABELS = {
  cafe: "Cà phê",
  restaurant: "Quán ăn",
  drink: "Trà sữa / nước uống",
  bakery: "Tiệm bánh",
  bar: "Bar",
  other: "Khác",
};

export function categoryLabel(value) {
  return CATEGORY_LABELS[value] || "Khác";
}

export function distanceText(km) {
  if (km == null) return "";
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

// Chỉ mở trang tìm kiếm TikTok trong tab mới — app không đọc hay lấy dữ liệu từ đó.
export function tiktokSearchUrl(name) {
  return `https://www.tiktok.com/search?q=${encodeURIComponent(name || "")}`;
}

// Chọn địa chỉ → mở luôn trang TikTok của quán đó.
// Web/PWA: tab mới. Capacitor: external URL đi ra trình duyệt hệ thống
// (tiktok.com không có trong server.allowNavigation).
export function openTiktok(name) {
  const url = tiktokSearchUrl(name);
  if (window.Capacitor?.isNativePlatform?.()) {
    window.location.assign(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
