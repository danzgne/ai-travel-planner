import type { CSSProperties } from "react";
import { INTEREST_LABELS } from "../labels.ts";

type Hue = "culture" | "food" | "nature" | "fun";

// The drawing on each stamp (24 x 24, lines only), in the order of the page: like next to like.
const STAMPS: Record<string, [Hue, string]> = {
  history: [
    "culture",
    "M6 3h12M6 21h12M7 3c0 5 3 6 5 9-2 3-5 4-5 9M17 3c0 5-3 6-5 9 2 3 5 4 5 9M10 18h4",
  ],
  culture: [
    "culture",
    "M5 4c4 1.5 10 1.5 14 0v7c0 5-3 8-7 9.5C8 19 5 16 5 11zM8 9.5c1-.8 2-.8 3 0M13 9.5c1-.8 2-.8 3 0M9 14c2 1.8 4 1.8 6 0",
  ],
  architecture: ["culture", "M3 9l9-6 9 6zM5 9v9M9.7 9v9M14.3 9v9M19 9v9M4 18h16M3 21h18"],
  art: [
    "culture",
    "M12 3a9 9 0 1 0 0 18c1.7 0 2-1.3 1.3-2.4-.8-1.4 0-2.6 1.6-2.6H17a4 4 0 0 0 4-4c0-5-4-9-9-9zM8 8.5h.01M12.5 7h.01M16.5 9.5h.01M7 13h.01",
  ],
  religion: [
    "culture",
    "M12 2v3M8 8c2 0 3-1 4-3 1 2 2 3 4 3zM4 14c3 0 4-3 4-6h8c0 3 1 6 4 6zM6 14v7M18 14v7M10 21v-4h4v4M3 21h18",
  ],
  food: [
    "food",
    "M3 11h18c0 5-3 8-6 9H9c-3-1-6-4-6-9zM12 11l6-8M15 11l6-6M7 7c-1-1 1-2 0-4M10 7c-1-1 1-2 0-4",
  ],
  street_food: [
    "food",
    "M3 9h18l-2-5H5zM5 9v8h14V9M5 13h14M8 20.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16 20.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  ],
  cafe: [
    "food",
    "M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 11h1.5a2.5 2.5 0 0 1 0 5H17M8 7c-1-1 1-2 0-4M12.5 7c-1-1 1-2 0-4",
  ],
  nature: [
    "nature",
    "M12 21v-9M12 16c-5 0-8-3-8-9 5 0 8 3 8 9zM12 13c0-5 3-8 8-9 0 6-3 9-8 9zM7 21h10",
  ],
  view: ["nature", "M2 19l7-11 4 6 2.5-3.5L22 19zM17.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  photography: ["nature", "M3 8h4l2-3h6l2 3h4v11H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  local_life: [
    "fun",
    "M12 4L2 16h20zM12 4c-2 4-3 8-3 12M12 4c2 4 3 8 3 12M7 16c0 3 2 5 5 5s5-2 5-5",
  ],
  family: [
    "fun",
    "M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM16.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 15a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM3 20v-4a4 4 0 0 1 5-4M21 20v-4a4 4 0 0 0-5-4M9 20c0-4 6-4 6 0",
  ],
  entertainment: [
    "fun",
    "M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3zM9 7v2M9 11v2M9 15v2M13 10h4M13 14h4",
  ],
  music: [
    "fun",
    "M9 18V5l11-2v13M9 9l11-2M6.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  ],
  nightlife: ["fun", "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5zM17 3v4M15 5h4M21 8.5v2"],
  shopping: ["fun", "M5 8h14l1 13H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4"],
};

export const INTERESTS = Object.keys(STAMPS);

/** The drawing of an interest, in the colour of its kind. */
export function InterestIcon({ code }: { code: string }) {
  const [hue, lines] = STAMPS[code] ?? ["culture", ""];
  return (
    <svg
      className="interest-icon"
      viewBox="0 0 24 24"
      style={{ "--hue": `var(--g-${hue})` } as CSSProperties}
      aria-hidden="true"
    >
      <path d={lines} />
    </svg>
  );
}

interface Props {
  code: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}

/** A checkbox as a stamp: an empty slot until it is picked, then a printed and cancelled stamp. */
export function InterestStamp({ code, on, disabled, onToggle }: Props) {
  const [hue, lines] = STAMPS[code] ?? ["culture", ""];
  return (
    <label className="visa" style={{ "--hue": `var(--g-${hue})` } as CSSProperties}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} />
      <span className={on ? "visa-art stamp" : "visa-art"}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={lines} />
        </svg>
      </span>
      {INTEREST_LABELS[code]}
    </label>
  );
}
