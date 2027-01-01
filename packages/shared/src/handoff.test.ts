import { describe, expect, it } from "vitest";
import {
  HANDOFF_TTL_MS,
  createHandoffRecord,
  readHandoffIdFromHash,
  takeHandoffRecord,
} from "./handoff";

const job = {
  company: "示例科技",
  title: "Vue 前端",
  jdText: "负责 Vue3 页面开发，了解 SSE。",
  source: "BOSS 直聘",
  sourceUrl: "https://www.zhipin.com/job_detail/demoVue001.html",
  sourceJobId: "demoVue001",
};

describe("T018 one-time job handoff", () => {
  it("puts only a random id in the hash, never the JD text", () => {
    const record = createHandoffRecord("save", job, 1_000, "handoff_abc");
    expect(readHandoffIdFromHash("#import=handoff_abc")).toBe("handoff_abc");
    expect(readHandoffIdFromHash("#import=handoff_abc&jd=secret")).toBeNull();
    expect(`#import=${record.id}`).not.toContain("Vue3");
    expect(record.expiresAt).toBe(1_000 + HANDOFF_TTL_MS);
  });

  it("lets the workbench take a fresh payload once", () => {
    const record = createHandoffRecord("analyze", job, 5_000, "once");
    const first = takeHandoffRecord(record, 5_100);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.record.intent).toBe("analyze");
    const second = takeHandoffRecord(first.record, 5_200);
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.reason).toBe("replayed");
  });

  it("rejects expired or missing handoff records", () => {
    const record = createHandoffRecord("save", job, 1_000, "old");
    const expired = takeHandoffRecord(record, 1_000 + HANDOFF_TTL_MS);
    expect(expired.ok).toBe(false);
    if (expired.ok) return;
    expect(expired.reason).toBe("expired");
    const missing = takeHandoffRecord(null, 1_000);
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.reason).toBe("missing");
  });
});
