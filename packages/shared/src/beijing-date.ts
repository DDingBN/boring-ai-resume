/** 投递日期按北京时间自然日计算，不用 UTC 日期直接截断。 */
export function beijingToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function isBeijingDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}
