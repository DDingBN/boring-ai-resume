export type DiffPart = { type: "same" | "add" | "del"; text: string };

function pushPart(parts: DiffPart[], type: DiffPart["type"], text: string) {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.type === type) {
    last.text += text;
    return;
  }
  parts.push({ type, text });
}

/** 按字符做一次对照，保证原文和改写各只出现一遍。 */
export function diffParts(before: string, after: string): DiffPart[] {
  const left = Array.from(before);
  const right = Array.from(after);
  const rows = left.length;
  const cols = right.length;
  const lengths = Array.from({ length: rows + 1 }, () => Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      lengths[i]![j] = left[i] === right[j]
        ? (lengths[i + 1]![j + 1] ?? 0) + 1
        : Math.max(lengths[i + 1]![j] ?? 0, lengths[i]![j + 1] ?? 0);
    }
  }

  const parts: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (left[i] === right[j]) {
      pushPart(parts, "same", left[i] ?? "");
      i += 1;
      j += 1;
    } else if ((lengths[i + 1]![j] ?? 0) >= (lengths[i]![j + 1] ?? 0)) {
      pushPart(parts, "del", left[i] ?? "");
      i += 1;
    } else {
      pushPart(parts, "add", right[j] ?? "");
      j += 1;
    }
  }
  while (i < rows) {
    pushPart(parts, "del", left[i] ?? "");
    i += 1;
  }
  while (j < cols) {
    pushPart(parts, "add", right[j] ?? "");
    j += 1;
  }
  return parts;
}
