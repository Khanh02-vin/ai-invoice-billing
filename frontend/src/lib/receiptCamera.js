// Chụp ảnh biên lai: mở thẳng camera thay vì bắt người dùng lục thư viện ảnh.
//
// Đọc ảnh từ clipboard chỉ chạy trên iOS: plugin trả về data URL PNG. Trên
// Android, Clipboard.read() dùng coerceToText() nên clipboard ảnh chỉ trả về
// "content://..." — không decode được trong JS. Nên không bật nút đó trên Android
// thay vì cho bấm rồi báo lỗi.

import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Clipboard } from "@capacitor/clipboard";

export function isNative() {
  return Capacitor.isNativePlatform();
}

/**
 * Mở thẳng camera, trả data URL JPEG.
 * @returns {Promise<string|null>} null khi người dùng huỷ
 */
export async function takeReceiptPhoto() {
  if (!isNative()) return null;
  try {
    const photo = await Camera.getPhoto({
      quality: 85,
      // 1280 cạnh dài: đủ đọc số tiền trên biên lai, không phình IndexedDB.
      width: 1280,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
      // CameraSource.Camera = "Chụp ảnh", không hiện menu chọn nguồn.
      saveToGallery: false,
      correctOrientation: true,
    });
    return photo.dataUrl || null;
  } catch {
    // Huỷ chụp cũng rơi vào đây — không phải lỗi.
    return null;
  }
}

/**
 * Chọn ảnh có sẵn trong thư viện (biên lai đã chụp màn hình ở app ngân hàng).
 * @returns {Promise<string|null>}
 */
export async function pickReceiptPhoto() {
  if (!isNative()) return null;
  try {
    const photo = await Camera.getPhoto({
      quality: 85,
      width: 1280,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Photos,
      correctOrientation: true,
    });
    return photo.dataUrl || null;
  } catch {
    return null;
  }
}

/**
 * Clipboard có ảnh không? Chỉ iOS trả được ảnh dưới dạng data URL.
 * Android trả content:// nên luôn false ở đây.
 */
export function canPasteImage() {
  return Capacitor.getPlatform() === "ios";
}

/**
 * Đọc ảnh từ clipboard.
 * @returns {Promise<string|null>} data URL, hoặc null nếu không có ảnh
 */
export async function pasteReceiptImage() {
  if (!canPasteImage()) return null;
  try {
    const { value, type } = await Clipboard.read();
    if (!type?.startsWith("image/")) return null;
    if (!value?.startsWith("data:")) return null;
    return value;
  } catch {
    return null;
  }
}
