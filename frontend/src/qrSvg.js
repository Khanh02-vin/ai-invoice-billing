// Vẽ QR ra SVG (không phụ thuộc ảnh từ server). qrcode-generator là JS thuần.
import qrcode from "qrcode-generator";

/**
 * @param {string} text payload QR
 * @param {number} size cạnh hiển thị (px)
 * @returns {string} thẻ <svg> hoàn chỉnh
 */
export function qrSvg(text, size = 240) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const count = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col},${row}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 ${count} ${count}" shape-rendering="crispEdges" role="img">` +
    `<rect width="${count}" height="${count}" fill="#fff"/>` +
    `<path d="${path}" fill="#111"/>` +
    "</svg>"
  );
}

/**
 * Vẽ cùng mã QR lên canvas và trả data URL ảnh PNG.
 *
 * Vẽ trực tiếp thay vì convert SVG → canvas: một số WebView làm "taint" canvas
 * khi vẽ SVG qua data URL, khiến toDataURL() ném lỗi.
 *
 * @param {string} text payload QR
 * @param {number} size cạnh ảnh (px)
 * @param {number} quiet vùng lặng quanh mã (số module) — máy quét cần vùng trắng
 * @returns {string} data URL ảnh PNG
 */
export function qrPngDataUrl(text, size = 720, quiet = 4) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const count = qr.getModuleCount();
  const total = count + quiet * 2;
  const scale = size / total;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#111";
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (!qr.isDark(row, col)) continue;
      // Làm tròn để không có khe sáng giữa các module.
      const x = Math.round((col + quiet) * scale);
      const y = Math.round((row + quiet) * scale);
      const w = Math.round((col + quiet + 1) * scale) - x;
      const h = Math.round((row + quiet + 1) * scale) - y;
      ctx.fillRect(x, y, w, h);
    }
  }
  return canvas.toDataURL("image/png");
}
