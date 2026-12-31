import { describe, expect, it } from "vitest";
import {
  countDraftSuggestions,
  deriveJobProgressStatus,
  jobProgressLabel,
  jobProgressStep,
  shouldShowOnboarding,
} from "./job-progress";

describe("job progress derivation", () => {
  it("prefers applied over later drafts and versions", () => {
    expect(
      deriveJobProgressStatus({
        hasApplication: true,
        latestVersionNo: 2,
        hasDraft: true,
        pendingSuggestionCount: 3,
        hasAnalysis: true,
        analysisStale: false,
      }),
    ).toBe("applied");
  });

  it("shows exported when a snapshot exists and the job is not applied", () => {
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: 2,
        hasDraft: true,
        pendingSuggestionCount: 1,
        hasAnalysis: true,
        analysisStale: true,
      }),
    ).toBe("exported");
  });

  it("splits reviewing and ready_to_export by pending suggestion count", () => {
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: null,
        hasDraft: true,
        pendingSuggestionCount: 2,
        hasAnalysis: true,
        analysisStale: false,
      }),
    ).toBe("reviewing");
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: null,
        hasDraft: true,
        pendingSuggestionCount: 0,
        hasAnalysis: true,
        analysisStale: false,
      }),
    ).toBe("ready_to_export");
  });

  it("marks analysis stale only when no further step has started", () => {
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: null,
        hasDraft: false,
        pendingSuggestionCount: 0,
        hasAnalysis: true,
        analysisStale: true,
      }),
    ).toBe("analysis_stale");
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: null,
        hasDraft: false,
        pendingSuggestionCount: 0,
        hasAnalysis: true,
        analysisStale: false,
      }),
    ).toBe("analyzed");
    expect(
      deriveJobProgressStatus({
        hasApplication: false,
        latestVersionNo: null,
        hasDraft: false,
        pendingSuggestionCount: 0,
        hasAnalysis: false,
        analysisStale: false,
      }),
    ).toBe("pending_analysis");
  });

  it("counts missing or pending decisions and ignores accepted ones", () => {
    const suggestions = [{ id: "s1" }, { id: "s2" }, { id: "s3" }];
    expect(countDraftSuggestions(null, null)).toEqual({ pendingSuggestionCount: 0, suggestionCount: 0 });
    expect(countDraftSuggestions(suggestions, {})).toEqual({ pendingSuggestionCount: 3, suggestionCount: 3 });
    expect(
      countDraftSuggestions(suggestions, {
        s1: { state: "accepted" },
        s2: { state: "pending" },
        s3: { state: "edited" },
      }),
    ).toEqual({ pendingSuggestionCount: 1, suggestionCount: 3 });
  });

  it("puts version numbers on exported and applied labels", () => {
    expect(jobProgressLabel("exported", { latestVersionNo: 2, applicationVersionNo: null })).toBe("已导出 · V2");
    expect(jobProgressLabel("applied", { latestVersionNo: 2, applicationVersionNo: 1 })).toBe("已投递 · V1");
    expect(jobProgressLabel("reviewing", { latestVersionNo: null, applicationVersionNo: null })).toBe("审核中");
  });

  it("maps the five-step bar from the derived status", () => {
    expect(jobProgressStep("pending_analysis")).toBe(1);
    expect(jobProgressStep("analysis_stale")).toBe(1);
    expect(jobProgressStep("analyzed")).toBe(2);
    expect(jobProgressStep("reviewing")).toBe(3);
    expect(jobProgressStep("ready_to_export")).toBe(3);
    expect(jobProgressStep("exported")).toBe(4);
    expect(jobProgressStep("applied")).toBe(5);
  });

  it("hides onboarding only after a master resume and a fresh analyzed job both exist", () => {
    expect(shouldShowOnboarding(0, [])).toBe(true);
    expect(shouldShowOnboarding(1, [{ analysis: { duties: [] }, analysisStale: false }])).toBe(false);
    expect(shouldShowOnboarding(1, [{ analysis: { duties: [] }, analysisStale: true }])).toBe(true);
    expect(shouldShowOnboarding(0, [{ analysis: { duties: [] }, analysisStale: false }])).toBe(true);
    expect(shouldShowOnboarding(1, [{ analysis: null, analysisStale: false }])).toBe(true);
  });
});
