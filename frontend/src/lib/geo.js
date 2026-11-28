// Tiện ích địa điểm: khoảng cách mặt cầu và chuẩn hoá tên quán — port của src/geo.py.

const EARTH_RADIUS_KM = 6371.0;

export function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/**
 * Chữ thường, bỏ dấu, gộp khoảng trắng — để "Cà Phê Sữa" và "ca phe sua" được
 * coi là cùng một tên khi ghi chi tiêu lần sau.
 */
export function normalizeName(name) {
  return (name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim()
    .split(/\s+/)
    .join(" ");
}
