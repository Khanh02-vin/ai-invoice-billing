import { useEffect, useState } from "react";
import { fmtVnd } from "../api";
import { categoryLabel } from "../labels";
import { nearbyPlaces } from "../lib/repo";

/**
 * Chọn quán cho lần chi vừa quét.
 *
 * QR cá nhân ở quán nhỏ chỉ ghi tên chủ tài khoản ("NGUYEN VAN A"), nên tên từ QR
 * không dùng được. Toạ độ lúc quét là tín hiệu duy nhất — nhưng GPS trong nhà
 * lệch 15–40 m và quán ở VN hay sát vách, nên hiện vài ứng viên để chạm chọn
 * thay vì tự gán bừa theo khoảng cách gần nhất.
 */
export default function PlacePicker({ lat, lon, selectedId, onSelect, onNameChange }) {
  const [candidates, setCandidates] = useState(null);
  const [manualName, setManualName] = useState("");

  useEffect(() => {
    let active = true;
    if (lat == null || lon == null) {
      setCandidates([]);
      return () => { active = false; };
    }
    nearbyPlaces(lat, lon, { radiusM: 50, limit: 3 })
      .then((rows) => { if (active) setCandidates(rows); })
      .catch(() => { if (active) setCandidates([]); });
    return () => { active = false; };
  }, [lat, lon]);

  function pick(place) {
    onSelect(place);
    setManualName("");
  }

  function useManual() {
    const name = manualName.trim();
    if (!name) return;
    onSelect(null);
    if (onNameChange) onNameChange(name);
  }

  if (candidates === null) {
    return <p className="pay-line">Đang tìm quán quanh đây…</p>;
  }

  return (
    <div className="place-picker">
      {candidates.length ? (
        <>
          <p className="pay-line">Quán quanh đây — chạm để chọn:</p>
          <ul className="place-picker-list">
            {candidates.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  className={`place-pick${selectedId === place.id ? " is-selected" : ""}`}
                  aria-pressed={selectedId === place.id}
                  onClick={() => pick(place)}
                >
                  <span className="place-pick-name">{place.name}</span>
                  <span className="place-pick-meta">
                    {categoryLabel(place.category)}
                    {place.spend_per_person != null
                      ? ` · ${fmtVnd(place.spend_per_person)}/người`
                      : " · chưa rõ giá"}
                    {` · ${place.distance_m} m`}
                  </span>
                  {place.dishes ? (
                    <span className="place-pick-dishes">{place.dishes}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="pay-line">
          Chưa có quán nào trong 50 m. Nhập tên quán để lưu lần chi này.
        </p>
      )}

      <div className="place-manual">
        <label>
          Hoặc nhập tên quán
          <input
            type="text"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder="Ví dụ: Bún bò Huế"
            maxLength={120}
          />
        </label>
        <button
          type="button"
          className="btn-ghost btn-small"
          onClick={useManual}
          disabled={!manualName.trim()}
        >
          Dùng tên này
        </button>
      </div>
    </div>
  );
}
