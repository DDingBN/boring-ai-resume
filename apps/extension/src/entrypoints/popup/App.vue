<template>
  <main class="popup">
    <header class="brand">
      <div class="mark">B</div>
      <div>
        <strong>Boring AI Resume</strong>
        <span>把当前岗位交给工作台</span>
      </div>
    </header>

    <section class="card">
      <label>工作台地址</label>
      <div class="row">
        <input v-model="workbenchInput" data-testid="workbench-origin" placeholder="http://127.0.0.1:8787" />
        <button class="ghost save-origin" type="button" data-testid="save-workbench" @click="saveOrigin">保存</button>
      </div>
      <p v-if="!originReady" class="hint error">还没配置工作台地址。保存后才能收藏岗位。</p>
    </section>

    <section v-if="pageMessage" class="card">
      <p class="hint" :class="{ error: pageError }" data-testid="page-message">{{ pageMessage }}</p>
    </section>

    <section class="card">
      <label>公司</label>
      <input v-model="form.company" data-testid="popup-company" />
      <label>岗位</label>
      <input v-model="form.title" data-testid="popup-title" />
      <div class="grid2">
        <div>
          <label>薪资</label>
          <input v-model="form.salary" data-testid="popup-salary" />
        </div>
        <div>
          <label>城市</label>
          <input v-model="form.city" data-testid="popup-city" />
        </div>
      </div>
      <label>职位链接</label>
      <input v-model="form.sourceUrl" data-testid="popup-url" />
      <label>JD 正文</label>
      <textarea v-model="form.jdText" rows="7" data-testid="popup-jd" placeholder="可在这里微调或手动粘贴 JD"></textarea>
      <p v-if="dedupeKey" class="meta">去重键：{{ dedupeKey }}</p>
    </section>

    <p v-if="status" class="hint" :class="{ error: statusError }" data-testid="popup-status">{{ status }}</p>
    <button v-if="needLogin" class="primary" type="button" data-testid="open-login" @click="openLogin">打开工作台登录</button>

    <div class="actions">
      <button class="primary" type="button" data-testid="save-job" :disabled="busy || !canSubmit" @click="submit('save')">
        收藏到岗位库
      </button>
      <button class="ghost" type="button" data-testid="analyze-job" :disabled="busy || !canSubmit" @click="submit('analyze')">
        分析岗位
      </button>
    </div>
    <button v-if="savedJobId" class="link" type="button" data-testid="open-workbench-job" @click="openSavedJob">
      去工作台查看
    </button>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { computeDedupeKey, type HandoffIntent } from "@boring-ai-resume/shared";
import type { JobExtractResult } from "@boring-ai-resume/shared/boss-extract";
import type { SaveJobResponse } from "../../messages";
import { originPermissionPattern, readWorkbenchOrigin, saveWorkbenchOrigin } from "../../workbench";

const workbenchInput = ref("");
const originReady = ref(false);
const pageMessage = ref("");
const pageError = ref(false);
const needLogin = ref(false);
const status = ref("");
const statusError = ref(false);
const busy = ref(false);
const savedJobId = ref("");
const form = reactive({
  company: "",
  title: "",
  salary: "",
  city: "",
  sourceUrl: "",
  sourceJobId: "",
  jdText: "",
  source: "BOSS 直聘",
});

const dedupeKey = computed(() =>
  computeDedupeKey({
    source: form.source,
    sourceUrl: form.sourceUrl,
    sourceJobId: form.sourceJobId || undefined,
  }),
);
const canSubmit = computed(() => Boolean(form.company.trim() && form.title.trim() && form.jdText.trim() && originReady.value));

onMounted(async () => {
  const origin = await readWorkbenchOrigin();
  workbenchInput.value = origin;
  originReady.value = Boolean(origin);
  await readCurrentPage();
});

async function saveOrigin() {
  try {
    const origin = await saveWorkbenchOrigin(workbenchInput.value);
    workbenchInput.value = origin;
    originReady.value = true;
    await chrome.permissions.request({ origins: [originPermissionPattern(origin)] });
    status.value = "工作台地址已保存";
    statusError.value = false;
  } catch (error) {
    status.value = error instanceof Error ? error.message : "工作台地址无效";
    statusError.value = true;
  }
}

async function readCurrentPage() {
  pageMessage.value = "";
  pageError.value = false;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) {
    pageMessage.value = "无法读取当前标签页。请打开职位页后重试，或手动粘贴 JD。";
    pageError.value = true;
    return;
  }
  try {
    // 只在用户点开弹窗时读取当前页，不在后台扫描其它标签。
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["extract.js"],
    });
    const injected = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => (window as unknown as { __BAR_EXTRACT_RESULT__?: unknown }).__BAR_EXTRACT_RESULT__ ?? null,
    });
    const extracted = injected[0]?.result as JobExtractResult | null;
    if (!extracted) {
      pageMessage.value = "当前页不允许读取。请改用手动粘贴 JD。";
      pageError.value = true;
      return;
    }
    if (!extracted.ok) {
      pageMessage.value = extracted.message;
      pageError.value = true;
      form.sourceUrl = tab.url;
      return;
    }
    form.company = extracted.job.company;
    form.title = extracted.job.title;
    form.salary = extracted.job.salary;
    form.city = extracted.job.city;
    form.sourceUrl = extracted.job.sourceUrl;
    form.sourceJobId = extracted.job.sourceJobId;
    form.jdText = extracted.job.jdText;
    form.source = extracted.job.source;
    if (extracted.missingJd || extracted.warnings.length > 0) {
      pageMessage.value = extracted.warnings[0] ?? "请核对后再提交。";
      pageError.value = extracted.missingJd;
    }
  } catch {
    pageMessage.value = "当前页无法读取，可能不是职位详情。请手动粘贴 JD。";
    pageError.value = true;
  }
}

async function submit(intent: HandoffIntent) {
  busy.value = true;
  status.value = "";
  statusError.value = false;
  needLogin.value = false;
  savedJobId.value = "";
  try {
    const origin = await readWorkbenchOrigin();
    await chrome.permissions.request({ origins: [originPermissionPattern(origin)] });
    const job = {
      company: form.company.trim(),
      title: form.title.trim(),
      jdText: form.jdText.trim(),
      source: form.source || "BOSS 直聘",
      sourceUrl: form.sourceUrl.trim() || undefined,
      sourceJobId: form.sourceJobId.trim() || undefined,
      salary: form.salary.trim() || undefined,
      city: form.city.trim() || undefined,
    };
    const result = (await chrome.runtime.sendMessage({ type: "SAVE_JOB", intent, job })) as SaveJobResponse;
    if (!result?.ok) {
      if (result?.status === 401) {
        needLogin.value = true;
        status.value = "工作台未登录。请先登录，或把岗位移交到工作台后再保存。";
        statusError.value = true;
        await chrome.runtime.sendMessage({ type: "CREATE_HANDOFF", intent, job });
        return;
      }
      status.value = result?.message ?? "保存失败，请重试或手动粘贴。";
      statusError.value = true;
      return;
    }
    savedJobId.value = result.jobId;
    if (result.duplicate) {
      status.value = result.jdChanged
        ? "该岗位已在库中。正文有变化，请到工作台确认是否更新。"
        : "该岗位已收藏过，没有新建重复记录。";
    } else if (result.similarCount > 0) {
      status.value = "已保存。发现公司与岗位名相似的旧记录，请到工作台自行核对。";
    } else if (intent === "analyze") {
      status.value = result.analyzed ? "已收藏并完成 JD 分析。" : "已收藏。分析未完成，请到工作台重试。";
    } else {
      status.value = "已收藏到岗位库。收藏过程没有调用模型。";
    }
  } catch (error) {
    status.value = error instanceof Error ? error.message : "保存失败";
    statusError.value = true;
  } finally {
    busy.value = false;
  }
}

async function openLogin() {
  const origin = await readWorkbenchOrigin();
  await chrome.tabs.create({ url: `${origin}/login` });
}

async function openSavedJob() {
  const origin = await readWorkbenchOrigin();
  await chrome.tabs.create({ url: `${origin}/jobs/${savedJobId.value}` });
}
</script>

<style>
:root {
  color: #1a2733;
  background: #f5f6f8;
  font-family: Inter, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
}
body {
  width: 360px;
  margin: 0;
  background: #f5f6f8;
}
.popup {
  display: grid;
  gap: 10px;
  padding: 12px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand .mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 9px;
  background: #3157d5;
  color: #fff;
  font-weight: 800;
}
.brand strong {
  display: block;
  font-size: 14px;
}
.brand span,
.meta,
.hint {
  color: #687786;
  font-size: 12px;
}
.card {
  display: grid;
  gap: 6px;
  border: 1px solid #dde3e8;
  border-radius: 14px;
  background: #fff;
  padding: 12px;
}
label {
  font-size: 12px;
  color: #687786;
}
input,
textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #dde3e8;
  border-radius: 10px;
  padding: 8px 10px;
  font: inherit;
}
.row,
.grid2,
.actions {
  display: flex;
  gap: 8px;
}
.grid2 > div {
  flex: 1;
}
button {
  border: 0;
  border-radius: 10px;
  padding: 8px 12px;
  font: inherit;
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.primary {
  background: #3157d5;
  color: #fff;
  flex: 1;
}
.ghost {
  background: #e8edfd;
  color: #3157d5;
}
.save-origin {
  flex: none;
  min-width: 64px;
  white-space: nowrap;
}
.link {
  background: transparent;
  color: #3157d5;
  text-align: left;
  padding: 0;
}
.error {
  color: #b3261e;
}
</style>
