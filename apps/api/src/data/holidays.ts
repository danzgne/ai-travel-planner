/** Public holidays of Vietnam, without the make-up days off that follow a weekend. */
export const HOLIDAYS: readonly { date: string; name: string }[] = [
  { date: "2027-01-01", name: "Tết Dương lịch" },
  { date: "2027-02-04", name: "Tết Nguyên đán" },
  { date: "2027-02-05", name: "Tết Nguyên đán" },
  { date: "2027-02-06", name: "Tết Nguyên đán" },
  { date: "2027-02-07", name: "Tết Nguyên đán" },
  { date: "2027-02-08", name: "Tết Nguyên đán" },
  { date: "2027-04-16", name: "Giỗ Tổ Hùng Vương" },
  { date: "2027-04-30", name: "Ngày Giải phóng miền Nam" },
  { date: "2027-05-01", name: "Ngày Quốc tế Lao động" },
  { date: "2027-09-02", name: "Quốc khánh" },
  { date: "2027-09-03", name: "Quốc khánh" },
];

const names = new Map(HOLIDAYS.map(({ date, name }) => [date, name]));
export const holidayName = (date: string) => names.get(date);

const HOLIDAY = /ngày lễ|dịp lễ|lễ,? tết|dịp tết|mùng 1/i;
const MAY_CHANGE = /thay đổi|có thể khác|đổi giờ|theo mùa|nghỉ mùng/i;

/** True when the checked note on a place's hours says they may differ on a holiday. */
export const holidayHoursUnsure = (hoursNote: string | null) =>
  (hoursNote ?? "").split(/[.;]\s/).some((part) => HOLIDAY.test(part) && MAY_CHANGE.test(part));
