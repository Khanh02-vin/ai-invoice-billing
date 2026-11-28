// Định dạng tiền dùng chung. App chạy hoàn toàn trên máy — không còn HTTP.

// Con số duy nhất được phép hiển thị cạnh tiền: đây là tổng bill chia số người,
// KHÔNG phải giá món hay giá niêm yết.
export const SPEND_LABEL = "mức chi ghi nhận";

const VND = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

export function fmtVnd(value) {
  return value == null ? "—" : VND.format(value);
}

/** Nén ảnh biên lai về ≤1280px JPEG trước khi lưu vào IndexedDB. */
export async function compressImage(file, maxSide = 1280, quality = 0.8) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

/** data URL → Blob để lưu IndexedDB (tránh phình dung lượng bằng base64). */
export function dataUrlToBlob(dataUrl) {
  const [head, body] = String(dataUrl).split(",");
  const mime = /:(.*?);/.exec(head)?.[1] || "image/jpeg";
  const bytes = atob(body || "");
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) buffer[i] = bytes.charCodeAt(i);
  return new Blob([buffer], { type: mime });
}
