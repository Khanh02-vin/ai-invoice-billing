import { useCallback, useEffect, useRef, useState } from "react";
import { compressImage, dataUrlToBlob, fmtVnd } from "./api";
import { bankName } from "./banks";
import { hasNativeDetector, makeDetector, scanImageFile, scanVideoFrame } from "./qrScan";
import { qrPngDataUrl, qrSvg } from "./qrSvg";
import { saveQrImage, shareQrImage } from "./lib/qrSave";
import {
  canPasteImage,
  isNative,
  pasteReceiptImage,
  pickReceiptPhoto,
  takeReceiptPhoto,
} from "./lib/receiptCamera";
import { buildVietQrPayload } from "./vietqrPayload";
import { isVietQr, parseQrText } from "./lib/qrParse";
import { cancelReminder, scheduleReminder } from "./lib/notify";
import { copyForTransfer, openBankApp, onReturnToApp } from "./lib/bankLaunch";
import { attachReceipt, confirmPending } from "./lib/repo";
import * as db from "./store/localDb";

function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 300000 }
    );
  });
}

function PayBlock({ result, fallbackResult, onOpenBank, draftBusy }) {
  const base = result || fallbackResult;
  const [manualAmount, setManualAmount] = useState("");
  const [qrMsg, setQrMsg] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const amount = result?.amount ?? (manualAmount ? Number(manualAmount.replace(/\D/g, "")) : 0);
  const effective = amount > 0 ? { ...base, amount } : null;
  const bank = bankName(base?.bank_bin);

  let qrSrc = "";
  if (effective) {
    try {
      qrSrc = qrSvg(
        buildVietQrPayload({
          bankBin: base.bank_bin,
          account: effective.account,
          amount: effective.amount,
          content: effective.merchant_name || "",
        })
      );
    } catch {
      qrSrc = "";
    }
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* trình duyệt cũ / không có quyền — người dùng tự chép */
    }
  }

  /**
   * Lưu/chia sẻ mã QR có sẵn số tiền.
   *
   * Ngân hàng VN không có deeplink nhận số tiền, nên đây là cách duy nhất để
   * số tiền tự điền: lưu QR → mở app ngân hàng → "Quét QR" → chọn ảnh từ thư viện.
   */
  /**
   * Cụm nút lưu/chia sẻ mã QR — dùng chung cho nhánh QR động và QR tĩnh, luôn
   * nằm NGAY CẠNH nút mở ngân hàng để bấm được trước khi app chuyển đi.
   */
  function renderQrSaveButtons() {
    if (!effective || !qrSrc) return null;
    return (
      <>
        <div className="scan-actions">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => saveQr(false)}
            disabled={qrBusy}
          >
            {qrBusy ? "Đang lưu…" : "💾 Lưu mã QR"}
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => saveQr(true)}
            disabled={qrBusy}
          >
            Chia sẻ
          </button>
        </div>
        {qrMsg ? <p className="pay-line">{qrMsg}</p> : null}
      </>
    );
  }

  async function saveQr(share) {
    if (!effective || !qrSrc) return;
    setQrBusy(true);
    setQrMsg("");
    try {
      const payload = buildVietQrPayload({
        bankBin: base.bank_bin,
        account: effective.account,
        amount: effective.amount,
        content: effective.merchant_name || "",
      });
      const png = qrPngDataUrl(payload, 720);
      const out = share ? await shareQrImage(png) : await saveQrImage(png);
      if (share) {
        setQrMsg(out.shared ? "Đã chia sẻ mã QR." : "Chưa chia sẻ được — thử lưu ảnh.");
      } else if (out.reason === "share-sheet") {
        // iOS: không có API ghi thẳng vào Thư viện ảnh, phải qua share sheet.
        setQrMsg(
          "Chọn “Lưu vào Ảnh” trong bảng chia sẻ vừa hiện, rồi mở app ngân hàng → Quét QR → chọn ảnh.",
        );
      } else if (out.saved) {
        setQrMsg("Đã lưu ảnh QR vào Thư viện ảnh. Mở app ngân hàng → Quét QR → chọn ảnh.");
      } else if (out.reason === "cancelled") {
        setQrMsg("Đã huỷ — ảnh QR chưa được lưu.");
      } else {
        setQrMsg("Chưa lưu được ảnh QR.");
      }
    } catch (err) {
      setQrMsg(err.message);
    } finally {
      setQrBusy(false);
    }
  }

  return (
    <div className="pay-block">
      {!result?.amount ? (
        <label className="pay-line">
          Số tiền cần chuyển
          <input
            type="text"
            inputMode="numeric"
            value={manualAmount}
            onChange={(e) => setManualAmount(e.target.value)}
            placeholder="Nhập số tiền (VND)"
          />
        </label>
      ) : null}

      {effective ? (
        <>
          <div className="pay-card">
            <p className="pay-amount">{fmtVnd(effective.amount)}</p>
            <p className="pay-line">
              Tới {bank || "ngân hàng nhận"} · <strong>{effective.account}</strong>
            </p>
            {qrSrc ? (
              <div
                className="pay-qr"
                aria-label={`Mã VietQR chuyển ${fmtVnd(effective.amount)} tới tài khoản ${effective.account}`}
                role="img"
                dangerouslySetInnerHTML={{ __html: qrSrc }}
              />
            ) : null}
          </div>

          <details className="pay-more" open>
            <summary>Mở app ngân hàng để chuyển khoản</summary>
            <p className="pay-line">
              Mã QR tạo ngay trên máy, có sẵn số tiền — mở app ngân hàng và quét là
              chuyển đúng người, đúng số tiền.
            </p>
            {onOpenBank ? (
              <button
                type="button"
                className="btn-primary pay-open"
                onClick={() => onOpenBank(effective)}
                disabled={draftBusy}
              >
                {draftBusy ? "Đang mở app ngân hàng…" : "🏦 Mở app ngân hàng"}
              </button>
            ) : null}
            {renderQrSaveButtons()}
            <p className="pay-line">
              Ngân hàng không nhận số tiền từ app khác — lưu mã QR rồi quét ảnh đó
              trong app ngân hàng là số tiền tự điền.
            </p>
          </details>
        </>
      ) : (
        <>
          <p className="pay-line">
            Nhập số tiền để mở app ngân hàng — hoặc lưu mã QR có sẵn số tiền.
          </p>
          {onOpenBank && manualAmount ? (
            <button
              type="button"
              className="btn-primary pay-open"
              onClick={() =>
                onOpenBank({
                  ...base,
                  amount: Number(manualAmount.replace(/\D/g, "")),
                })
              }
              disabled={draftBusy}
            >
              {draftBusy ? "Đang mở…" : "🏦 Mở app ngân hàng"}
            </button>
          ) : null}
          {manualAmount ? renderQrSaveButtons() : null}
        </>
      )}
    </div>
  );
}

function DraftList({ drafts, onConfirm, onDelete }) {
  if (!drafts.length) return null;
  return (
    <section className="card" style={{ marginTop: 12 }}>
      <div className="card-head">
        <h2>Giao dịch tạm</h2>
        <span className="card-note">đã mở app ngân hàng, chờ xác nhận</span>
      </div>
      <ul className="spend-list">
        {drafts.map((d) => (
          <li className="spend-row" key={d.id}>
            <div className="spend-main">
              <h3>{d.merchant_name || "Chuyển khoản"}</h3>
              <p className="place-meta">
                {fmtVnd(d.amount)} {d.account ? `· tới ${d.account}` : ""}
                {d.lat != null ? " · có toạ độ" : " · chưa có toạ độ"}
              </p>
            </div>
            <div className="spend-side">
              <button type="button" className="btn-primary btn-small" onClick={() => onConfirm(d)}>Đã chuyển</button>
              <button type="button" className="btn-ghost btn-small" onClick={() => onDelete(d.id)}>Xoá</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ScanView({ onUse, coords, onChanged }) {
  const videoRef = useRef(null);
  const useCallbackRef = useRef(onUse);
  useCallbackRef.current = onUse;
  const readRef = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Đang mở camera…");
  const [error, setError] = useState("");
  const [cameraOff, setCameraOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [scanPos, setScanPos] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftMsg, setDraftMsg] = useState("");
  const [returnDraft, setReturnDraft] = useState(null);
  const [popupBusy, setPopupBusy] = useState(false);
  const [pasteHint, setPasteHint] = useState(false);
  // Khoá chống quét đúp: true trong lúc đã bắt được mã và đang/đã mở ngân hàng,
  // hoặc khi đang có phiên chờ. Camera đọc 2.5 khung/giây nên không có khoá thì
  // một tờ QR sẽ kích hoạt mở app nhiều lần liên tiếp.
  const scanLockRef = useRef(false);
  // Tắt camera tường minh TRƯỚC khi đẩy app xuống nền. Nếu luồng camera chưa
  // giải phóng kịp, iOS hay bị đen/khựng 1-2 giây ở lần mở camera kế tiếp.
  const stopCameraRef = useRef(null);
  const [pendingAmount, setPendingAmount] = useState("");

  const loadDrafts = useCallback(() => {
    db.listPending().then((rows) => setDrafts(rows)).catch(() => {});
  }, []);

  useEffect(() => { loadDrafts(); }, [loadDrafts]);

  // Quay lại app: huỷ thông báo đã hẹn (không cần nhắc nữa) và mở lại phiên chờ.
  // Native dùng appStateChange (visibilitychange không đáng tin trong WebView).
  useEffect(() => {
    return onReturnToApp(() => {
      cancelReminder();
      db.listPending()
        .then((rows) => {
          setDrafts(rows);
          if (rows.length) {
            setDraftMsg("Đã chuyển khoản xong? Bấm “Đã chuyển” để ghi chi tiêu.");
            // Điền sẵn số tiền của phiên để sửa nhanh nếu cần.
            setReturnDraft((cur) => cur || rows[0]);
            setPendingAmount((cur) => cur || (rows[0].amount > 0 ? String(rows[0].amount) : ""));
          }
        })
        .catch(() => {});
    });
  }, []);

  // Quét xong là chạy luôn: đọc QR → chốt GPS → tạo phiên chờ + hẹn thông báo →
  // mở app ngân hàng. Không bắt bấm thêm nút nào.
  readRef.current = async (text) => {
    // Đã khoá (đang có phiên chờ) → bỏ qua khung hình này.
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setBusy(true);
    setError("");
    try {
      const pos = scanPos || (coords?.exact ? { lat: coords.lat, lon: coords.lon } : await getPosition());
      setScanPos(pos);
      const parsed = parseQrText(text);
      setResult(parsed);
      setStatus("");

      if (!pos?.lat || !pos?.lon) {
        setError("Chưa lấy được vị trí — bật định vị để lưu địa chỉ chi tiêu.");
      }

      if (!isVietQr(parsed)) {
        // Không phải VietQR (Wi-Fi, Zalo, mã khuyến mãi có ?amount=, EMVCo lạ):
        // KHÔNG tự mở ngân hàng. Quầy thu ngân hay đặt nhiều mã cạnh nhau nên
        // lướt trúng mã lạ mà tự đẩy sang app ngân hàng là lỗi rất khó chịu.
        scanLockRef.current = false;
        setDraftMsg(
          "Mã này không phải VietQR chuyển khoản. Đưa đúng mã của quán vào khung, " +
            "hoặc bấm “Mở NH tự quét”.",
        );
        return;
      }

      const effective = parsed.amount > 0 ? parsed : null;
      if (!effective) {
        // Là VietQR nhưng mã tĩnh (không ghi số tiền) → dừng lại hỏi số tiền.
        // Nhả khoá để nút "Mở app ngân hàng" phía dưới dùng được.
        scanLockRef.current = false;
        setDraftMsg("QR này không ghi số tiền. Nhập số tiền để mở app ngân hàng.");
        return;
      }

      // Đúng luồng: quét là mở ngân hàng ngay, kèm phiên chờ + hẹn nhắc.
      await openBankOneTap(effective);
    } catch (err) {
      scanLockRef.current = false;
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let stream = null;
    let timer = null;
    let check = null;
    let stopped = false;

    // Đang có phiên chờ (vừa quét xong hoặc quay lại từ ngân hàng) → KHÔNG mở
    // camera. Nếu không, vuốt từ VCB Digibank về app là camera quét lại chính
    // tờ QR trên bàn và tạo thêm một phiên nữa.
    if (drafts.length || returnDraft) {
      setStatus("Đang có giao dịch chờ — xử lý xong mới quét tiếp.");
      return undefined;
    }

    function giveUp(message) {
      stopped = true;
      if (timer) clearInterval(timer);
      if (check) clearTimeout(check);
      stream?.getTracks().forEach((track) => track.stop());
      setCameraOff(true);
      setError(message);
    }

    async function start() {
      setCameraOff(false);
      setStatus("Đang mở camera…");
      if (!navigator.mediaDevices?.getUserMedia) {
        giveUp("Trình duyệt này không mở được camera.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        setStatus("Đưa mã QR vào khung");
        const detector = hasNativeDetector() ? makeDetector() : null;

        check = setTimeout(() => {
          if (stopped) return;
          if (!video.videoWidth) giveUp("Camera không gửi được hình ảnh.");
          else setStatus("Chưa đọc được mã. Đưa mã gần hơn cho đủ sáng, hoặc chọn ảnh QR bên dưới.");
        }, 8000);

        let decoding = false;
        timer = setInterval(async () => {
          if (decoding || stopped) return;
          decoding = true;
          try {
            const text = await scanVideoFrame(video, detector);
            if (text && !stopped) {
              stopped = true;
              clearInterval(timer);
              clearTimeout(check);
              readRef.current(text);
            }
          } catch {
          } finally {
            decoding = false;
          }
        }, 400);
      } catch (err) {
        giveUp(
          err?.name === "NotAllowedError"
            ? "Bạn chưa cho phép dùng camera."
            : "Không mở được camera.",
        );
      }
    }

    // Cho phép nơi khác chủ động tắt camera (vd trước khi mở app ngân hàng).
    stopCameraRef.current = () => {
      stopped = true;
      if (timer) clearInterval(timer);
      if (check) clearTimeout(check);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    start();
    return () => {
      stopCameraRef.current?.();
      stopCameraRef.current = null;
    };
  }, [attempt, drafts.length, returnDraft]);

  async function onPickFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const detector = hasNativeDetector() ? makeDetector() : null;
      const text = await scanImageFile(file, detector);
      if (text) await readRef.current(text);
      else setError("Không thấy mã QR trong ảnh. Thử chụp lại gần và rõ hơn.");
    } catch {
      setError("Không đọc được ảnh này. Thử ảnh khác hoặc nhập số tiền bằng tay.");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setResult(null);
    setError("");
    setDraftMsg("");
    setAttempt((value) => value + 1);
  }

  // Bấm "lưu & nhắc tôi": ghi phiên chờ + HẸN thông báo NGAY, đồng bộ, trước khi
  // người dùng rời app. Không chờ appStateChange — OS có thể đóng băng app trước
  // khi kịp hẹn.
  // Một chạm: lưu pending + GPS → hẹn thông báo → chép clipboard → mở app ngân hàng.
  // Thứ tự quan trọng: hẹn thông báo phải xong TRƯỚC khi rời app, vì OS có thể
  // đóng băng app ngay sau khi chuyển sang app khác.
  async function openBankOneTap(effective) {
    setDraftBusy(true);
    setDraftMsg("");
    setError("");
    try {
      const pos = scanPos || (coords?.exact ? { lat: coords.lat, lon: coords.lon } : await getPosition());
      const delay = (await db.getSetting("notif_delay", 60)) ?? 60;
      const pending = {
        id: db.newId(),
        amount: effective.amount,
        party_size: effective.party_size || 1,
        merchant_name: effective.merchant_name || "",
        bank_bin: effective.bank_bin || "",
        account: effective.account || "",
        lat: pos?.lat ?? null,
        lon: pos?.lon ?? null,
        note: "",
        scheduled_at: delay > 0 ? Date.now() + delay * 1000 : null,
        created_at: Date.now(),
      };
      await db.putPending(pending);
      const scheduled = delay > 0 ? await scheduleReminder(pending, delay) : false;
      const copied = await copyForTransfer({
        account: effective.account,
        amount: effective.amount,
      });

      // Chỉ mở app khi pending + thông báo đã sẵn sàng — nếu lỗi ở trên thì vẫn
      // ở lại đây để người dùng thấy thông báo lỗi.
      loadDrafts();
      // Tắt camera TRƯỚC khi rời app: để iOS giải phóng camera session, tránh
      // màn hình đen/khựng khi mở camera lần sau.
      stopCameraRef.current?.();
      const launch = await openBankApp(effective.bank_bin);
      if (launch.opened) {
        setDraftMsg("Đã mở app ngân hàng. Quay lại đây khi chuyển xong để chụp biên lai.");
      } else {
        setReturnDraft(pending);
        setDraftMsg(
          [
            launch.reason === "unknown-bank"
              ? "Chưa biết app ngân hàng này — mở tay giúp mình."
              : "Không mở được app ngân hàng — mở tay giúp mình.",
            copied ? "Số tài khoản và số tiền đã chép sẵn." : "",
            scheduled ? `App sẽ nhắc chụp biên lai sau ${delay}s.` : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setDraftBusy(false);
    }
  }

  async function confirmDraft(d) {
    setError("");
    setDraftMsg("");
    try {
      await cancelReminder();
      await confirmPending(d.id, {});
      setDraftMsg("Đã ghi chi tiêu và ghim địa điểm.");
      setReturnDraft(null);
      loadDrafts();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  // "Hóa đơn tự động": app tự vẽ biên lai đối chiếu từ dữ liệu giao dịch + GPS —
  // 0 cú bấm thêm, luôn có bằng chứng kể cả khi không chụp màn hình ngân hàng.
  async function makeAutoReceipt(d) {
    const W = 720;
    const H = 900;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#1b2130";
    ctx.fillRect(0, 0, W, 120);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("🍜 Quanh Ta", 40, 75);
    ctx.font = "22px sans-serif";
    ctx.fillText("Biên lai đối chiếu chuyển khoản", 40, 105);
    ctx.fillStyle = "#111111";
    const rows = [
      ["Địa điểm", d.merchant_name || "Địa điểm chưa rõ"],
      ["Số tiền", `${new Intl.NumberFormat("vi-VN").format(d.amount)} đ`],
      ["Ngân hàng nhận", d.bank_bin ? bankName(d.bank_bin) : "—"],
      ["Số tài khoản", d.account || "—"],
      ["Toạ độ GPS", d.lat != null ? `${Number(d.lat).toFixed(5)}, ${Number(d.lon).toFixed(5)}` : "không có"],
      ["Thời gian xác nhận", new Date().toLocaleString("vi-VN")],
    ];
    let y = 190;
    for (const [label, value] of rows) {
      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#6b7280";
      ctx.fillText(label.toUpperCase(), 40, y);
      ctx.font = "bold 26px sans-serif";
      ctx.fillStyle = "#111111";
      const lines = String(value).match(/.{1,34}(\s|$)/g) || [String(value)];
      for (const line of lines) {
        ctx.fillText(line.trim(), 40, y + 34);
        y += 34;
      }
      y += 26;
    }
    ctx.font = "18px sans-serif";
    ctx.fillStyle = "#9ca3af";
    ctx.fillText("Tạo tự động bởi Quanh Ta khi xác nhận đã chuyển khoản.", 40, H - 60);
    ctx.fillText("Ảnh này đối chiếu với biên lai trong app ngân hàng.", 40, H - 32);
    return canvas.toDataURL("image/jpeg", 0.85);
  }

  // Bước 4: xác nhận giao dịch (tạo spend + ghim địa điểm) rồi gắn ảnh biên lai.
  // Luôn có bằng chứng: ảnh camera (chụp màn hình ngân hàng) hoặc hóa đơn tự động.
  async function finishConfirm(d, photoDataUrl) {
    // Ô nhập luôn được điền sẵn số của phiên (nếu có), nên giá trị trong ô là
    // nguồn đúng nhất — người dùng có thể đã sửa vì quét nhầm mã hoặc trả khác.
    const manual = Number(String(pendingAmount).replace(/\D/g, ""));
    const amount = manual || (d.amount > 0 ? d.amount : 0);
    if (!amount) {
      setError("Nhập số tiền đã chuyển trước khi lưu.");
      return;
    }
    setPopupBusy(true);
    setError("");
    try {
      const evidence = photoDataUrl || (await makeAutoReceipt({ ...d, amount }));
      await cancelReminder();
      // Ghi trước, định danh sau: không truyền tên nào → tạo quán chưa định danh.
      // Tên trên QR ở quán nhỏ là tên chủ tài khoản ("NGUYEN VAN A"), không phải
      // tên quán, nên không được dùng làm tên.
      if (d.amount !== amount) {
        // Ghi số tiền người dùng vừa nhập vào phiên trước khi chốt.
        await db.putPending({ ...d, amount });
      }
      const spend = await confirmPending(d.id, {});
      if (spend?.id) await attachReceipt(spend.id, dataUrlToBlob(evidence));
      setDraftMsg(
        photoDataUrl
          ? "Đã lưu giao dịch kèm ảnh biên lai và ghim địa điểm."
          : "Đã lưu giao dịch kèm hoá đơn tự động và ghim địa điểm.",
      );
      setReturnDraft(null);
      loadDrafts();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
      setReturnDraft(null);
    } finally {
      setPopupBusy(false);
    }
  }

  /**
   * "Mở NH tự quét": trả tiền nhanh ở quầy, chỉ quét QR MỘT lần trong app ngân
   * hàng. Đổi lại app không đọc được số tiền và tên người nhận, nên phiên chờ
   * không có amount — popup sau đó sẽ hỏi số tiền.
   */
  async function startBankOnly() {
    setDraftBusy(true);
    setDraftMsg("");
    setError("");
    try {
      // Chốt GPS NGAY lúc bấm — đây là lúc đang đứng ở quầy.
      const pos = scanPos || (coords?.exact ? { lat: coords.lat, lon: coords.lon } : await getPosition());
      if (!pos?.lat || !pos?.lon) {
        setError("Chưa lấy được vị trí. Bật định vị rồi thử lại.");
        return;
      }
      const delay = (await db.getSetting("notif_delay", 60)) ?? 60;
      const pending = {
        id: db.newId(),
        amount: 0,               // chưa biết — hỏi ở popup xác nhận
        party_size: 1,
        merchant_name: "",
        bank_bin: "",
        account: "",
        lat: pos.lat,
        lon: pos.lon,
        note: "",
        source: "bank-only",
        scheduled_at: delay > 0 ? Date.now() + delay * 1000 : null,
        created_at: Date.now(),
      };
      await db.putPending(pending);
      const scheduled = delay > 0 ? await scheduleReminder(pending, delay) : false;

      loadDrafts();
      setReturnDraft(pending);
      setPendingAmount(pending.amount > 0 ? String(pending.amount) : "");

      // Tắt camera trước khi rời app (xem openBankOneTap).
      stopCameraRef.current?.();

      // Mở app ĐÃ cấu hình ở tab Tài khoản (nếu có).
      const bankBin = (await db.getSetting("bank_bin", "")) || "";
      const launch = await openBankApp(bankBin);
      setDraftMsg(
        [
          launch.opened ? "Đã mở app ngân hàng — quét mã ở đó rồi quay lại." : "Mở app ngân hàng rồi quét mã.",
          scheduled ? `Sau ${delay}s app sẽ nhắc chụp biên lai.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setDraftBusy(false);
    }
  }

  /** Chụp thẳng bằng camera native — bỏ bước lục thư viện ảnh. */
  async function captureFromCamera(draft) {
    setPopupBusy(true);
    setError("");
    try {
      const dataUrl = await takeReceiptPhoto();
      if (!dataUrl) {
        setPopupBusy(false);
        return; // người dùng huỷ
      }
      await finishConfirm(draft, dataUrl);
    } catch (err) {
      setError(err.message);
      setPopupBusy(false);
    }
  }

  /** Chọn ảnh có sẵn (biên lai chụp màn hình ở app ngân hàng). */
  async function captureFromLibrary(draft) {
    setPopupBusy(true);
    setError("");
    try {
      const dataUrl = await pickReceiptPhoto();
      if (!dataUrl) {
        setPopupBusy(false);
        return;
      }
      await finishConfirm(draft, dataUrl);
    } catch (err) {
      setError(err.message);
      setPopupBusy(false);
    }
  }

  /** Dán ảnh từ clipboard (chỉ iOS — Android không trả base64). */
  async function pasteFromClipboard(draft) {
    setPopupBusy(true);
    setError("");
    try {
      const dataUrl = await pasteReceiptImage();
      if (!dataUrl) {
        setPasteHint(true);
        setPopupBusy(false);
        return;
      }
      await finishConfirm(draft, dataUrl);
    } catch (err) {
      setError(err.message);
      setPopupBusy(false);
    }
  }

  async function deleteDraft(id) {
    try {
      await db.deletePending(id);
      const left = await db.listPending();
      if (!left.length) await cancelReminder();
      loadDrafts();
    } catch (err) { setError(err.message); }
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Quét QR thanh toán</h2>
          <span className="card-note">đọc số tiền, lưu vị trí, chuyển sang app ngân hàng</span>
        </div>

        {!cameraOff && (
          <div className="scan-frame scan-frame-page">
            <video ref={videoRef} playsInline muted autoPlay aria-label="Khung hình camera" />
            <div className="scan-corners" aria-hidden="true" />
          </div>
        )}

        <div className="scan-actions bank-only">
          <button
            type="button"
            className="btn-ghost"
            onClick={startBankOnly}
            disabled={draftBusy}
          >
            {draftBusy ? "Đang mở…" : "🏦 Mở NH tự quét (trả tiền nhanh)"}
          </button>
        </div>
        <p className="scan-hint">
          Chỉ quét QR một lần trong app ngân hàng. Đổi lại app không đọc được số
          tiền — sẽ hỏi bạn lúc chụp biên lai.
        </p>

        <p className="scan-status" role="status" aria-live="polite">
          {draftMsg || error || status}
        </p>

        {result ? (
          <div className="scan-result">
            <dl className="scan-rows">
              <div>
                <dt>Tổng bill</dt>
                <dd>{result.amount ? fmtVnd(result.amount) : "QR không ghi số tiền"}</dd>
              </div>
              <div>
                <dt>Tên quán</dt>
                <dd>{result.merchant_name || "QR không ghi tên quán"}</dd>
              </div>
              {result.account ? (
                <div>
                  <dt>Số tài khoản nhận</dt>
                  <dd>
                    {result.account} · {bankName(result.bank_bin)}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Toạ độ lúc quét</dt>
                <dd>{scanPos ? `${scanPos.lat.toFixed(5)}, ${scanPos.lon.toFixed(5)}` : "chưa lấy được"}</dd>
              </div>
            </dl>
            <p className="empty-note">
              {result.amount
                ? "Mở app ngân hàng sẽ tạo giao dịch tạm kèm toạ độ; bấm “Đã chuyển” để ghim chi tiêu."
                : "QR này không có số tiền. Nhập tiền để tạo mã/giao dịch tạm."}
            </p>
            {result.account ? (
              <PayBlock
                result={result.amount ? result : null}
                fallbackResult={result}
                onOpenBank={openBankOneTap}
                draftBusy={draftBusy}
              />
            ) : null}
            <div className="scan-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => useCallbackRef.current(result)}
              >
                Ghi lần chi tiêu
              </button>
              <button type="button" className="btn-ghost" onClick={retry}>
                Quét lại
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className={`scan-file${cameraOff ? " scan-file-main" : ""}${busy ? " is-busy" : ""}`}>
              {busy
                ? "Đang đọc ảnh…"
                : cameraOff
                  ? "Chọn ảnh QR trong máy"
                  : "Hoặc chọn ảnh QR có sẵn"}
              <input
                type="file"
                accept="image/*"
                onChange={onPickFile}
                disabled={busy}
                className="sr-only"
              />
            </label>
            {cameraOff ? (
              <p className="scan-hint">
                Ảnh chụp mã QR hoặc ảnh chụp màn hình mã đều được — không cần camera.
              </p>
            ) : null}
          </>
        )}
      </section>

      <DraftList drafts={drafts} onConfirm={confirmDraft} onDelete={deleteDraft} />

      {returnDraft ? (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Xác nhận đã chuyển khoản">
          <div className="modal-card">
            <h2>💸 Bạn đã chuyển khoản xong?</h2>
            {/* Luôn cho sửa số tiền: quét nhầm mã hoặc cần trả số khác là chuyện
                bình thường, và luồng động không có bước xem trước nào. */}
            <label className="pay-line">
              Số tiền đã chuyển
              <input
                type="text"
                inputMode="numeric"
                value={pendingAmount}
                onChange={(e) => setPendingAmount(e.target.value)}
                placeholder={
                  returnDraft.amount > 0
                    ? fmtVnd(returnDraft.amount)
                    : "Nhập số tiền (VND)"
                }
                disabled={popupBusy}
              />
            </label>
            {returnDraft.amount > 0 && !pendingAmount ? (
              <p className="pay-line">
                {fmtVnd(returnDraft.amount)}
                {returnDraft.account ? ` · tới ${returnDraft.account}` : ""}
              </p>
            ) : null}
            <p className="pay-line">
              Bấm để lưu giao dịch. Tên quán để sau — mở tab Lịch sử lúc rảnh, app
              sẽ gợi ý để bạn đặt tên.
            </p>
            {isNative() ? (
              <>
                <button
                  type="button"
                  className="btn-primary btn-block"
                  onClick={() => captureFromCamera(returnDraft)}
                  disabled={popupBusy}
                >
                  {popupBusy ? "Đang lưu…" : "📷 Chụp biên lai"}
                </button>
                <div className="scan-actions">
                  <button
                    type="button"
                    className="btn-ghost btn-small"
                    onClick={() => captureFromLibrary(returnDraft)}
                    disabled={popupBusy}
                  >
                    Chọn ảnh có sẵn
                  </button>
                  {canPasteImage() ? (
                    <button
                      type="button"
                      className="btn-ghost btn-small"
                      onClick={() => pasteFromClipboard(returnDraft)}
                      disabled={popupBusy}
                    >
                      📋 Dán ảnh
                    </button>
                  ) : null}
                </div>
                {pasteHint ? (
                  <p className="pay-line">
                    Clipboard không có ảnh. Chụp màn hình biên lai rồi bấm 📋 Dán.
                  </p>
                ) : null}
              </>
            ) : (
              // Web: chưa có plugin camera, dùng input file của trình duyệt.
              <label className="btn-primary btn-block" aria-busy={popupBusy}>
                {popupBusy ? "Đang lưu…" : "📷 Chụp / chọn ảnh biên lai"}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={popupBusy}
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    setPopupBusy(true);
                    try {
                      const dataUrl = await compressImage(file);
                      await finishConfirm(returnDraft, dataUrl);
                    } catch (err) {
                      setError(err.message);
                      setPopupBusy(false);
                    }
                  }}
                />
              </label>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => finishConfirm(returnDraft, null)}
              disabled={popupBusy}
            >
              Không chụp — lưu bằng hoá đơn tự động
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                // Huỷ phiên: xoá khỏi IndexedDB luôn, không để lại rác trong
                // Lịch sử hay danh sách giao dịch chờ.
                cancelReminder();
                db.deletePending(returnDraft.id).catch(() => {});
                setReturnDraft(null);
                setPasteHint(false);
                setPendingAmount("");
                loadDrafts();
                setDraftMsg("Đã huỷ phiên. Chưa ghi gì vào lịch sử chi tiêu.");
              }}
              disabled={popupBusy}
            >
              🗑 Huỷ phiên này
            </button>
            <p className="pay-line">
              Muốn thêm ảnh màn hình thật của ngân hàng sau? Vào Lịch sử, bấm 📸 bên
              cạnh giao dịch.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
