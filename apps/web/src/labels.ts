// Vietnamese labels for the codes the API returns. Category labels match `category_vi` in data/places.json.
export const CATEGORY_LABELS: Record<string, string> = {
  museum: "Bảo tàng",
  landmark: "Địa danh & công trình",
  religious_site: "Chùa, nhà thờ, đền",
  art_culture: "Nghệ thuật, workshop & show",
  park_nature: "Công viên & thiên nhiên",
  entertainment: "Vui chơi giải trí",
  shopping_mall: "Trung tâm thương mại",
  nightlife: "Bar & về đêm",
  market: "Chợ",
  street_food: "Ăn vặt & quán bình dân",
  restaurant: "Nhà hàng",
  cafe: "Cà phê & trà",
};

const CATEGORY_GROUPS: Record<string, string> = {
  museum: "culture",
  landmark: "culture",
  religious_site: "culture",
  art_culture: "culture",
  park_nature: "nature",
  entertainment: "fun",
  shopping_mall: "fun",
  nightlife: "fun",
  market: "food",
  street_food: "food",
  restaurant: "food",
  cafe: "food",
};

export const categoryLabel = (code: string) => CATEGORY_LABELS[code] ?? code;
export const categoryGroup = (code: string) => CATEGORY_GROUPS[code] ?? "culture";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const DAY_LABELS: Record<string, string> = {
  mon: "Thứ 2",
  tue: "Thứ 3",
  wed: "Thứ 4",
  thu: "Thứ 5",
  fri: "Thứ 6",
  sat: "Thứ 7",
  sun: "Chủ nhật",
};

export const PRICE_LABELS = ["", "Rẻ", "Vừa phải", "Khá cao", "Cao cấp"];

export const KIND_LABELS: Record<string, string> = {
  food: "Món ăn",
  drink: "Đồ uống",
  ticket: "Vé",
  service: "Dịch vụ",
};

export const REPORT_LABELS: Record<string, string> = {
  closed: "Đóng cửa",
  "wrong-price": "Sai giá",
  "too-far": "Quá xa",
  "not-a-fit": "Không hợp",
};

// The 17 interest words the places data carries.
export const INTEREST_LABELS: Record<string, string> = {
  architecture: "Kiến trúc",
  art: "Nghệ thuật",
  cafe: "Cà phê",
  culture: "Văn hoá",
  entertainment: "Giải trí",
  family: "Gia đình",
  food: "Ẩm thực",
  history: "Lịch sử",
  local_life: "Đời sống địa phương",
  music: "Âm nhạc",
  nature: "Thiên nhiên",
  nightlife: "Về đêm",
  photography: "Chụp ảnh",
  religion: "Tôn giáo",
  shopping: "Mua sắm",
  street_food: "Ăn vặt đường phố",
  view: "Ngắm cảnh",
};

// The budget as the server reads it: a whole number of dong, 0 to 1,000,000,000.
export const MAX_VND = 1_000_000_000;
export const isVndInput = (raw: string) => {
  const n = Number(raw);
  return raw.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= MAX_VND;
};

const vndFmt = new Intl.NumberFormat("vi-VN");
export const formatVnd = (n: number) => `${vndFmt.format(n)} ₫`;

/** Micro-dollars as "$0,0009", with the decimal comma the rest of the page uses. */
export const formatUsd = (micro: number, digits = 4) =>
  `$${(micro / 1_000_000).toLocaleString("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;

const dateTimeFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** "15:27 31/12/2026" in Ho Chi Minh City. An empty or damaged timestamp gives "". */
export const formatDateTime = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : dateTimeFmt.format(date);
};

const WEEKDAY_KEYS: Record<string, string> = {
  Sun: "sun",
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
};
const hcmClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The weekday key ("mon" ... "sun") and "HH:MM" now in Ho Chi Minh City, the clock the API uses. */
export function hcmNow(date: Date = new Date()): { day: string; time: string } {
  const parts = hcmClock.formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    day: WEEKDAY_KEYS[part("weekday")] ?? "mon",
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** Lowercase text without Vietnamese diacritics, so "bảo" and "bao" match, and "đ" becomes "d". */
export const foldVi = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
