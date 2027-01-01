import { useId } from "react";
import { imageSrc } from "../images.ts";
import { categoryGroup } from "../labels.ts";
import type { PlaceSummary } from "../places.ts";

const fmt = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

/** A round Saigon postmark. Decoration: the page also says the date in text where it matters. */
export function Postmark({ date = new Date() }: { date?: Date }) {
  const arc = useId();
  return (
    <svg className="postmark" viewBox="0 0 150 90" aria-hidden="true">
      <path id={arc} d="M 14 45 a 31 31 0 0 1 62 0" />
      <circle cx="45" cy="45" r="42" />
      <circle cx="45" cy="45" r="26" />
      <path d="M 88 28 q 8 -7 16 0 t 16 0 t 16 0 M 90 40 q 8 -7 16 0 t 16 0 t 16 0 M 90 52 q 8 -7 16 0 t 16 0 t 16 0 M 88 64 q 8 -7 16 0 t 16 0 t 16 0" />
      <text>
        <textPath href={`#${arc}`} startOffset="50%">
          SÀI GÒN
        </textPath>
      </text>
      <text x="45" y="48">
        {fmt.format(date)}
      </text>
    </svg>
  );
}

/** The picture of a stamp: the place's photo, or its first letter when there is no photo. */
export function StampArt({ place, width }: { place: PlaceSummary | undefined; width: number }) {
  const src = place?.image ? imageSrc(place.image.page, width) : null;
  if (src) return <img src={src} alt="" loading="lazy" />;
  return (
    <span
      className="stamp-letter"
      style={{ background: `var(--g-${categoryGroup(place?.category ?? "")})` }}
      aria-hidden="true"
    >
      {place?.name.charAt(0) ?? "?"}
    </span>
  );
}

/** A person's initial in a circle. */
export function Seal({ name }: { name: string }) {
  return (
    <span className="seal" aria-hidden="true">
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
