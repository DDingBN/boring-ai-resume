import {
  analysisSchema,
  MAX_MODEL_CHARS,
  resumeSchema,
  splitResumeContacts,
  tailorResultSchema,
  type Analysis,
  type Resume,
} from "@boring-ai-resume/shared";
import { z } from "zod";
import { ANALYZE_SYSTEM, GENERATE_SYSTEM, PARSE_SYSTEM, TAILOR_SYSTEM } from "./prompts";

export type ModelFailure = {
  ok: false;
  status: 422 | 429 | 502 | 504;
  code: string;
  message: string;
};

export type ModelSuccess<T> = { ok: true; data: T };

export type DeepSeekClientOptions = {
  mode?: string;
  apiKey?: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

type ChatResult =
  | { ok: true; content: string }
  | ModelFailure;

const METRIC_RE = /\d+(?:\.\d+)?%/g;

function inventedMetrics(source: string, output: string): boolean {
  const found = output.match(METRIC_RE) ?? [];
  return found.some((metric) => !source.includes(metric));
}

function careerText(resume: Resume): string {
  return JSON.stringify({
    summary: resume.summary,
    skills: resume.skills,
    education: resume.education,
    work: resume.work,
    projects: resume.projects,
    targetRole: resume.targetRole,
  });
}

function fail(status: ModelFailure["status"], code: string, message: string): ModelFailure {
  return { ok: false, status, code, message };
}

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** 测试和未配置密钥时用固定结构回复，避免误打真实付费接口。 */
function cleanMockLine(line: string): string {
  return line.replace(/^#+\s*/, "").trim();
}

function looksLikeName(line: string): boolean {
  return /^[\u4e00-\u9fff]{2,4}$/.test(line) || /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?$/.test(line);
}

/** 测试和未配置密钥时用固定结构回复，避免误打真实付费接口。 */
function mockResumeFromText(text: string, pageTarget: 1 | 2 = 1, targetRole?: string): Resume {
  const lines = text
    .split(/\r?\n/)
    .map((line) => cleanMockLine(line.trim()))
    .filter((line) => line && !line.includes("[电话已隐藏]") && !line.includes("[邮箱已隐藏]") && !/^https?:\/\//.test(line) && !/^城市[:：]/.test(line));
  const contentLines = lines.filter((line) => !looksLikeName(line));
  const usable = contentLines.length > 0 ? contentLines : lines;
  const titleLine = usable.find((line) => /公司|科技|前端|工程师|开发/.test(line)) ?? usable[0] ?? "工作经历";
  const summaryLine = usable.find((line) => /负责|参与|开发|实现/.test(line)) ?? usable[0] ?? "根据已提供材料整理的职业摘要";
  return resumeSchema.parse({
    schemaVersion: 1,
    basics: { name: "" },
    targetRole,
    summary: summaryLine,
    skills: usable.slice(0, 3).map((line, index) => ({ id: `skill-${index + 1}`, text: line.slice(0, 40) })),
    education: [],
    work: [
      {
        id: newId("work"),
        title: titleLine,
        bullets: usable.slice(0, 4).map((line, index) => ({ id: `work-b-${index + 1}`, text: line })),
      },
    ],
    projects: [],
    pageTarget,
  });
}

export function createDeepSeekClient(options: DeepSeekClientOptions) {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const fetchImpl = options.fetchImpl ?? fetch;
  const mode = options.mode ?? (options.apiKey ? "live" : "mock");

  async function complete(system: string, user: string): Promise<ChatResult> {
    if (user.length > MAX_MODEL_CHARS) {
      return fail(422, "input_too_long", "材料过长，请缩短正文或停用无关项目后再试");
    }
    if (mode !== "live") {
      return { ok: true, content: "" };
    }
    if (!options.apiKey) {
      return fail(422, "model_unconfigured", "尚未配置模型，请改用本地整理或稍后重试");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: options.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: { type: "json_object" },
          max_tokens: 4096,
        }),
        signal: controller.signal,
      });
      if (response.status === 429) {
        return fail(429, "rate_limited", "模型请求过于频繁，请稍后重试");
      }
      if (!response.ok) {
        return fail(502, "upstream_error", "模型暂时不可用，已保留你刚才的输入");
      }
      const payload = (await response.json()) as {
        choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
      };
      const choice = payload.choices?.[0];
      if (choice?.finish_reason === "length") {
        return fail(502, "truncated", "模型输出被截断，已保留你刚才的输入");
      }
      const content = choice?.message?.content?.trim() ?? "";
      if (!content) {
        return fail(502, "empty_response", "模型没有返回可用内容，已保留你刚才的输入");
      }
      return { ok: true, content };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return fail(504, "timeout", "模型超时，已保留你刚才的输入，可重试");
      }
      return fail(502, "upstream_error", "模型暂时不可用，已保留你刚才的输入");
    } finally {
      clearTimeout(timer);
    }
  }

  function rejectIfTooLong(text: string): ModelFailure | null {
    if (text.length > MAX_MODEL_CHARS) {
      return fail(422, "input_too_long", "材料过长，请缩短正文或停用无关项目后再试");
    }
    return null;
  }

  /** 模型不能补写或改写联系方式，这些字段留给用户本地合并。 */
  function stripModelContacts(resume: Resume): Resume {
    return {
      ...resume,
      basics: {
        name: "",
      },
    };
  }

  function parseJson<T>(content: string, schema: z.ZodType<T>): ModelSuccess<T> | ModelFailure {
    try {
      const parsed = schema.safeParse(JSON.parse(content));
      if (!parsed.success) {
        return fail(502, "invalid_model_json", "模型结果无法使用，已保留你刚才的输入");
      }
      return { ok: true, data: parsed.data };
    } catch {
      return fail(502, "invalid_model_json", "模型结果无法使用，已保留你刚才的输入");
    }
  }

  return {
    async parseResume(input: { text: string }): Promise<ModelSuccess<Resume> | ModelFailure> {
      const split = splitResumeContacts(input.text);
      if (split.bodyForModel.length > MAX_MODEL_CHARS) {
        return fail(422, "input_too_long", "材料过长，请缩短正文后再试");
      }
      if (mode !== "live") {
        return { ok: true, data: mockResumeFromText(split.bodyForModel) };
      }
      const chat = await complete(PARSE_SYSTEM, `请把下面旧简历整理成 json。\n${split.bodyForModel}`);
      if (!chat.ok) return chat;
      const parsed = parseJson(chat.content, resumeSchema);
      if (!parsed.ok) return parsed;
      const cleaned = stripModelContacts(parsed.data);
      if (inventedMetrics(split.bodyForModel, careerText(cleaned))) {
        return fail(502, "ungrounded_metric", "模型结果含有原文没有的数字，已保留你刚才的输入");
      }
      return { ok: true, data: cleaned };
    },

    async generateResume(input: {
      profileText: string;
      projects: Array<{ id: string; name: string; markdown: string }>;
      targetRole?: string;
      pageTarget?: 1 | 2;
      focus?: string;
    }): Promise<ModelSuccess<Resume> | ModelFailure> {
      const packed = JSON.stringify({
        profileText: input.profileText,
        projects: input.projects,
        targetRole: input.targetRole,
        pageTarget: input.pageTarget ?? 1,
        focus: input.focus,
      });
      const tooLong = rejectIfTooLong(packed);
      if (tooLong) return tooLong;
      if (mode !== "live") {
        const resume = mockResumeFromText(
          [input.profileText, ...input.projects.map((item) => `${item.name}\n${item.markdown}`)].join("\n"),
          input.pageTarget ?? 1,
          input.targetRole,
        );
        resume.projects = input.projects.map((item) => ({
          id: item.id,
          title: item.name,
          bullets: [{
            id: `${item.id}-b1`,
            text:
              item.markdown
                .split("\n")
                .map((line) => cleanMockLine(line))
                .find((line) => line && !/^(基本信息|本人已确认的贡献|事实边界)$/.test(line) && line !== item.name) ?? item.name,
          }],
        }));
        return { ok: true, data: stripModelContacts(resume) };
      }
      const chat = await complete(GENERATE_SYSTEM, `请根据材料生成母版 json。\n${packed}`);
      if (!chat.ok) return chat;
      const parsed = parseJson(chat.content, resumeSchema);
      if (!parsed.ok) return parsed;
      const cleaned = stripModelContacts(parsed.data);
      const source = `${input.profileText}\n${input.projects.map((item) => item.markdown).join("\n")}`;
      if (inventedMetrics(source, careerText(cleaned))) {
        return fail(502, "ungrounded_metric", "模型结果含有资料没有的数字，已保留你刚才的输入");
      }
      return { ok: true, data: cleaned };
    },

    async analyzeJd(input: { jdText: string }): Promise<ModelSuccess<Analysis> | ModelFailure> {
      const tooLong = rejectIfTooLong(input.jdText);
      if (tooLong) return tooLong;
      if (mode !== "live") {
        return {
          ok: true,
          data: analysisSchema.parse({
            duties: input.jdText ? ["根据 JD 整理的岗位职责"] : [],
            required: input.jdText.includes("Vue3") ? ["Vue3"] : [],
            preferred: input.jdText.includes("SSE") ? ["SSE"] : [],
          }),
        };
      }
      const chat = await complete(ANALYZE_SYSTEM, `请提炼下面 JD 的 json。\n${input.jdText}`);
      if (!chat.ok) return chat;
      return parseJson(chat.content, analysisSchema);
    },

    async tailorResume(input: {
      jdText: string;
      resume: Resume;
      projects: Array<{ id: string; name: string; markdown: string }>;
      workText?: string;
    }): Promise<ModelSuccess<{ suggestions: unknown[] }> | ModelFailure> {
      const safeResume = {
        ...input.resume,
        basics: {
          name: input.resume.basics.name,
          city: input.resume.basics.city,
          links: input.resume.basics.links,
        },
      };
      const packed = JSON.stringify({
        jdText: input.jdText,
        resume: safeResume,
        projects: input.projects,
        workText: input.workText ?? "",
      });
      const tooLong = rejectIfTooLong(packed);
      if (tooLong) return tooLong;
      if (mode !== "live") {
        const project = input.resume.projects[0];
        const bullet = project?.bullets[0];
        const confirmed = input.projects.find((item) => item.markdown.includes("本人定位长列表瓶颈"));
        if (confirmed) {
          return {
            ok: true,
            data: {
              suggestions: [
                {
                  id: "mock-rewrite-1",
                  change: {
                    op: "rewrite",
                    targetId: bullet?.id ?? "summary",
                    after: "定位长列表瓶颈并接入已有虚拟滚动组件",
                  },
                  reason: "对照已确认贡献突出本人动作",
                  evidence: [
                    {
                      sourceId: `project:${confirmed.id}`,
                      quote: "本人定位长列表瓶颈并接入团队封装的虚拟滚动组件",
                    },
                  ],
                },
              ],
            },
          };
        }
        return { ok: true, data: { suggestions: [] } };
      }
      const chat = await complete(TAILOR_SYSTEM, packed);
      if (!chat.ok) return chat;
      return parseJson(chat.content, tailorResultSchema);
    },
  };
}

export type DeepSeekClient = ReturnType<typeof createDeepSeekClient>;
