import { useEffect, useState } from "react";
import { DELAY_OPTIONS, DEFAULT_DELAY } from "../lib/notify";
import * as db from "../store/localDb";

/** Chọn sau bao lâu thì app nhắc chụp biên lai kể từ lúc bấm "mở app ngân hàng". */
export default function ReminderSettings() {
  const [delay, setDelay] = useState(DEFAULT_DELAY);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    db.getSetting("notif_delay", DEFAULT_DELAY).then((value) => setDelay(value ?? DEFAULT_DELAY));
  }, []);

  async function choose(value) {
    setDelay(value);
    await db.setSetting("notif_delay", value);
    // Không xin quyền ở đây: quyền thông báo chỉ được hỏi ở lần bấm "Mở app
    // ngân hàng" đầu tiên, để không bật popup khi người dùng chưa cần.
    setNotice(
      value > 0
        ? "Lần đầu bấm “Mở app ngân hàng”, app sẽ hỏi quyền thông báo."
        : "Đã tắt nhắc nhở. Bạn vẫn tự mở app để ghi chi tiêu.",
    );
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>Nhắc chụp biên lai</h2>
        <span className="card-note">thông báo hệ thống sau khi bạn rời app</span>
      </div>
      <fieldset className="reminder-fieldset">
        <legend className="sr-only">Thời điểm nhắc</legend>
        {DELAY_OPTIONS.map((option) => (
          <label className="reminder-option" key={option.value}>
            <input
              type="radio"
              name="notif-delay"
              value={option.value}
              checked={delay === option.value}
              onChange={() => choose(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <p className="empty-note">
        Khi bạn bấm “Đã mở app — lưu &amp; nhắc tôi” ở tab Quét QR, app hẹn sẵn thông báo
        đúng khoảng này. Quay lại app sớm thì thông báo tự huỷ.
      </p>
      {notice ? <p className="msg" role="status">{notice}</p> : null}
    </section>
  );
}
