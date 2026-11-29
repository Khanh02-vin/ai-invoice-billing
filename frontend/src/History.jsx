import { useEffect, useRef, useState } from "react";
import { compressImage, dataUrlToBlob, fmtVnd, SPEND_LABEL } from "./api";
import { CATEGORY_LABELS, categoryLabel, openTiktok, tiktokSearchUrl } from "./labels";
import { normalizeName } from "./lib/geo";
import { attachReceipt, createSpend, listSpendPayloads } from "./lib/repo";
import PlaceIdentify from "./components/PlaceIdentify";
import * as db from "./store/localDb";

const EMPTY_FORM = {
  query: "",
  placeId: "",
  address: "",
  lat: null,
  lon: null,
  category: "cafe",
  amount: "",
  party: "1",
  note: "",
};

function parseDigits(value) {
  return value.replace(/[^\d]/g, "");
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

function draftToForm(draft) {
  if (!draft) return null;
  const category = CATEGORY_LABELS[draft.category]
    ? draft.category
    : CATEGORY_LABELS[draft.kind]
      ? draft.kind
      : "other";
  return {
    ...EMPTY_FORM,
    query: draft.name || "",
    placeId: draft.id || "",
    address: draft.address || "",
    lat: draft.lat ?? null,
    lon: draft.lon ?? null,
    category,
    amount: draft.amount || "",
    party: draft.party || EMPTY_FORM.party,
  };
}

export default function History({ coords, draft, onScan, onChanged }) {
  const [spends, setSpends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [qrNote, setQrNote] = useState("");
  const [photoTarget, setPhotoTarget] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [viewReceipt, setViewReceipt] = useState("");
  const [identifyTarget, setIdentifyTarget] = useState(null);
  const [identifyReceipt, setIdentifyReceipt] = useState("");
  const photoInputRef = useRef(null);

  function reload() {
    setLoading(true);
    listSpendPayloads()
      .then((rows) => setSpends(rows))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  // Chọn "Ghi chi tiêu" ở tab khám phá/bản đồ, hoặc vừa quét QR xong → điền sẵn.
  useEffect(() => {
    const next = draftToForm(draft);
    if (next) {
      setForm(next);
      setQrNote(draft.scanNote || "");
      setMessage("");
      setError("");
      setSuggestions([]);
    }
  }, [draft]);

  // Gợi ý địa điểm đã lưu trên máy — không gọi mạng.
  useEffect(() => {
    const query = form.query.trim();
    if (form.placeId || query.length < 2) {
      setSuggestions([]);
      return;
    }
    const needle = normalizeName(query);
    let active = true;
    const timer = setTimeout(() => {
      db.listPlaces()
        .then((places) => {
          if (!active) return;
          setSuggestions(
            places.filter((p) => String(p.normalized_name || "").includes(needle)).slice(0, 5),
          );
        })
        .catch(() => { if (active) setSuggestions([]); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [form.query, form.placeId]);

  function update(field, value) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === "query") {
        next.placeId = "";
        next.address = "";
        next.lat = null;
        next.lon = null;
      }
      return next;
    });
  }

  function pickSuggestion(place) {
    openTiktok(place.name);
    setForm((current) => ({
      ...current,
      query: place.name,
      placeId: place.id,
      address: place.address || "",
      lat: place.lat,
      lon: place.lon,
      category: place.category || "other",
    }));
    setSuggestions([]);
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    const amount = Number(parseDigits(form.amount));
    const party = Number(form.party);
    if (!form.query.trim()) { setError("Nhập tên quán."); return; }
    if (!amount) { setError("Nhập số tiền đã trả."); return; }
    if (!Number.isInteger(party) || party < 1 || party > 50) {
      setError("Số người phải từ 1 đến 50.");
      return;
    }

    setBusy(true);
    try {
      await createSpend({
        placeName: form.query.trim(),
        category: form.category,
        address: form.address.trim(),
        lat: form.lat ?? (coords.exact ? coords.lat : null),
        lon: form.lon ?? (coords.exact ? coords.lon : null),
        placeId: form.placeId || undefined,
        amount,
        partySize: party,
        note: form.note.trim(),
      });

      setForm(EMPTY_FORM);
      setQrNote("");
      setMessage("Đã ghi lần chi tiêu.");
      reload();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function addReceipt(spend) {
    setPhotoTarget(spend.id);
    photoInputRef.current?.click();
  }

  async function onReceiptFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !photoTarget) return;
    setPhotoBusy(true);
    setError("");
    try {
      const dataUrl = await compressImage(file);
      await attachReceipt(photoTarget, dataUrlToBlob(dataUrl));
      setMessage("Đã lưu ảnh biên lai cho giao dịch.");
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setPhotoBusy(false);
      setPhotoTarget("");
    }
  }

  async function viewReceiptImage(spend) {
    setError("");
    try {
      const row = await db.getSpend(spend.id);
      if (!row?.receipt_blob) {
        setError("Giao dịch này chưa có ảnh biên lai.");
        return;
      }
      const url = URL.createObjectURL(row.receipt_blob);
      setViewReceipt(url);
    } catch (err) {
      setError(err.message);
    }
  }

  /** Mở form đặt tên cho giao dịch chưa định danh. */
  async function startIdentify(spend) {
    setError("");
    setIdentifyReceipt("");
    setIdentifyTarget(spend);
    try {
      const row = await db.getSpend(spend.id);
      if (row?.receipt_blob) {
        setIdentifyReceipt(URL.createObjectURL(row.receipt_blob));
      }
    } catch {
      /* ảnh biên lai là tuỳ chọn — thiếu vẫn đặt tên được */
    }
  }

  async function remove(spend) {
    if (!window.confirm(`Xoá lần chi ${fmtVnd(spend.amount)} tại ${spend.place_name}?`)) return;
    setError("");
    try {
      await db.deleteSpend(spend.id);
      reload();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  const total = spends.reduce((sum, spend) => sum + spend.amount, 0);

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Ghi một lần chi tiêu</h2>
          <span className="card-note">
            Số tiền là tổng bill, chia cho số người → {SPEND_LABEL}
          </span>
        </div>

        <form className="form-grid" onSubmit={submit}>
          <div className="form-group place-query">
            <label htmlFor="spend-place">Tên quán</label>
            <input
              id="spend-place"
              type="text"
              value={form.query}
              onChange={(event) => update("query", event.target.value)}
              placeholder="Ví dụ: Cà phê Nhà Gỗ"
              autoComplete="off"
              required
            />
            {suggestions.length ? (
              <ul className="suggest-list">
                {suggestions.map((place) => (
                  <li key={place.id}>
                    <button type="button" onClick={() => pickSuggestion(place)}>
                      {place.name}
                      <span>{categoryLabel(place.category)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="form-group">
            <label htmlFor="spend-category">Loại quán</label>
            <select
              id="spend-category"
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
            >
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="spend-amount">Tổng bill (VND)</label>
            <input
              id="spend-amount"
              type="text"
              inputMode="numeric"
              value={form.amount}
              onChange={(event) => update("amount", event.target.value)}
              placeholder="125000"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="spend-party">Số người</label>
            <input
              id="spend-party"
              type="number"
              min="1"
              max="50"
              value={form.party}
              onChange={(event) => update("party", event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="spend-note">Ghi chú</label>
            <input
              id="spend-note"
              type="text"
              maxLength="200"
              value={form.note}
              onChange={(event) => update("note", event.target.value)}
              placeholder="Không bắt buộc"
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu lần chi"}
            </button>
            <button type="button" className="qr-button" onClick={onScan}>
              Quét QR trên bill
            </button>
          </div>
        </form>

        {qrNote ? <p className="empty-note">{qrNote}</p> : null}
        {error ? <p className="msg err" role="alert">{error}</p> : null}
        {message ? <p className="msg ok" role="status">{message}</p> : null}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Lịch sử chi tiêu</h2>
          <span className="card-note">
            {spends.length ? `${spends.length} lần · tổng ${fmtVnd(total)}` : "chưa có lần nào"}
          </span>
        </div>

        {loading ? <p className="empty-note">Đang tải…</p> : null}
        {!loading && !spends.length ? (
          <p className="empty-note">Chưa ghi lần chi nào. Điền form ở trên để bắt đầu.</p>
        ) : null}

        {spends.length ? (
          <ul className="spend-list">
            {spends.map((spend) => (
              <li className="spend-row" key={spend.id}>
                <div className="spend-main">
                  <h3>
                    {spend.place_name ? (
                      <a
                        className="place-link"
                        href={tiktokSearchUrl(spend.place_name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Tìm “${spend.place_name}” trên TikTok (mở tab mới)`}
                      >
                        {spend.place_name}
                      </a>
                    ) : spend.place_status === "unidentified" ? (
                      <span className="place-unidentified">Quán chưa định danh</span>
                    ) : (
                      "Địa điểm đã xoá"
                    )}
                    {spend.has_receipt ? (
                      <span className="receipt-badge" title="Có ảnh biên lai chuyển khoản">
                        {" 📸"}
                      </span>
                    ) : null}
                  </h3>
                  <p className="place-meta">
                    {categoryLabel(spend.category)} · {formatDate(spend.occurred_at)}
                    {spend.note ? ` · ${spend.note}` : ""}
                  </p>
                </div>
                <div className="spend-side">
                  <p className="spend-num">{fmtVnd(spend.spend_per_person)}</p>
                  <p className="spend-note">
                    {SPEND_LABEL} / người
                    <br />
                    {fmtVnd(spend.amount)} ÷ {spend.party_size} người
                  </p>
                  {spend.place_status === "unidentified" ? (
                    <button
                      type="button"
                      className="btn-primary btn-small"
                      onClick={() => startIdentify(spend)}
                    >
                      🔍 Truy tìm quán
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-ghost btn-small"
                    onClick={() => (spend.has_receipt ? viewReceiptImage(spend) : addReceipt(spend))}
                    disabled={photoBusy}
                    title={spend.has_receipt ? "Xem ảnh biên lai" : "Chụp thêm ảnh biên lai"}
                  >
                    {spend.has_receipt ? "📸 Xem" : "📸 Biên lai"}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-small"
                    onClick={() => remove(spend)}
                  >
                    Xoá
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <input
        type="file"
        accept="image/*"
        hidden
        ref={photoInputRef}
        onChange={onReceiptFile}
      />

      {viewReceipt ? (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Ảnh biên lai chuyển khoản"
          onClick={() => { URL.revokeObjectURL(viewReceipt); setViewReceipt(""); }}
        >
          <div className="modal-card">
            <h2>📸 Ảnh biên lai chuyển khoản</h2>
            <img src={viewReceipt} alt="Ảnh biên lai" style={{ maxWidth: "100%", borderRadius: 8 }} />
            <button type="button" className="btn-ghost" onClick={() => { URL.revokeObjectURL(viewReceipt); setViewReceipt(""); }}>
              Đóng
            </button>
          </div>
        </div>
      ) : null}

      {identifyTarget ? (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Truy tìm quán cho giao dịch"
        >
          <div className="modal-card">
            <PlaceIdentify
              place={{
                id: identifyTarget.place_id,
                lat: identifyTarget.lat,
                lon: identifyTarget.lon,
                raw_qr_name: identifyTarget.raw_qr_name || "",
              }}
              receiptUrl={identifyReceipt}
              onDone={() => {
                if (identifyReceipt) URL.revokeObjectURL(identifyReceipt);
                setIdentifyReceipt("");
                setIdentifyTarget(null);
                setMessage("Đã đặt tên quán. Giao dịch này giờ có tên và loại.");
                reload();
                if (onChanged) onChanged();
              }}
              onCancel={() => {
                if (identifyReceipt) URL.revokeObjectURL(identifyReceipt);
                setIdentifyReceipt("");
                setIdentifyTarget(null);
              }}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
