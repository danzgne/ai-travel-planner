import { PRICE_LABELS } from "../labels.ts";

interface PriceLevelProps {
  level: number;
}

export function PriceLevel({ level }: PriceLevelProps) {
  return (
    <span className="price" title={PRICE_LABELS[level]}>
      <span className="visually-hidden">Mức giá {level} trên 4</span>
      <span aria-hidden="true">
        <span className="price-on">{"₫".repeat(level)}</span>
        <span className="price-off">{"₫".repeat(Math.max(0, 4 - level))}</span>
      </span>
    </span>
  );
}
