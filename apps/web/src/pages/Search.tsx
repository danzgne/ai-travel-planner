import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ApiError, api } from "../api.ts";

interface PlaceSummary {
  id: string;
  name: string;
  category: string;
  district: string;
  priceLevel: number;
  candidate: boolean;
}

const CATEGORIES = [
  "museum",
  "landmark",
  "religious_site",
  "park_nature",
  "entertainment",
  "art_culture",
  "shopping_mall",
  "market",
  "street_food",
  "restaurant",
  "cafe",
  "nightlife",
];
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
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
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
        const message = e instanceof ApiError ? e.title : "Could not reach the server";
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
      <h2>Search places</h2>
      {/* key remounts the uncontrolled form when the URL changes (back/forward) */}
      <form key={query} onSubmit={onSubmit} className="filters">
        <label>
          Type
          <select name="type" defaultValue={get("type")}>
            <option value="">Any</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          District
          <select name="district" defaultValue={get("district")}>
            <option value="">Any</option>
            {DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          Setting
          <select name="setting" defaultValue={get("setting")}>
            <option value="">Any</option>
            <option value="indoor">Indoor</option>
            <option value="outdoor">Outdoor</option>
          </select>
        </label>
        <label>
          Day
          <select name="day" defaultValue={get("day")}>
            <option value="">Any</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          Time
          <input type="time" name="time" defaultValue={get("time")} />
        </label>
        <label>
          Price level
          <select name="priceLevel" defaultValue={get("priceLevel")}>
            <option value="">Any</option>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Search</button>
      </form>

      <section aria-live="polite" aria-label="Results">
        {state.kind === "loading" && <p>Loading…</p>}
        {state.kind === "error" && <p role="alert">{state.message}</p>}
        {state.kind === "ok" && state.places.length === 0 && <p>No places match.</p>}
        {state.kind === "ok" && state.places.length > 0 && (
          <ul className="results">
            {state.places.map((p) => (
              <li key={p.id}>
                <Link to={`/places/${p.id}`}>{p.name}</Link>
                <span>
                  {p.category} · {p.district} · price level {p.priceLevel}
                </span>
                {!p.candidate && <em> Not a candidate: cannot be planned.</em>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
