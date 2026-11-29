import { useEffect, useState } from "react";
import { categoryLabel, tiktokSearchUrl } from "../labels";
import { categoryFromText } from "../lib/category";
import { geocodeAddress, identifyPlace, reverseGeocode } from "../lib/repo";

const CATEGORY_ORDER = ["cafe", "restaurant", "drink", "bakery", "bar", "other"];

/**
 * Truy tìm quán cho một giao dịch đã lưu nhưng chưa định danh.
 *
 * Ghép 3 manh mối sẵn có trên máy:
 *   1. Toạ độ lúc quét → tên đường + địa chỉ (Nominatim)
 *   2. Ảnh biên lai đã lưu → bạn tự nhìn (app KHÔNG có OCR)
 *   3. Tên người nhận thô đọc từ QR (thường là tên chủ tài khoản)
 *
 * Không tự đoán tên quán: mọi gợi ý đều phải do người dùng chạm xác nhận.
 */
export default function PlaceIdentify({ place, receiptUrl, onDone, onCancel }) {
  const [name, setName] = useState("");
  const [dishes, setDishes] = useState("");
  const [tiktokUrl, setTiktokUrl] = useState("");
  const [category, setCategory] = useState("other");
  const [geo, setGeo] = useState(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoNote, setGeoNote] = useState("");
  const [pinned, setPinned] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Dịch ngược toạ độ đã lưu → địa chỉ chữ, để gợi ý tên quán.
  useEffect(() => {
    let active = true;
    if (place?.lat == null || place?.lon == null) {
      setGeoNote("Giao dịch này không có toạ độ — tự nhập tên quán.");
      return () => { active = false; };
    }
    setGeoBusy(true);
    reverseGeocode(place.lat, place.lon)
      .then((found) => {
        if (!active) return;
        setGeo(found || null);
        setGeoNote(
          found?.isPoi
            ? `Bản đồ gợi ý: ${found.name}`
            : "Bản đồ không có tên quán tại vị trí này — tự nhập tên.",
        );
      })
      .catch(() => { if (active) setGeoNote("Không tra được địa chỉ (cần mạng)."); })
      .finally(() => { if (active) setGeoBusy(false); });
    return () => { active = false; };
  }, [place]);

  function onNameChange(value) {
    setName(value);
    const guess = categoryFromText(value, dishes);
    if (guess !== "other") setCategory(guess);
  }

  async function useAddress(text) {
    setGeoBusy(true);
    setGeoNote("");
    try {
      const rows = await geocodeAddress(text);
      if (!rows.length) {
        setGeoNote("Không tìm thấy địa chỉ này.");
        return;
      }
      const row = rows[0];
      setPinned({ lat: row.lat, lon: row.lon });
      setGeoNote(`Đã ghim: ${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setGeoBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Nhập tên quán.");
      return;
    }
    setBusy(true);
    try {
      await identifyPlace(place.id, {
        name,
        category,
        address: geo?.address || "",
        dishes,
        tiktokUrl,
        lat: pinned?.lat,
        lon: pinned?.lon,
      });
      if (onDone) onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="identify-form" onSubmit={submit}>
      <div className="card-head">
        <h2>Đây là quán nào?</h2>
        <span className="card-note">giao dịch đã lưu, chưa có tên quán</span>
      </div>

      {receiptUrl ? (
        <div className="identify-receipt">
          <img src={receiptUrl} alt="Ảnh biên lai của giao dịch" />
        </div>
      ) : (
        <p className="pay-line">Giao dịch này chưa có ảnh biên lai.</p>
      )}

      {place?.raw_qr_name ? (
        <p className="pay-line">
          Tên người nhận trên QR: <strong>{place.raw_qr_name}</strong>
        </p>
      ) : null}

      <p className="pay-line">
        {geoBusy ? "Đang tra bản đồ…" : geoNote}
      </p>

      {geo?.isPoi ? (
        <div className="scan-actions">
          <button
            type="button"
            className="btn-ghost btn-small"
            onClick={() => onNameChange(geo.name)}
          >
            Dùng tên “{geo.name}”
          </button>
          {geo.address ? (
            <a
              className="btn-ghost btn-small"
              href={tiktokSearchUrl(`${geo.name} ${geo.address}`)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Xem trên TikTok
            </a>
          ) : null}
        </div>
      ) : null}

      {geo?.address ? (
        <p className="pay-line">
          Địa chỉ: {geo.address}
          <br />
          <button
            type="button"
            className="link-button"
            onClick={() => useAddress(geo.address)}
            disabled={geoBusy}
          >
            Dùng toạ độ từ địa chỉ này
          </button>
        </p>
      ) : null}

      <label>
        Tên quán
        <input
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="Nhìn biên lai rồi nhập tên quán"
          maxLength={120}
          required
        />
      </label>

      <label>
        Món gợi ý <span className="field-hint">(không bắt buộc)</span>
        <input
          type="text"
          value={dishes}
          onChange={(e) => {
            setDishes(e.target.value);
            const guess = categoryFromText(name, e.target.value);
            if (guess !== "other") setCategory(guess);
          }}
          placeholder="Ví dụ: bún cá cay, trà chanh"
          maxLength={200}
        />
      </label>

      <label>
        Loại quán
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORY_ORDER.map((value) => (
            <option key={value} value={value}>
              {categoryLabel(value)}
            </option>
          ))}
        </select>
      </label>

      <label>
        Link TikTok <span className="field-hint">(không bắt buộc)</span>
        <input
          type="url"
          value={tiktokUrl}
          onChange={(e) => setTiktokUrl(e.target.value)}
          placeholder="Dán link video review"
          maxLength={500}
        />
      </label>

      {error ? <p className="msg err" role="alert">{error}</p> : null}

      <div className="scan-actions">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? "Đang lưu…" : "Lưu tên quán"}
        </button>
        {onCancel ? (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Để sau
          </button>
        ) : null}
      </div>
    </form>
  );
}
