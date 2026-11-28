// Nhắc chụp biên lai bằng Local Notification của hệ điều hành.
//
// App ngân hàng không thể gọi sang app khác khi chuyển khoản xong, nên cách duy
// nhất chạy được trên cả iOS lẫn Android là: khi bạn bấm "mở app ngân hàng",
// hẹn sẵn một thông báo thật sau N giây. Quay lại sớm thì huỷ.
//
// Mỗi lần hẹn dùng cùng một id, nên lịch mới luôn ghi đè lịch cũ — không bao giờ
// có nhiều thông báo chồng nhau.

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const NOTIFICATION_ID = 1;

export const DELAY_OPTIONS = [
  { value: 30, label: "30 giây" },
  { value: 60, label: "60 giây" },
  { value: 120, label: "2 phút" },
  { value: 0, label: "Tắt" },
];

export const DEFAULT_DELAY = 60;

function isNative() {
  return Capacitor.isNativePlatform();
}

// Android 8+ cần channel trước khi hẹn thông báo, nếu không sẽ bị rơi vào
// channel mặc định và mất tuỳ chỉnh âm thanh/độ ưu tiên.
const CHANNEL_ID = "quanh-ta-reminder";
let channelReady = false;

async function ensureChannel() {
  if (channelReady || Capacitor.getPlatform() !== "android") return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: "Nhắc chụp biên lai",
      description: "Nhắc bạn lưu ảnh chuyển khoản sau khi rời app",
      importance: 4,
      visibility: 1,
    });
    channelReady = true;
  } catch {
    /* channel đã tồn tại hoặc thiết bị cũ không hỗ trợ */
  }
}

// Web/PWA: không có LocalNotification, dùng setTimeout làm phương án dự phòng.
let webTimer = null;
let webHandler = null;

/** Xin quyền thông báo. Trả true nếu được phép (hoặc đang chạy trên web). */
export async function ensurePermission() {
  if (!isNative()) {
    if (!("Notification" in window)) return false;
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    return (await Notification.requestPermission()) === "granted";
  }
  const status = await LocalNotifications.checkPermissions();
  if (status.display === "granted") return true;
  const asked = await LocalNotifications.requestPermissions();
  return asked.display === "granted";
}

/**
 * Hẹn thông báo nhắc chụp biên lai.
 * @param {{id: string, amount?: number, merchant_name?: string}} pending
 * @param {number} delaySec 0 = tắt
 */
export async function scheduleReminder(pending, delaySec) {
  await cancelReminder();
  if (!delaySec || delaySec <= 0) return false;

  const body = pending?.amount
    ? `Đã chuyển ${new Intl.NumberFormat("vi-VN").format(pending.amount)}đ? Bấm để chụp biên lai.`
    : "Đã chuyển khoản xong? Bấm để chụp biên lai.";

  if (!isNative()) {
    webTimer = setTimeout(() => {
      const note = new Notification("Quanh Ta", { body, tag: "quanh-ta-receipt" });
      note.onclick = () => {
        window.focus();
        webHandler?.({ pendingId: pending.id });
      };
    }, delaySec * 1000);
    return true;
  }

  const allowed = await ensurePermission();
  if (!allowed) return false;
  await ensureChannel();

  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: NOTIFICATION_ID,
          title: "Quanh Ta",
          body,
          schedule: { at: new Date(Date.now() + delaySec * 1000) },
          extra: { pendingId: pending.id },
          channelId: CHANNEL_ID,
        },
      ],
    });
    return true;
  } catch {
    // Thiếu quyền hoặc OS từ chối — không chặn luồng chuyển khoản của người dùng.
    return false;
  }
}

/** Huỷ thông báo đang chờ (khi người dùng quay lại sớm). */
export async function cancelReminder() {
  if (webTimer) {
    clearTimeout(webTimer);
    webTimer = null;
    return;
  }
  if (!isNative()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: NOTIFICATION_ID }] });
  } catch {
    /* chưa có thông báo nào để huỷ */
  }
}

/**
 * Gọi `cb({ pendingId })` khi người dùng bấm vào thông báo.
 * Trả về hàm huỷ đăng ký.
 */
export function onReminderTap(cb) {
  webHandler = cb;
  if (!isNative()) {
    return () => {
      webHandler = null;
    };
  }
  const handle = LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
    const pendingId = action?.notification?.extra?.pendingId;
    if (pendingId) cb({ pendingId });
  });
  return () => {
    handle.then((h) => h.remove()).catch(() => {});
    webHandler = null;
  };
}
