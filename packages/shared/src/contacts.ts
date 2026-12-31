export type ResumeContacts = {
  name?: string;
  phone?: string;
  email?: string;
  city?: string;
  links?: string[];
};

const PHONE_RE = /(?:\+?86[-\s]?)?1[3-9]\d{9}/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINK_RE = /https?:\/\/[^\s]+/gi;
const CITY_RE = /(?:城市|现居|所在地)[:：\s]*([^\s，,。]{2,12})/;
const NAME_LINE_RE = /^[\u4e00-\u9fff]{2,4}$|^[A-Za-z][A-Za-z\s.'-]{1,40}$/;
const HEADING_RE = /简历|resume|curriculum|个人资料|基本信息/i;

/** 导入时先把联系方式从正文里拆出来，后面送给模型的只剩职业内容。 */
export function splitResumeContacts(text: string): { contacts: ResumeContacts; bodyForModel: string } {
  const contacts: ResumeContacts = {};
  const phones = text.match(PHONE_RE) ?? [];
  const emails = text.match(EMAIL_RE) ?? [];
  const links = text.match(LINK_RE) ?? [];
  if (phones[0]) contacts.phone = phones[0].replace(/^\+?86[-\s]?/, "");
  if (emails[0]) contacts.email = emails[0];
  if (links.length > 0) contacts.links = [...new Set(links)];
  const city = text.match(CITY_RE)?.[1];
  if (city) contacts.city = city;

  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine && NAME_LINE_RE.test(firstLine) && !HEADING_RE.test(firstLine)) {
    contacts.name = firstLine;
  }

  let bodyForModel = text;
  for (const phone of phones) bodyForModel = bodyForModel.split(phone).join("[电话已隐藏]");
  for (const email of emails) bodyForModel = bodyForModel.split(email).join("[邮箱已隐藏]");
  return { contacts, bodyForModel };
}

/** 姓名和联系方式以用户校对结果为准，模型返回值不能覆盖。 */
export function mergeResumeBasics(
  modelBasics: ResumeContacts,
  proofread: ResumeContacts,
): ResumeContacts {
  const merged: ResumeContacts = {
    name: proofread.name?.trim() || modelBasics.name || "",
  };
  const phone = proofread.phone?.trim();
  const email = proofread.email?.trim();
  const city = proofread.city?.trim() || modelBasics.city;
  const links = proofread.links?.length ? proofread.links : modelBasics.links;
  if (phone) merged.phone = phone;
  if (email) merged.email = email;
  if (city) merged.city = city;
  if (links?.length) merged.links = links;
  return merged;
}
