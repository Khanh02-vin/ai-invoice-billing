import { useState } from "react";
import { categoryLabel, tiktokSearchUrl } from "../labels";
import { categoryFromText } from "../lib/category";
import { geocodeAddress, reverseGeocode, savePlace } from "../lib/repo";

const CATEGORY_ORDER = ["cafe", "restaurant", "drink", "bakery", "bar", "other"];

function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60000 },
    );
  });
}

/**
 * Lưu một quán chưa ghé.
 *
 * Mục đích: tạo kho địa điểm TRƯỚC khi tiêu tiền, để tab Khám phá có dữ liệu và
 * để lần quét QR sau tự khớp được quán. Quán lưu ở đây không có lần chi nào nên
 * nằm ở nhóm "chưa rõ giá" — app không bao giờ bịa giá cho nó.
 *
 * Toạ độ lấy từ GPS hiện tại (hoặc lần quét gần nhất), KHÔNG bắt gõ tay lat/lon.
 */
export default function SavePlaceForm({ coords, onSaved, onCancel }) {
  const [name, setName] = useState("");
  const [dishes, setDishes] = useState("");
  const [tiktokUrl, setTiktokUrl] = useState("");
  const [category, setCategory] = useState("other");
  const [address, setAddress] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNote, setLookupNote] = useState("");
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoNote, setGeoNote] = useState("");
  const [geoResults, setGeoResults] = useState([]);
  const [geoPicked, setGeoPicked] = useState(-1);
  // Toạ độ đã xác nhận — từ GPS hoặc từ địa chỉ đã geocode.
  const [pinned, setPinned] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Gợi ý loại ngay khi gõ — nhưng vẫn để người dùng sửa.
  function onNameOrDishes(nextName, nextDishes) {
    const guess = categoryFromText(nextName, nextDishes);
    if (guess !== "other") setCategory(guess);
  }

  /**
   * Hỏi OSM xem toạ độ hiện tại là quán gì.
   * Chỉ tự điền khi OSM thật sự có POI — không thì để trống cho người dùng tự
   * nhập, vì đoán tên từ tên đường sẽ ghi sai quán.
   */
  async function lookupFromGps() {
    setLookupBusy(true);
    setLookupNote("");
    setError("");
    try {
      const pos = coords?.exact
        ? { lat: coords.lat, lon: coords.lon }
        : await getPosition();
      if (!pos) {
        setLookupNote("Không lấy được vị trí — bật định vị rồi thử lại.");
        return;
      }
      const found = await reverseGeocode(pos.lat, pos.lon);
      if (found.name) {
        setName(found.name);
        onNameOrDishes(found.name, dishes);
      }
      if (found.address) setAddress(found.address);
      setLookupNote(
        found.isPoi
          ? `Tìm thấy trên bản đồ: ${found.name}`
          : "Không có quán nào trên bản đồ tại vị trí này — tự nhập tên giúp mình.",
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLookupBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Nhập tên quán.");
      return;
    }
    setBusy(true);
    try {
      // Ưu tiên toạ độ đã chốt từ địa chỉ; nếu chưa có thì GPS hiện tại.
      const pos = pinned || (coords?.exact
        ? { lat: coords.lat, lon: coords.lon }
        : await getPosition());
      const place = await savePlace({
        name: trimmed,
        category,
        address,
        lat: pos?.lat ?? null,
        lon: pos?.lon ?? null,
        dishes,
        tiktokUrl,
      });
      setNotice(`Đã lưu "${place.name}".`);
      setName("");
      setDishes("");
      setTiktokUrl("");
      setAddress("");
      setLookupNote("");
      setGeoNote("");
      setGeoResults([]);
      setGeoPicked(-1);
      setPinned(null);
      setCategory("other");
      if (onSaved) onSaved(place);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Địa chỉ chữ (dán từ TikTok/Facebook) → toạ độ.
   * Kết quả chỉ là gợi ý: địa chỉ VN viết kiểu gì cũng được nên Nominatim có thể
   * sai hoặc không tìm thấy — người dùng phải chạm chọn một dòng.
   */
  async function lookupFromAddress() {
    const text = address.trim();
    if (!text) return;
    setGeoBusy(true);
    setGeoNote("");
    setGeoResults([]);
    setGeoPicked(-1);
    try {
      const rows = await geocodeAddress(text);
      setGeoResults(rows);
      if (!rows.length) {
        setGeoNote("Không tìm thấy địa chỉ này — thử thêm quận/thành phố, hoặc dùng GPS tại quán.");
      } else {
        setGeoNote("Chạm chọn đúng vị trí bên dưới.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setGeoBusy(false);
    }
  }

  function applyGeoResult(index) {
    const row = geoResults[index];
    if (!row) return;
    setGeoPicked(index);
    setPinned({ lat: row.lat, lon: row.lon });
    setAddress(row.address || address);
    if (row.name && !name.trim()) {
      setName(row.name);
      onNameOrDishes(row.name, dishes);
    }
    setGeoNote(`Đã ghim: ${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}`);
  }

  const located = coords?.exact;

  return (
    <section className="card">
      <div className="card-head">
        <h2>Lưu quán</h2>
        <span className="card-note">quán chưa ghé — chưa có mức chi</span>
      </div>

      <form className="save-place-form" onSubmit={submit}>
        <div className="gps-row">
          <button
            type="button"
            className="btn-ghost btn-small"
            onClick={lookupFromGps}
            disabled={lookupBusy || busy}
          >
            {lookupBusy ? "Đang tra bản đồ…" : "📍 Điền tên từ vị trí hiện tại"}
          </button>
          {lookupNote ? <span className="gps-note">{lookupNote}</span> : null}
        </div>

        <label>
          Tên quán
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              onNameOrDishes(e.target.value, dishes);
            }}
            placeholder="Ví dụ: Bún bò Huế"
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
              onNameOrDishes(name, e.target.value);
            }}
            placeholder="Ví dụ: bún bò, nem nướng"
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
          Địa chỉ <span className="field-hint">(dán từ TikTok/Facebook nếu có)</span>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Ví dụ: 146 Pasteur, Quận 1, TP.HCM"
            maxLength={300}
          />
        </label>
        <div className="gps-row">
          <button
            type="button"
            className="btn-ghost btn-small"
            onClick={lookupFromAddress}
            disabled={geoBusy || busy || !address.trim()}
          >
            {geoBusy ? "Đang tìm toạ độ…" : "🗺️ Tìm toạ độ từ địa chỉ"}
          </button>
          {geoNote ? <span className="gps-note">{geoNote}</span> : null}
        </div>
        {geoResults.length ? (
          <ul className="place-picker-list">
            {geoResults.map((row, index) => (
              <li key={`${row.lat}-${row.lon}-${index}`}>
                <button
                  type="button"
                  className={`place-pick${geoPicked === index ? " is-selected" : ""}`}
                  onClick={() => applyGeoResult(index)}
                >
                  <span className="place-pick-name">{row.name || "(không có tên riêng)"}</span>
                  <span className="place-pick-meta">{row.address}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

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
        {name.trim() ? (
          <p className="pay-line">
            Xem quán trên TikTok:{" "}
            <a
              className="place-link"
              href={tiktokSearchUrl(name)}
              target="_blank"
              rel="noopener noreferrer"
            >
              tìm “{name.trim()}”
            </a>{" "}
            — xem video, món và địa chỉ, rồi dán địa chỉ vào ô trên.
          </p>
        ) : null}

        <p className="pay-line">
          {pinned
            ? `Vị trí ghim từ địa chỉ: ${pinned.lat.toFixed(5)}, ${pinned.lon.toFixed(5)}`
            : located
              ? `GPS hiện tại: ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`
              : "Chưa có toạ độ — quán vẫn lưu được nhưng không khớp được khi quét QR."}
        </p>

        {error ? <p className="msg err" role="alert">{error}</p> : null}
        {notice ? <p className="msg" role="status">{notice}</p> : null}

        <div className="scan-actions">
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? "Đang lưu…" : "Lưu quán"}
          </button>
          {onCancel ? (
            <button type="button" className="btn-ghost" onClick={onCancel}>
              Đóng
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
