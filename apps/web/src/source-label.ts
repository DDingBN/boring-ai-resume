/** 岗位来源入库值转成列表和详情共用的中文文案。 */
export function sourceLabel(source: string | null | undefined) {
  if (!source || source === "manual") return "手动粘贴";
  return source;
}
