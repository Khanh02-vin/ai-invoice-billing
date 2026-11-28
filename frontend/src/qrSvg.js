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
