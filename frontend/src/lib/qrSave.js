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
 * iOS: KHÔNG có API ghi thẳng vào Thư viện ảnh từ Filesystem, nên phải đi qua
 *      share sheet ("Lưu vào Ảnh"). Ghi file vào Cache (sandbox) rồi Share.share.
 *      Đó là lý do Info.plist cần NSPhotoLibraryAddUsageDescription — hệ thống hỏi
 *      quyền khi người dùng chọn "Lưu vào Ảnh" trong share sheet.
 * Android: ghi vào thư mục Pictures/QuanhTa (hiện trong app Thư viện ảnh).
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

  // iOS: ghi thẳng vào Documents là SAI — đó là sandbox của app, app ngân hàng
  // không đọc được. Phải đưa qua share sheet để người dùng chọn "Lưu vào Ảnh".
  if (Capacitor.getPlatform() === "ios") {
    try {
      const written = await Filesystem.writeFile({
        path: fileName(),
        data: stripDataUrl(dataUrl),
        directory: Directory.Cache,
      });
      await Share.share({
        title: "Mã VietQR",
        text: "Lưu vào Ảnh rồi mở app ngân hàng → Quét QR → chọn ảnh từ thư viện.",
        url: written.uri,
      });
      return { saved: true, reason: "share-sheet" };
    } catch {
      return { saved: false, reason: "cancelled" };
    }
  }

  // Android: Pictures/QuanhTa hiện ngay trong app Thư viện ảnh.
  try {
    const result = await Filesystem.writeFile({
      path: `QuanhTa/${fileName()}`,
      data: stripDataUrl(dataUrl),
      directory: Directory.ExternalStorage,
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
