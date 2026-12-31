import { describe, expect, it } from "vitest";
import { createDeepSeekClient } from "../src/deepseek/client";
import { resumeSchema } from "@boring-ai-resume/shared";

const sampleResume = resumeSchema.parse({
  schemaVersion: 1,
  basics: { name: "" },
  summary: "参与订单模块开发",
  skills: [{ id: "s1", text: "Vue3" }],
  education: [],
  work: [],
  projects: [],
  pageTarget: 1,
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("T008 DeepSeek client contracts", () => {
  it("sends parse without phone or email and validates the resume JSON", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body ?? "") });
        return jsonResponse({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(sampleResume) } }],
        });
      },
    });

    const result = await client.parseResume({
      text: "张三\n电话 13800138000\n邮箱 zhangsan@example.test\n负责订单列表",
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.deepseek.com/chat/completions");
    expect(calls[0]?.body).not.toContain("13800138000");
    expect(calls[0]?.body).not.toContain("zhangsan@example.test");
    expect(calls[0]?.body).toContain("json");
  });

  it("keeps analyze, generate and tailor as separate tasks", async () => {
    const tasks: string[] = [];
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async (_url, init) => {
        const payload = JSON.parse(String(init?.body ?? "{}")) as { messages: Array<{ content: string }> };
        const system = payload.messages[0]?.content ?? "";
        if (system.includes("suggestions")) tasks.push("tailor");
        else if (system.includes("duties")) tasks.push("analyze");
        else tasks.push("generate");
        if (system.includes("duties")) {
          return jsonResponse({
            choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ duties: ["写页面"], required: ["Vue3"], preferred: [] }) } }],
          });
        }
        if (system.includes("suggestions")) {
          return jsonResponse({
            choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ suggestions: [] }) } }],
          });
        }
        return jsonResponse({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify(sampleResume) } }],
        });
      },
    });

    await client.analyzeJd({ jdText: "负责 Vue3 页面，了解 SSE。" });
    await client.generateResume({
      profileText: "示例科技 前端",
      projects: [{ id: "p1", name: "订单列表", markdown: "本人接入虚拟滚动" }],
      targetRole: "Vue 前端",
      pageTarget: 2,
    });
    await client.tailorResume({
      jdText: "负责 Vue3",
      resume: sampleResume,
      projects: [],
    });
    expect(tasks).toEqual(["analyze", "generate", "tailor"]);
  });

  it("maps timeout, empty, truncated and 429 without returning a usable draft", async () => {
    const timeoutClient = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      timeoutMs: 20,
      fetchImpl: (_url, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
        }),
    });
    const timedOut = await timeoutClient.parseResume({ text: "负责订单列表" });
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) expect(timedOut.status).toBe(504);

    const emptyClient = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () => jsonResponse({ choices: [{ finish_reason: "stop", message: { content: "   " } }] }),
    });
    const empty = await emptyClient.parseResume({ text: "负责订单列表" });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.status).toBe(502);

    const truncatedClient = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () =>
        jsonResponse({ choices: [{ finish_reason: "length", message: { content: "{\"schemaVersion\":1" } }] }),
    });
    const truncated = await truncatedClient.parseResume({ text: "负责订单列表" });
    expect(truncated.ok).toBe(false);
    if (!truncated.ok) expect(truncated.status).toBe(502);

    const limitedClient = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () => jsonResponse({ error: "rate" }, 429),
    });
    const limited = await limitedClient.parseResume({ text: "负责订单列表" });
    expect(limited.ok).toBe(false);
    if (!limited.ok) expect(limited.status).toBe(429);
  });

  it("refuses oversized parse input instead of silently truncating facts", async () => {
    const client = createDeepSeekClient({
      mode: "mock",
      model: "deepseek-chat",
    });
    const result = await client.parseResume({ text: "经历".repeat(40_000) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(422);
  });

  it("rejects oversized analyze and tailor input in mock mode too", async () => {
    const client = createDeepSeekClient({ mode: "mock", model: "deepseek-chat" });
    const huge = "岗位要求".repeat(20_000);
    const analyze = await client.analyzeJd({ jdText: huge });
    expect(analyze.ok).toBe(false);
    if (!analyze.ok) expect(analyze.status).toBe(422);
    const tailor = await client.tailorResume({ jdText: huge, resume: sampleResume, projects: [] });
    expect(tailor.ok).toBe(false);
    if (!tailor.ok) expect(tailor.status).toBe(422);
  });

  it("drops model-written phone and email from parse results", async () => {
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () =>
        jsonResponse({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  ...sampleResume,
                  basics: { name: "模型乱写", phone: "13900001111", email: "ai@example.test" },
                }),
              },
            },
          ],
        }),
    });
    const parsed = await client.parseResume({ text: "负责订单列表" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.basics.phone).toBeUndefined();
      expect(parsed.data.basics.email).toBeUndefined();
      expect(parsed.data.basics.name).toBe("");
    }
  });

  it("rejects tailor payloads that are not structured suggestions", async () => {
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () =>
        jsonResponse({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  suggestions: [{ invented: true, text: "性能提升 60%", ask: "你做过 SSE 吗？" }],
                  score: 99,
                }),
              },
            },
          ],
        }),
    });
    const result = await client.tailorResume({ jdText: "负责 Vue3", resume: sampleResume, projects: [] });
    expect(result.ok).toBe(false);
  });

  it("rejects parse output that invents a percentage missing from the source", async () => {
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async () =>
        jsonResponse({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  ...sampleResume,
                  summary: "独立研发虚拟滚动组件，性能提升 60%",
                }),
              },
            },
          ],
        }),
    });
    const result = await client.parseResume({ text: "参与订单模块开发，未参与底层组件" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(502);
  });

  it("does not send phone or email when tailoring", async () => {
    const calls: string[] = [];
    const client = createDeepSeekClient({
      mode: "live",
      apiKey: "test-key-not-real",
      model: "deepseek-chat",
      fetchImpl: async (_url, init) => {
        calls.push(String(init?.body ?? ""));
        return jsonResponse({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ suggestions: [] }) } }],
        });
      },
    });
    await client.tailorResume({
      jdText: "负责 Vue3",
      resume: {
        ...sampleResume,
        basics: { name: "张三", phone: "13800138000", email: "zhangsan@example.test" },
      },
      projects: [],
    });
    expect(calls[0]).not.toContain("13800138000");
    expect(calls[0]).not.toContain("zhangsan@example.test");
  });

  it("uses mock responses by default in tests and never needs a real key", async () => {
    const client = createDeepSeekClient({ mode: "mock", model: "deepseek-chat" });
    const parsed = await client.parseResume({ text: "示例科技 前端\n负责订单列表页面" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.schemaVersion).toBe(1);
      expect(parsed.data.basics.phone).toBeUndefined();
    }
  });

  it("keeps mock parse and generate text readable without names or markdown hashes in titles", async () => {
    const client = createDeepSeekClient({ mode: "mock", model: "deepseek-chat" });
    const parsed = await client.parseResume({
      text: "张三\n示例科技 前端\n负责订单列表页面",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.work[0]?.title).not.toBe("张三");
      expect(parsed.data.summary).not.toBe("张三");
    }

    const generated = await client.generateResume({
      profileText: "示例科技 前端\n负责订单列表页面",
      projects: [{ id: "p1", name: "订单列表", markdown: "# 订单列表\n本人接入虚拟滚动组件" }],
      targetRole: "Vue 前端",
      pageTarget: 1,
    });
    expect(generated.ok).toBe(true);
    if (generated.ok) {
      expect(generated.data.projects[0]?.bullets[0]?.text.startsWith("#")).toBe(false);
      expect(generated.data.work[0]?.title ?? "").not.toMatch(/^#/);
    }
  });
});

