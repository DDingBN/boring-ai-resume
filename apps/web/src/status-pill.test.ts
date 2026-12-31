import { describe, expect, it } from "vitest";
import { JOB_PROGRESS_STATUSES } from "@boring-ai-resume/shared";
import { statusPillClass } from "./status-pill";

describe("statusPillClass", () => {
  it("maps the seven job statuses onto the prototype color classes", () => {
    expect(statusPillClass("pending_analysis")).toBe("p-todo");
    expect(statusPillClass("analysis_stale")).toBe("p-stale");
    expect(statusPillClass("analyzed")).toBe("p-ready");
    expect(statusPillClass("reviewing")).toBe("p-review");
    expect(statusPillClass("ready_to_export")).toBe("p-ready");
    expect(statusPillClass("exported")).toBe("p-export");
    expect(statusPillClass("applied")).toBe("p-applied");
  });

  it("covers every derived progress status", () => {
    for (const status of JOB_PROGRESS_STATUSES) {
      expect(statusPillClass(status)).toMatch(/^p-/);
    }
  });
});
