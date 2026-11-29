import { useEffect, useState } from "react";
import AccountView from "./AccountView";
import History from "./History";
import MapView from "./components/MapView";
import SavePlaceForm from "./components/SavePlaceForm";
import ScanView from "./ScanView";
import { fmtVnd, SPEND_LABEL } from "./api";
import { CATEGORY_LABELS, categoryLabel, distanceText, openTiktok, tiktokSearchUrl } from "./labels";
import { cancelReminder, onReminderTap } from "./lib/notify";
import { computeBands, discoverPlaces, similarPlaces } from "./lib/repo";

// Fallback khi chưa có quyền vị trí: trung tâm TP.HCM.
const DEFAULT_COORDS = { lat: 10.7769, lon: 106.7009, exact: false };

function usePosition() {
  const [coords, setCoords] = useState(DEFAULT_COORDS);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude, exact: true }),
      () => {},
      { timeout: 8000, maximumAge: 300000 },
    );
  }, []);

  return coords;
}

function BandCards({ bands }) {
  const rows = Object.values(bands || {}).filter((band) => band && band.low != null);
  if (!rows.length) {
    return (
      <p className="empty-note">
        Chưa đủ dữ liệu để biết mức chi của bạn. Ghi vài lần chi tiêu ở tab “Lịch sử”.
      </p>
    );
  }
  return (
    <div className="band-grid">
      {rows.map((band) => (
        <article className="band-card" key={band.category}>
          <p className="band-label">{categoryLabel(band.category)}</p>
          <p className="band-range">
            {fmtVnd(band.low)} – {fmtVnd(band.high)}
          </p>
          <p className="band-sub">
            {band.isDefault ? "ước lượng ban đầu" : `${band.sampleSize} lần ghi`}
          </p>
        </article>
      ))}
    </div>
  );
}

// Bấm tên quán → mở trang tìm kiếm TikTok của quán đó ở tab mới.
function PlaceName({ name }) {
  return (
    <h3>
      <a
        className="place-link"
        href={tiktokSearchUrl(name)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Tìm “${name}” trên TikTok (mở tab mới)`}
      >
        {name}
      </a>
    </h3>
  );
}

function PlaceCard({ place, onPick, onSimilar }) {
  return (
    <li className="place-card">
      <div className="place-main">
        <PlaceName name={place.name} />
        <p className="place-meta">
          {categoryLabel(place.category)}
          {place.distance_km != null ? ` · ${distanceText(place.distance_km)}` : ""}
          {place.visits ? ` · đã ghi ${place.visits} lần` : ""}
        </p>
        {place.address ? <p className="place-address">{place.address}</p> : null}
        {place.dishes ? <p className="place-dishes">🍽️ {place.dishes}</p> : null}
        {place.tiktok_url ? (
          <p className="place-dishes">
            <a className="place-link" href={place.tiktok_url} target="_blank" rel="noopener noreferrer">
              ▶ Video TikTok đã lưu
            </a>
          </p>
        ) : (
          <p className="place-dishes">
            <a
              className="place-link"
              href={tiktokSearchUrl(place.dishes || place.name)}
              target="_blank"
              rel="noopener noreferrer"
            >
              ▶ Tìm trên TikTok
            </a>
          </p>
        )}
        {place.matched_on === "dishes" ? (
          <p className="place-dishes">✓ khớp tên món</p>
        ) : null}
      </div>
      <div className="place-side">
        {place.spend_per_person == null ? (
          <p className="spend-note">Chưa có {SPEND_LABEL}</p>
        ) : (
          <>
            <p className="spend-num">{fmtVnd(place.spend_per_person)}</p>
            <p className="spend-note">{SPEND_LABEL} / người</p>
          </>
        )}
        {place.fits ? (
          <span className="badge badge-ok">Phù hợp mức chi tiêu</span>
        ) : null}
        <button type="button" className="btn-ghost btn-small" onClick={() => onPick(place)}>
          Ghi chi tiêu
        </button>
        {onSimilar && place.spend_per_person != null ? (
          <button
            type="button"
            className="link-button"
            onClick={() => onSimilar(place)}
          >
            Quán tương tự
          </button>
        ) : null}
      </div>
    </li>
  );
}

function Explore({ coords, refresh, onPick }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [bands, setBands] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [osm, setOsm] = useState(null);
  const [osmBusy, setOsmBusy] = useState(false);
  const [similarBase, setSimilarBase] = useState(null);
  const [similar, setSimilar] = useState(null);
  const [similarBusy, setSimilarBusy] = useState(false);

  useEffect(() => {
    let active = true;
    computeBands()
      .then((value) => { if (active) setBands(value || {}); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      discoverPlaces({
        lat: coords.lat,
        lon: coords.lon,
        radiusKm: 3,
        limit: 20,
        q: query.trim(),
        category: category || undefined,
      })
        .then((value) => { if (active) setData(value); })
        .catch((err) => { if (active) setError(err.message); })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, category, coords, refresh]);

  async function showSimilar(place) {
    setSimilarBase(place);
    setSimilar(null);
    setSimilarBusy(true);
    try {
      // Cùng loại + mức chi chênh ≤30% + trong 3km (xem lib/repo.js).
      const rows = await similarPlaces(place.id, {
        lat: coords.lat,
        lon: coords.lon,
        radiusKm: 3,
        limit: 5,
      });
      setSimilar(rows);
    } catch (err) {
      setError(err.message);
      setSimilar([]);
    } finally {
      setSimilarBusy(false);
    }
  }

  async function loadOsm() {
    setOsmBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        lat: coords.lat,
        lon: coords.lon,
        radius_m: "2000",
        format: "jsonv2",
        limit: "20",
      });
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
      if (!res.ok) throw new Error("Không tải được địa điểm lân cận (cần mạng).");
      const rows = await res.json();
      setOsm({
        places: (rows || []).map((row) => ({
          name: row.name || row.display_name,
          address: row.display_name,
          lat: Number(row.lat),
          lon: Number(row.lon),
          category: "other",
        })),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setOsmBusy(false);
    }
  }

  const results = data?.priced || [];
  const unpriced = data?.unpriced || [];

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Mức chi tiêu của bạn</h2>
        </div>
        <BandCards bands={bands} />
      </section>

      {/* Lưu quán chưa ghé: tạo kho địa điểm trước khi tiêu tiền, để tab này có
          dữ liệu và lần quét QR sau tự khớp được quán. */}
      <details className="card save-place-details">
        <summary>
          <span className="card-head-inline">
            <h2>Lưu quán</h2>
            <span className="card-note">quán sắp ghé — chưa có mức chi</span>
          </span>
        </summary>
        <SavePlaceForm
          coords={coords}
          onSaved={() => setRefresh((value) => value + 1)}
        />
      </details>

      <section className="card">
        <div className="card-head">
          <h2>Có thể bạn sẽ thích</h2>
          <span className="card-note">{coords.exact ? "quanh vị trí hiện tại" : "quanh trung tâm TP.HCM"}</span>
        </div>

        <div className="filter-row">
          <div className="search-box">
            <label className="sr-only" htmlFor="discover-search">Tìm quán</label>
            <input
              id="discover-search"
              type="search"
              placeholder="Tìm theo tên quán hoặc tên món…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <label className="sr-only" htmlFor="discover-category">Loại quán</label>
          <select
            id="discover-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">Tất cả loại</option>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        {error ? <p className="msg err" role="alert">{error}</p> : null}
        {loading && !results.length ? <p className="empty-note">Đang tìm…</p> : null}

        {!loading && !results.length && !unpriced.length ? (
          <div className="empty-note">
            <p>
              {query.trim()
                ? `Chưa có quán nào khớp “${query.trim()}” trong dữ liệu đã lưu.`
                : "Chưa có quán nào trong bán kính 3 km. Ghi chi tiêu ở tab “Lịch sử” để tạo dữ liệu."}
            </p>
            {query.trim() ? (
              // Không có trong dữ liệu local → mở TikTok để tìm ở ngoài, rồi
              // lưu lại bằng form "Lưu quán".
              <p>
                <a
                  className="place-link"
                  href={tiktokSearchUrl(query.trim())}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ▶ Tìm “{query.trim()}” trên TikTok
                </a>
              </p>
            ) : null}
          </div>
        ) : null}

        {similarBase ? (
          <section className="similar-panel">
            <div className="card-head">
              <h2>Quán tương tự “{similarBase.name}”</h2>
              <button type="button" className="link-button" onClick={() => setSimilarBase(null)}>
                Đóng
              </button>
            </div>
            <p className="card-note">Cùng loại · mức chi chênh ≤ 30% · trong 3 km</p>
            {similarBusy ? (
              <p className="empty-note">Đang tìm…</p>
            ) : similar?.length ? (
              <ul className="place-list">
                {similar.map((place) => (
                  <PlaceCard key={place.id} place={place} onPick={onPick} />
                ))}
              </ul>
            ) : (
              <p className="empty-note">
                Chưa có quán tương tự trong dữ liệu. Càng ghi nhiều lần chi, gợi ý càng
                chính xác.
              </p>
            )}
          </section>
        ) : null}

        {results.length ? (
          <ul className="place-list">
            {results.map((place) => (
              <PlaceCard key={place.id} place={place} onPick={onPick} onSimilar={showSimilar} />
            ))}
          </ul>
        ) : null}

        {unpriced.length ? (
          <details className="unpriced">
            <summary>Chưa có {SPEND_LABEL} ({unpriced.length})</summary>
            <ul className="place-list">
              {unpriced.map((place) => (
                <PlaceCard key={place.id} place={place} onPick={onPick} onSimilar={showSimilar} />
              ))}
            </ul>
          </details>
        ) : null}

        <div className="osm-row">
          <button type="button" className="btn-ghost" onClick={loadOsm} disabled={osmBusy}>
            {osmBusy ? "Đang tìm…" : "Tìm quán lân cận chưa có trong dữ liệu"}
          </button>
          {osm ? (
            osm.places.length ? (
              <ul className="place-list">
                {osm.places.map((place) => (
                  <li className="place-card" key={`${place.name}-${place.lat}-${place.lon}`}>
                    <div className="place-main">
                      <PlaceName name={place.name} />
                      <p className="place-meta">
                        {place.kind || "địa điểm"} · {distanceText((place.distance_m || 0) / 1000)}
                      </p>
                      <p className="place-address">Nguồn OpenStreetMap · chưa rõ mức chi</p>
                    </div>
                    <div className="place-side">
                      <button
                        type="button"
                        className="btn-ghost btn-small"
                        onClick={() => onPick(place)}
                      >
                        Ghi chi tiêu
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-note">OpenStreetMap không có quán nào trong 2 km.</p>
            )
          ) : null}
        </div>
      </section>
    </>
  );
}

export default function Discover() {
  const [view, setView] = useState("explore");
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState(null);
  const coords = usePosition();

  // Bấm vào thông báo nhắc → mở tab Quét QR để hiện phiên chờ + hộp chụp biên lai.
  useEffect(() => {
    const off = onReminderTap(() => {
      setView("scan");
      setRefresh((value) => value + 1);
    });
    return off;
  }, []);

  function pickPlace(place) {
    openTiktok(place.name);
    setDraft({ ...place, at: Date.now() });
    setView("history");
  }

  // QR đã đọc xong: điền sẵn form chi tiêu rồi chuyển sang tab Lịch sử để kiểm tra.
  function useScan(parsed) {
    const found = [];
    if (parsed.amount) found.push("số tiền");
    if (parsed.merchant_name) found.push("tên quán");
    setDraft({
      name: parsed.merchant_name || "",
      amount: parsed.amount ? String(parsed.amount) : "",
      party: parsed.party_size ? String(parsed.party_size) : "",
      scanNote: found.length
        ? `Đã đọc ${found.join(" và ")} từ QR. Kiểm tra lại trước khi lưu.`
        : "QR không có số tiền. Hãy nhập bằng tay.",
      at: Date.now(),
    });
    setView("history");
  }

  const tabs = [
    ["explore", "Khám phá"],
    ["map", "Bản đồ"],
    ["history", "Lịch sử"],
    ["scan", "Quét QR"],
    ["account", "Tài khoản"],
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span aria-hidden="true">🍜</span>
          <div>
            <p className="brand-name">Quanh Ta</p>
            <p className="brand-sub">Khám phá quán theo mức chi tiêu</p>
          </div>
        </div>
        <div className="header-right">
          <span className="user-chip">Lưu trên máy</span>
        </div>
      </header>

      <nav className="tabbar" aria-label="Chế độ xem">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className="tab"
            aria-pressed={view === value}
            onClick={() => setView(value)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="content">
        {view === "explore" ? (
          <Explore coords={coords} refresh={refresh} onPick={pickPlace} />
        ) : null}
        {view === "map" ? (
          <MapView coords={coords} refresh={refresh} onPick={pickPlace} />
        ) : null}
        {view === "history" ? (
          <History
            coords={coords}
            draft={draft}
            onScan={() => setView("scan")}
            onChanged={() => setRefresh((value) => value + 1)}
          />
        ) : null}
        {view === "scan" ? (
          <ScanView
            onUse={useScan}
            coords={coords}
            onChanged={() => setRefresh((value) => value + 1)}
          />
        ) : null}
        {view === "account" ? <AccountView /> : null}
      </main>
    </div>
  );
}
