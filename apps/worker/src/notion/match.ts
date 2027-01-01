/** 公司名比对前先去掉空白和常见公司后缀，避免“示例科技”和“示例科技有限公司”被当成两家。 */

const SUFFIXES = ["股份有限公司", "有限责任公司", "有限公司", "集团", "公司"];

export function normalizeCompanyName(value: string): string {
  let text = value.trim().toLowerCase().replace(/\s+/g, "");
  for (const suffix of SUFFIXES) {
    if (text.endsWith(suffix) && text.length > suffix.length) {
      text = text.slice(0, -suffix.length);
    }
  }
  return text;
}

export function companyMatchKind(left: string, right: string): "exact" | "similar" | null {
  const a = normalizeCompanyName(left);
  const b = normalizeCompanyName(right);
  if (!a || !b) return null;
  if (a === b) return "exact";
  if (a.includes(b) || b.includes(a)) return "similar";
  return null;
}
