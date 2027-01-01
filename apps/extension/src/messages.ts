import type { HandoffIntent, HandoffJobPayload } from "@boring-ai-resume/shared";
import type { JobExtractResult } from "@boring-ai-resume/shared/boss-extract";

export type ExtractPageResponse =
  | { ok: true; result: JobExtractResult }
  | { ok: false; message: string };

export type SaveJobRequest = {
  type: "SAVE_JOB";
  intent: HandoffIntent;
  job: HandoffJobPayload;
};

export type SaveJobResponse =
  | {
      ok: true;
      jobId: string;
      duplicate: boolean;
      jdChanged: boolean;
      similarCount: number;
      analyzed: boolean;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

export type HandoffPeekRequest = { type: "HANDOFF_PEEK"; id: string };
export type HandoffAckRequest = { type: "HANDOFF_ACK"; id: string };
