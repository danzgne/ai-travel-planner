import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, messageOf } from "../api.ts";
import { useUser } from "../auth.ts";
import { Postmark, StampArt } from "../components/Postal.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { imageSrc } from "../images.ts";
import {
  CATEGORY_LABELS,
  DAYS,
  DAY_LABELS,
  PRICE_LABELS,
  categoryGroup,
  categoryLabel,
  foldVi,
  hcmNow,
} from "../labels.ts";
import { usePlaces, type PlaceSummary } from "../places.ts";
import { PriceLevel } from "./PriceLevel.tsx";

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
const PAGE = 24;
// Filter fields the API understands. "q" (name search) stays in the URL and is filtered in the browser.
const API_FIELDS = ["type", "district", "setting", "day", "time", "priceLevel"] as const;
type Field = (typeof API_FIELDS)[number];
type Values = Record<Field, string>;

// A hand-typed price level must be 1 to 4; anything else is ignored, not sent.
const priceOf = (raw: string | null): string => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 4 ? String(n) : "";
};

const valuesOf = (params: URLSearchParams): Values => ({
  type: params.get("type") ?? "",
  district: params.get("district") ?? "",
  setting: params.get("setting") ?? "",
  day: params.get("day") ?? "",
  time: params.get("time") ?? "",
  priceLevel: priceOf(params.get("priceLevel")),
});

// Only the filter fields, so typing a name never sends a request. The API takes a time only with a day.
function apiSearch(params: URLSearchParams): string {
  const next = new URLSearchParams();
  for (const f of API_FIELDS) {
    const v = f === "priceLevel" ? priceOf(params.get(f)) : (params.get(f) ?? "");
    if (v) next.set(f, v);
  }
  if (!next.has("day")) next.delete("time");
  return next.toString();
}

// "Xem thêm" keeps the shown count in history state, so Back returns to the same place.
function shownFrom(state: unknown): number {
  const count = (state as { count?: unknown } | null)?.count;
  return typeof count === "number" ? count : PAGE;
}

function chipsOf(params: URLSearchParams): { key: string; label: string }[] {
  const chips: { key: string; label: string }[] = [];
  const type = params.get("type");
  if (type) chips.push({ key: "type", label: CATEGORY_LABELS[type] ?? type });
  const district = params.get("district");
  if (district) chips.push({ key: "district", label: district });
  const setting = params.get("setting");
  if (setting) {
    chips.push({ key: "setting", label: setting === "indoor" ? "Trong nhà" : "Ngoài trời" });
  }
  // Day and time are one filter: a chip only when both are set, and it removes both.
  const day = params.get("day");
  const time = params.get("time");
  if (day && time) chips.push({ key: "daytime", label: `${DAY_LABELS[day] ?? day} lúc ${time}` });
  const price = Number(priceOf(params.get("priceLevel")));
  if (price)
    chips.push({ key: "priceLevel", label: `${"₫".repeat(price)} · ${PRICE_LABELS[price]}` });
  const q = params.get("q");
  if (q) chips.push({ key: "q", label: `Tên: ${q}` });
  return chips;
}

type State =
  { kind: "loading" } | { kind: "ok"; places: PlaceSummary[] } | { kind: "error"; message: string };

interface FilterFormProps {
  initial: Values;
  onApply: (values: Values) => void;
  onOpenNow: (values: Values) => void;
  children: ReactNode; // the name search, first in the form
}

// Mounted with a key on the API query, so it starts again from the URL after every change.
function FilterForm({ initial, onApply, onOpenNow, children }: FilterFormProps) {
  const [v, setV] = useState<Values>(initial);
  const [open, setOpen] = useState(false); // phones and tablets only: the CSS always shows the fields on desktop
  const update = (field: Field, value: string) => setV((cur) => ({ ...cur, [field]: value }));

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    onApply(v);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="filters"
      data-open={open || undefined}
      aria-label="Bộ lọc địa điểm"
    >
      {children}
      <button
        type="button"
        className="btn-ghost-solid filters-toggle"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Thu gọn bộ lọc" : "Bộ lọc"}
      </button>
      <label className="field">
        <span>Loại hình</span>
        <select value={v.type} onChange={(e) => update("type", e.target.value)}>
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
        <select value={v.district} onChange={(e) => update("district", e.target.value)}>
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
        <select value={v.setting} onChange={(e) => update("setting", e.target.value)}>
          <option value="">Tất cả</option>
          <option value="indoor">Trong nhà</option>
          <option value="outdoor">Ngoài trời</option>
        </select>
      </label>
      <label className="field">
        <span>Mức giá</span>
        <select value={v.priceLevel} onChange={(e) => update("priceLevel", e.target.value)}>
          <option value="">Tất cả</option>
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {"₫".repeat(n)} · {PRICE_LABELS[n]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="time-fieldset">
        <legend className="visually-hidden">Mở cửa vào lúc</legend>
        <label className="field">
          <span>Mở cửa ngày</span>
          <select value={v.day} onChange={(e) => update("day", e.target.value)}>
            <option value="">Bất kỳ</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {DAY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Vào lúc</span>
          <input type="time" value={v.time} onChange={(e) => update("time", e.target.value)} />
        </label>
      </fieldset>
      <div className="filter-actions">
        <button type="submit" className="btn-ghost-solid">
          Tìm địa điểm
        </button>
        <button type="button" className="btn-link" onClick={() => onOpenNow(v)}>
          Đang mở cửa
        </button>
      </div>
      {v.day && !v.time && <p className="field-hint">Chọn thêm giờ để lọc theo giờ mở cửa.</p>}
    </form>
  );
}

/** One place of each kind to look at, and a different four every day (Ho Chi Minh City time). */
function DailyStamps() {
  const { places } = usePlaces();
  const day = Math.floor((Date.now() + 7 * 3_600_000) / 86_400_000);
  const picks = ["culture", "food", "nature", "fun"].flatMap((group) => {
    const pool = places.filter(
      (p) =>
        p.candidate && p.image && imageSrc(p.image.page, 1) && categoryGroup(p.category) === group,
    );
    const pick = pool[day % pool.length];
    return pick ? [pick] : [];
  });
  return (
    <nav className="daily" aria-label="Gợi ý hôm nay">
      {picks.map((p) => (
        <Link key={p.id} to={`/places/${p.id}`}>
          <span className="stamp">
            <StampArt place={p} width={330} />
            <strong>{p.name}</strong>
          </span>
        </Link>
      ))}
      {picks.length > 0 && <Postmark />}
    </nav>
  );
}

export function Search() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<{ query: string; text: string } | null>(null);
  const query = apiSearch(params);
  const name = params.get("q") ?? "";
  // The name box keeps its own text while typing (so the caret and IME composition are not reset);
  // the URL follows it, and a change of the URL itself (Back, clear, a chip) puts the text back.
  const [nameText, setNameText] = useState(name);
  useEffect(() => {
    setNameText(name);
  }, [name]);
  const shown = shownFrom(location.state);

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    api<{ places: PlaceSummary[] }>(`/places?${query}`)
      .then((r) => {
        if (current) setState({ kind: "ok", places: r.places });
      })
      .catch((e: unknown) => {
        if (current) setState({ kind: "error", message: messageOf(e) });
      });
    return () => {
      current = false;
    };
  }, [query, attempt]);

  // Writing a new URL is a new list: it starts from the first page (no history state).
  function go(next: URLSearchParams, replace = false) {
    const search = next.toString();
    void navigate({ pathname: location.pathname, search: search ? `?${search}` : "" }, { replace });
  }

  function applyFilters(values: Values) {
    const v = { ...values };
    let text = "";
    if (v.time && !v.day) {
      const now = hcmNow();
      v.day = now.day;
      text = `Đã chọn ngày hôm nay (${DAY_LABELS[now.day] ?? now.day}) cho giờ bạn nhập.`;
    }
    const next = new URLSearchParams();
    for (const f of API_FIELDS) {
      if (v[f]) next.set(f, v[f]);
    }
    if (name) next.set("q", name);
    setNotice(text ? { query: apiSearch(next), text } : null);
    go(next);
  }

  function openNow(values: Values) {
    const now = hcmNow();
    applyFilters({ ...values, day: now.day, time: now.time });
  }

  function onName(value: string) {
    setNameText(value);
    const next = new URLSearchParams(params);
    if (value) next.set("q", value);
    else next.delete("q");
    go(next, true);
  }

  function removeChip(key: string) {
    const next = new URLSearchParams(params);
    if (key === "daytime") {
      next.delete("day");
      next.delete("time");
    } else {
      next.delete(key);
    }
    go(next);
  }

  const needle = foldVi(name.trim());
  const matches =
    state.kind === "ok" ? state.places.filter((p) => foldVi(p.name).includes(needle)) : [];
  const visible = matches.slice(0, shown);
  const chips = chipsOf(params);

  return (
    <>
      <title>Tìm địa điểm · AI Travel Planner</title>
      <section className="hero" aria-labelledby="search-heading">
        <div>
          <p className="eyebrow">Sổ tay du lịch Sài Gòn</p>
          <h1 id="search-heading">
            Đi đâu ở Sài Gòn <em>hôm nay?</em>
          </h1>
          <p className="lede">
            Lọc theo loại hình, quận, giờ mở cửa và mức giá. Mỗi địa điểm có giờ mở cửa, thực đơn,
            ảnh và bản đồ.
          </p>
          <p className="hero-cta">
            {user ? (
              <Link to="/trips/new" className="btn-primary btn-link-block">
                Lập lịch trình cùng trợ lý
              </Link>
            ) : (
              <Link to="/sign-in" className="btn-primary btn-link-block">
                Đăng nhập để lập lịch trình cùng trợ lý
              </Link>
            )}
          </p>
        </div>
        <DailyStamps />
      </section>

      {/* key remounts the form when the filters change (URL, back/forward, chips) */}
      <FilterForm key={query} initial={valuesOf(params)} onApply={applyFilters} onOpenNow={openNow}>
        <label className="field name-search">
          <span>Tìm theo tên</span>
          <input
            type="search"
            value={nameText}
            onChange={(e) => onName(e.target.value)}
            placeholder="Ví dụ: chợ, bảo tàng"
            autoComplete="off"
          />
        </label>
      </FilterForm>

      {chips.length > 0 && (
        <div className="chips" aria-label="Bộ lọc đang dùng">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              className="chip"
              aria-label={`Bỏ lọc ${c.label}`}
              onClick={() => removeChip(c.key)}
            >
              {c.label} <span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" className="btn-link" onClick={() => go(new URLSearchParams())}>
            Xoá bộ lọc
          </button>
        </div>
      )}

      <section className="results-area" aria-label="Kết quả">
        {notice?.query === query && (
          <p className="notice" role="status">
            {notice.text}
          </p>
        )}
        {state.kind === "loading" && <Loading label="Đang tải địa điểm…" />}
        {state.kind === "error" && (
          <ErrorState message={state.message} onRetry={() => setAttempt((n) => n + 1)} />
        )}
        {state.kind === "ok" && matches.length === 0 && (
          <EmptyState title="Không có địa điểm nào khớp bộ lọc">
            <Link to="/">Xoá bộ lọc</Link>
          </EmptyState>
        )}
        {state.kind === "ok" && matches.length > 0 && (
          <>
            <p className="count" aria-live="polite">
              Đang hiển thị <strong>{visible.length}</strong>/{matches.length} địa điểm
            </p>
            <ol className="results">
              {visible.map((p) => (
                <li key={p.id} data-group={categoryGroup(p.category)}>
                  <Link to={`/places/${p.id}`} state={{ from: location.search }} className="result">
                    <span className="stamp">
                      <StampArt place={p} width={500} />
                      <span className="result-body">
                        <span className="result-category">{categoryLabel(p.category)}</span>
                        <span className="result-name">{p.name}</span>
                        <span className="result-meta">
                          {p.district}
                          <PriceLevel level={p.priceLevel} />
                        </span>
                        {!p.candidate && (
                          <span
                            className="badge"
                            title="Chỉ để tham khảo, không đưa vào lịch trình"
                          >
                            Không dùng cho lịch trình
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            {visible.length < matches.length && (
              <div className="more">
                <button
                  type="button"
                  className="btn-ghost-solid"
                  onClick={() =>
                    void navigate(
                      { pathname: location.pathname, search: location.search },
                      { replace: true, state: { count: shown + PAGE } },
                    )
                  }
                >
                  Xem thêm
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
