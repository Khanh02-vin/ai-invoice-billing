// Lưu / chia sẻ ảnh mã VietQR ra ngoài app.
//
// Ngân hàng VN (kể cả VCB Digibank) KHÔNG có deeplink nhận số tiền, nên cách
// duy nhất để số tiền tự điền sẵn là: lưu mã QR rồi quét nó trong app ngân hàng
// ("Quét QR" → "Chọn ảnh từ thư viện").

import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export function isNative() {
  return Capacitor.isNativePlatform();
}

/** data URL PNG → base64 thuần (Filesystem cần base64, không cần tiền tố). */
function stripDataUrl(dataUrl) {
  const at = dataUrl.indexOf(",");
  return at >= 0 ? dataUrl.slice(at + 1) : dataUrl;
}

function fileName() {
  return `vietqr-${Date.now()}.png`;
}

/**
 * Lưu ảnh QR vào thư viện ảnh.
 * iOS: Filesystem "Documents" rồi share sheet có "Lưu vào Ảnh".
 * Android: ghi vào thư mục Pictures/QuanhTa.
 *
 * @param {string} dataUrl PNG data URL
 * @returns {Promise<{saved: boolean, reason?: string, uri?: string}>}
 */
export async function saveQrImage(dataUrl) {
  if (!isNative()) {
    // Web: tải file xuống — trình duyệt tự lưu vào Downloads.
    try {
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = fileName();
      link.click();
      return { saved: true, reason: "download" };
    } catch {
      return { saved: false, reason: "failed" };
    }
  }

  try {
    const result = await Filesystem.writeFile({
      path: `QuanhTa/${fileName()}`,
      data: stripDataUrl(dataUrl),
      directory: Directory.Documents,
      recursive: true,
    });
    return { saved: true, uri: result.uri };
  } catch {
    return { saved: false, reason: "failed" };
  }
}

/**
 * Mở share sheet với ảnh QR — cho phép "Lưu vào Ảnh", gửi Zalo, lưu Drive…
 *
 * @param {string} dataUrl PNG data URL
 * @param {{title?: string, text?: string}} [opts]
 * @returns {Promise<{shared: boolean, reason?: string}>}
 */
export async function shareQrImage(dataUrl, { title = "Mã VietQR", text = "" } = {}) {
  if (!isNative()) {
    // Web Share API có hỗ trợ file trên Chrome Android; nếu không thì tải xuống.
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], fileName(), { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return { shared: true };
      }
    } catch {
      /* rơi xuống tải file */
    }
    const saved = await saveQrImage(dataUrl);
    return { shared: saved.saved, reason: saved.reason };
  }

  try {
    // Share plugin cần file thật trên đĩa → ghi vào cache trước.
    const written = await Filesystem.writeFile({
      path: fileName(),
      data: stripDataUrl(dataUrl),
      directory: Directory.Cache,
    });
    await Share.share({ title, text, url: written.uri });
    return { shared: true };
  } catch (err) {
    // Người dùng bấm huỷ share sheet cũng rơi vào đây — không phải lỗi thật.
    return { shared: false, reason: "cancelled" };
  }
}
