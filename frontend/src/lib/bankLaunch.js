// Mở app ngân hàng + phát hiện quay lại app.
//
// Không app nào được phép biết bạn đã chuyển khoản xong, nên chỉ có thể:
// mở app ngân hàng, rồi nhận ra bạn đã quay lại.

import { Capacitor } from "@capacitor/core";
import { AppLauncher } from "@capacitor/app-launcher";
import { App as CapApp } from "@capacitor/app";
import { bankApp } from "../banks.js";

export function isNative() {
  return Capacitor.isNativePlatform();
}

/**
 * Chép sẵn số tài khoản + số tiền để dán được nếu app ngân hàng không nhận
 * deeplink. Không ném lỗi: clipboard có thể bị từ chối.
 */
export async function copyForTransfer({ account, amount }) {
  const parts = [];
  if (account) parts.push(String(account));
  if (amount) parts.push(String(amount));
  const text = parts.join(" ");
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Thử mở app ngân hàng theo BIN.
 * @returns {Promise<{opened: boolean, reason?: string}>} opened=false → UI phải
 *          nói rõ "không mở được, đã chép sẵn để bạn tự mở".
 */
export async function openBankApp(bankBin) {
  const target = bankApp(bankBin);
  if (!target) return { opened: false, reason: "unknown-bank" };
  if (!isNative()) return { opened: false, reason: "web" };

  const url = Capacitor.getPlatform() === "android" ? target.package : target.scheme;
  try {
    const { value } = await AppLauncher.canOpenUrl({ url });
    if (!value) return { opened: false, reason: "not-installed" };
    await AppLauncher.openUrl({ url });
    return { opened: true };
  } catch {
    return { opened: false, reason: "failed" };
  }
}

/**
 * Gọi `cb()` mỗi khi app trở lại foreground. Native dùng appStateChange của
 * Capacitor (visibilitychange trong WebView native không đáng tin); web chỉ có
 * visibilitychange.
 * @returns {() => void} hàm huỷ đăng ký
 */
export function onReturnToApp(cb) {
  if (!isNative()) {
    const handler = () => {
      if (document.visibilityState === "visible") cb();
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }
  let handle = null;
  CapApp.addListener("appStateChange", ({ isActive }) => {
    if (isActive) cb();
  }).then((h) => {
    handle = h;
  });
  return () => {
    handle?.remove?.();
  };
}
