import { useEffect, useState } from "react";
import { fmtVnd } from "./api";
import { BANK_OPTIONS, bankName } from "./banks";
import { qrSvg } from "./qrSvg";
import { buildVietQrPayload } from "./vietqrPayload";
import ReminderSettings from "./components/ReminderSettings";
import * as db from "./store/localDb";

function mask(account) {
  if (account.length <= 4) return account;
  return `${"•".repeat(Math.max(0, account.length - 4))}${account.slice(-4)}`;
}

/** Tài khoản nhận tiền lưu trong settings trên máy, không có server. */
function readAccount(settings) {
  if (!settings.bank_account) return null;
  return {
    bank_bin: settings.bank_bin || "",
    account: settings.bank_account,
    account_name: settings.account_name || "",
    bank_app_id: settings.bank_app_id || "",
  };
}

export default function AccountView() {
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [bankBin, setBankBin] = useState("");
  const [number, setNumber] = useState("");
  const [holder, setHolder] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    let active = true;
    db.getAllSettings()
      .then((settings) => {
        if (!active) return;
        const found = readAccount(settings);
        setAccount(found);
        if (found) {
          setBankBin(found.bank_bin);
          setNumber(found.account);
          setHolder(found.account_name);
        }
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  function startEdit() {
    setBankBin(account?.bank_bin || "");
    setNumber(account?.account || "");
    setHolder(account?.account_name || "");
    setError("");
    setNotice("");
    setEditing(true);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = {
        bank_bin: bankBin,
        account: number.replace(/\s/g, ""),
        account_name: holder.trim(),
        bank_app_id: account?.bank_app_id || "",
      };
      await Promise.all([
        db.setSetting("bank_account", next.account),
        db.setSetting("bank_bin", next.bank_bin),
        db.setSetting("account_name", next.account_name),
        db.setSetting("bank_app_id", next.bank_app_id),
      ]);
      setAccount(next);
      setEditing(false);
      setNotice("Đã lưu tài khoản nhận tiền.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await Promise.all([
        db.setSetting("bank_account", ""),
        db.setSetting("bank_bin", ""),
        db.setSetting("account_name", ""),
        db.setSetting("bank_app_id", ""),
      ]);
      setAccount(null);
      setNumber("");
      setHolder("");
      setEditing(false);
      setNotice("Đã bỏ tài khoản nhận tiền.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  let qrSrc = "";
  if (account?.bank_bin && account?.account) {
    try {
      qrSrc = qrSvg(
        buildVietQrPayload({
          bankBin: account.bank_bin,
          account: account.account,
          amount: Number(amount.replace(/\D/g, "")) || 0,
          content: "",
        })
      );
    } catch {
      qrSrc = "";
    }
  }

  if (loading) return <p className="empty-note">Đang tải tài khoản…</p>;

  return (
    <>
    <ReminderSettings />
    <section className="card">
      <div className="card-head">
        <h2>Tài khoản nhận tiền</h2>
        <span className="card-note">lưu trên máy chủ, dùng cho mọi thiết bị</span>
      </div>

      {error ? <p className="err" role="alert">{error}</p> : null}
      {notice ? <p className="msg ok" role="status">{notice}</p> : null}

      {account && !editing ? (
        <>
          <dl className="scan-rows">
            <div>
              <dt>Ngân hàng</dt>
              <dd>{bankName(account.bank_bin)}</dd>
            </div>
            <div>
              <dt>Số tài khoản</dt>
              <dd>{account.account}</dd>
            </div>
            {account.account_name ? (
              <div>
                <dt>Chủ tài khoản</dt>
                <dd>{account.account_name}</dd>
              </div>
            ) : null}
          </dl>

          <label className="pay-line">
            Số tiền trên mã QR (để trống = QR không kèm tiền)
            <input
              type="text"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="VD: 50000"
            />
          </label>
          {amount ? (
            <p className="pay-line">Mã dưới đây sẽ ghi sẵn {fmtVnd(Number(amount.replace(/\D/g, "")) || 0)}.</p>
          ) : null}

          {qrSrc ? (
            <div className="pay-card">
              <div
                className="pay-qr"
                role="img"
                aria-label={`Mã nhận tiền ${mask(account.account)}`}
                dangerouslySetInnerHTML={{ __html: qrSrc }}
              />
              <p className="pay-line">
                Người khác quét mã này là chuyển đúng vào {bankName(account.bank_bin)} ·{" "}
                {mask(account.account)}.
              </p>
            </div>
          ) : null}

          <div className="scan-actions">
            <button type="button" className="btn-ghost btn-small" onClick={startEdit}>
              Sửa tài khoản
            </button>
            <button type="button" className="btn-ghost btn-small" onClick={remove} disabled={busy}>
              Bỏ liên kết
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="empty-note">
            {account
              ? "Sửa thông tin tài khoản nhận tiền."
              : "Chưa liên kết. Nhập ngân hàng và số tài khoản của bạn để app tạo mã QR nhận tiền."}
          </p>
          <form onSubmit={save}>
            <div className="form-group">
              <label htmlFor="bank-bin">Ngân hàng</label>
              <select
                id="bank-bin"
                value={bankBin}
                onChange={(e) => setBankBin(e.target.value)}
                required
              >
                <option value="">— Chọn ngân hàng —</option>
                {BANK_OPTIONS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name} ({b.bin})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="bank-account">Số tài khoản</label>
              <input
                id="bank-account"
                type="text"
                inputMode="numeric"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="VD: 0123456789"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="bank-holder">Chủ tài khoản (không bắt buộc)</label>
              <input
                id="bank-holder"
                type="text"
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                placeholder="NGUYEN VAN A"
              />
            </div>
            <div className="scan-actions">
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Lưu tài khoản"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => (account ? setEditing(false) : undefined)}
                disabled={busy}
              >
                {account ? "Huỷ" : "Bỏ trống"}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
    </>
  );
}
