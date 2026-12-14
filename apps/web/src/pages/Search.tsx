import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ApiError, api } from "../api.ts";
import { imageSrc } from "../images.ts";
import {
  CATEGORY_LABELS,
  DAYS,
  DAY_LABELS,
  PRICE_LABELS,
  categoryGroup,
  categoryLabel,
} from "../labels.ts";
import { PriceLevel } from "./PriceLevel.tsx";

interface PlaceSummary {
  id: string;
  name: string;
  category: string;
  district: string;
  priceLevel: number;
  candidate: boolean;
  image: { page: string } | null;
}

const DISTRICTS = [
  "Bình Tân",
  "Bình Thạnh",
  "Cần Giờ",
  "Củ Chi",
  "Gò Vấp",
  "Phú Nhuận",
  "Quận 1",
  "Quận 10",
  "Quận 11",
  "Quận 3",
  "Quận 4",
  "Quận 5",
  "Quận 6",
  "Quận 7",
  "Quận 8",
  "Tân Bình",
  "Tân Phú",
  "Thủ Đức",
  "Thủ Đức (Quận 2)",
  "Thủ Đức (Quận 9)",
];
const thumbSrc = (p: PlaceSummary) => (p.image ? imageSrc(p.image.page, 320) : null);
const FIELDS = ["type", "district", "setting", "day", "time", "priceLevel"];

type State =
  { kind: "loading" } | { kind: "ok"; places: PlaceSummary[] } | { kind: "error"; message: string };

export function Search() {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const query = params.toString();

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    api<{ places: PlaceSummary[] }>(`/places?${query}`)
      .then((r) => current && setState({ kind: "ok", places: r.places }))
      .catch((e: unknown) => {
        if (!current) return;
        const message = e instanceof ApiError ? e.title : "Không kết nối được máy chủ";
        setState({ kind: "error", message });
      });
    return () => {
      current = false;
    };
  }, [query]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const next = new URLSearchParams();
    for (const f of FIELDS) {
      const v = form.get(f);
      if (typeof v === "string" && v !== "") next.set(f, v);
    }
    setParams(next);
  }

  const get = (k: string) => params.get(k) ?? "";

  return (
    <>
      <section className="hero" aria-labelledby="search-heading">
        <p className="eyebrow">Sổ tay du lịch Sài Gòn</p>
        <h1 id="search-heading">
          Đi đâu ở Sài Gòn <em>hôm nay?</em>
        </h1>
        <p className="lede">
          Lọc theo loại hình, quận, giờ mở cửa và mức giá. Mỗi địa điểm có giờ mở cửa, thực đơn, ảnh
          và bản đồ.
        </p>
      </section>

      {/* key remounts the uncontrolled form when the URL changes (back/forward) */}
      <form key={query} onSubmit={onSubmit} className="filters" aria-label="Bộ lọc địa điểm">
        <label className="field field-wide">
          <span>Loại hình</span>
          <select name="type" defaultValue={get("type")}>
            <option value="">Tất cả</option>
            {Object.entries(CATEGORY_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Quận</span>
          <select name="district" defaultValue={get("district")}>
            <option value="">Tất cả</option>
            {DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Không gian</span>
          <select name="setting" defaultValue={get("setting")}>
            <option value="">Tất cả</option>
            <option value="indoor">Trong nhà</option>
            <option value="outdoor">Ngoài trời</option>
          </select>
        </label>
        <label className="field">
          <span>Mở cửa ngày</span>
          <select name="day" defaultValue={get("day")}>
            <option value="">Bất kỳ</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {DAY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Lúc</span>
          <input type="time" name="time" defaultValue={get("time")} />
        </label>
        <label className="field">
          <span>Mức giá</span>
          <select name="priceLevel" defaultValue={get("priceLevel")}>
            <option value="">Tất cả</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {"₫".repeat(n)} · {PRICE_LABELS[n]}
              </option>
            ))}
          </select>
        </label>
        <div className="filter-actions">
          <button type="submit" className="btn-primary">
            Tìm địa điểm
          </button>
          {query && (
            <Link to="/" className="btn-ghost">
              Xoá lọc
            </Link>
          )}
        </div>
      </form>

      <section className="results-area" aria-live="polite" aria-label="Kết quả">
        {state.kind === "loading" && <p className="status">Đang tải địa điểm…</p>}
        {state.kind === "error" && (
          <p role="alert" className="status status-error">
            {state.message}
          </p>
        )}
        {state.kind === "ok" && state.places.length === 0 && (
          <p className="status">Không có địa điểm nào khớp bộ lọc. Thử bỏ bớt điều kiện.</p>
        )}
        {state.kind === "ok" && state.places.length > 0 && (
          <>
            <p className="count">
              <strong>{state.places.length}</strong> địa điểm
            </p>
            <ol className="results">
              {state.places.map((p, i) => (
                <li key={p.id} data-group={categoryGroup(p.category)}>
                  <Link to={`/places/${p.id}`} className="result">
                    <span className="result-thumb" aria-hidden="true">
                      {thumbSrc(p) ? (
                        <img
                          src={thumbSrc(p) ?? undefined}
                          alt=""
                          width={320}
                          height={240}
                          loading="lazy"
                        />
                      ) : (
                        <span className="result-placeholder">{p.name.charAt(0)}</span>
                      )}
                      <span className="result-index">{String(i + 1).padStart(2, "0")}</span>
                    </span>
                    <span className="result-body">
                      <span className="result-category">{categoryLabel(p.category)}</span>
                      <span className="result-name">{p.name}</span>
                      <span className="result-meta">
                        {p.district}
                        <PriceLevel level={p.priceLevel} />
                      </span>
                      {!p.candidate && (
                        <span className="badge">Chỉ để tham khảo, không đưa vào lịch trình</span>
                      )}
                    </span>
                    <span className="result-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </>
  );
}
