<template>
  <section class="grid gap-4">
    <Button variant="ghost" class="no-print w-fit px-0" @click="$router.push('/jobs')">返回岗位库</Button>
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <template v-else-if="job">
      <h1 class="no-print text-2xl font-semibold leading-snug break-words">{{ job.company }} · {{ job.title }}</h1>
      <p class="no-print text-sm text-neutral-500">来源：{{ job.source || "手动粘贴" }}　最近保存：{{ formatLocalTime(job.updatedAt) }}</p>
      <p v-if="job.appliedDate" class="no-print text-sm" data-testid="applied-date">
        已记录投递：{{ job.appliedDate }}
        <span v-if="appliedVersionNo"> · 实际版本 V{{ appliedVersionNo }}</span>
      </p>
      <p v-if="job.sourceUrl" class="no-print text-sm">
        原链接：
        <a :href="job.sourceUrl" target="_blank" rel="noreferrer" class="underline">{{ job.sourceUrl }}</a>
      </p>
      <Textarea v-model="jdText" :rows="8" data-testid="job-detail-jd" class="no-print" />
      <div class="no-print flex flex-wrap gap-2">
        <Button data-testid="confirm-jd-update" :disabled="!jdChanged" @click="saveJd">确认更新正文</Button>
        <Button data-testid="analyze-jd" :loading="analyzing" @click="analyze">分析 JD</Button>
      </div>
      <p v-if="hint" class="no-print text-sm text-neutral-600" data-testid="job-hint">{{ hint }}</p>

      <section v-if="job.analysis" class="no-print grid gap-3 rounded-xl border border-neutral-200 bg-white p-4" data-testid="jd-analysis">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">岗位摘要</h2>
          <Button variant="ghost" size="sm" @click="showJd = !showJd">{{ showJd ? "收起原文" : "查看原文" }}</Button>
        </div>
        <Alert v-if="job.analysisStale" variant="error" data-testid="analysis-stale">
          正文已更新，旧摘要已过期。请重新分析后再定制。
        </Alert>
        <pre v-if="showJd" class="whitespace-pre-wrap rounded-md bg-neutral-50 p-3 text-sm">{{ job.jdText }}</pre>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">岗位职责</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.duties" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">明确要求</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.required" :key="item">{{ item }}</li>
          </ul>
        </div>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">加分项</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.preferred" :key="item">{{ item }}</li>
          </ul>
        </div>
      </section>

      <section v-if="job.analysis && !job.analysisStale" class="no-print grid gap-3 rounded-xl border border-neutral-200 bg-white p-4">
        <h2 class="text-lg font-semibold">选择母版并定制</h2>
        <p v-if="resumes.length === 0" class="text-sm text-neutral-600">还没有母版。请先到「我的简历」导入或生成一份。</p>
        <select v-else v-model="resumeId" data-testid="resume-select" class="h-9 rounded-md border border-neutral-200 px-3 text-sm">
          <option v-for="item in resumes" :key="item.id" :value="item.id">{{ item.name }}{{ item.isDefault ? "（默认）" : "" }}</option>
        </select>
        <Button data-testid="start-tailor" :disabled="!resumeId || tailoring" :loading="tailoring" @click="startTailor">
          开始定制
        </Button>
      </section>

      <section v-if="draft" class="no-print grid gap-3" data-testid="review-panel">
        <h2 class="text-lg font-semibold">审核修改建议</h2>
        <p v-if="draft.suggestions.length === 0" data-testid="no-suggestions" class="text-sm text-neutral-600">暂无有依据的修改建议</p>
        <Alert v-for="notice in draft.notices" :key="notice" data-testid="draft-notice">{{ notice }}</Alert>
        <article v-for="item in draft.suggestions" :key="item.id" class="grid gap-2 rounded-xl border border-neutral-200 bg-white p-4" :data-testid="`suggestion-${item.id}`">
          <p class="text-sm"><strong>修改前：</strong>{{ beforeText(item) }}</p>
          <p class="text-sm"><strong>修改后：</strong>{{ afterText(item) }}</p>
          <p class="text-sm" data-testid="suggestion-diff">
            <span
              v-for="(part, index) in diffParts(beforeText(item), afterText(item))"
              :key="`${item.id}-${index}`"
              :class="part.type === 'add' ? 'bg-emerald-100' : part.type === 'del' ? 'bg-rose-100 line-through' : ''"
            >{{ part.text }}</span>
          </p>
          <p class="text-sm text-neutral-600">理由：{{ item.reason }}</p>
          <p class="text-sm text-neutral-600">来源：{{ item.evidence.map((entry) => entry.quote).join("；") }}</p>
          <p class="text-xs text-neutral-500">当前决定：{{ decisionLabel(item.id) }}</p>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" :data-testid="`accept-${item.id}`" @click="setDecision(item.id, { state: 'accepted' })">采纳</Button>
            <Button size="sm" variant="outline" :data-testid="`reject-${item.id}`" @click="setDecision(item.id, { state: 'rejected' })">拒绝</Button>
            <Button size="sm" variant="outline" @click="beginEdit(item)">手改</Button>
            <Button size="sm" variant="ghost" :data-testid="`undo-${item.id}`" @click="setDecision(item.id, { state: 'pending' })">撤销</Button>
          </div>
          <Textarea v-if="editingId === item.id" v-model="editText" :rows="3" data-testid="edit-suggestion" />
          <Button v-if="editingId === item.id" size="sm" data-testid="save-edit" @click="saveEdit(item)">保存手改</Button>
        </article>
        <div class="flex flex-wrap gap-2">
          <Button data-testid="export-job" :loading="exporting" @click="exportJob">导出 PDF</Button>
          <Button variant="outline" data-testid="record-application" @click="openApplication">记录投递</Button>
        </div>
      </section>

      <section v-if="versions.length" class="no-print grid gap-2 rounded-xl border border-neutral-200 bg-white p-4" data-testid="version-list">
        <h2 class="text-lg font-semibold">历史版本</h2>
        <div v-for="item in versions" :key="item.id" class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>V{{ item.versionNo }} · {{ formatLocalTime(item.createdAt) }}</span>
          <Button size="sm" variant="outline" :data-testid="`reprint-v${item.versionNo}`" @click="reprint(item)">重印</Button>
        </div>
      </section>

      <A4Preview v-if="previewResume" :resume="previewResume" />
    </template>

    <Dialog v-model:open="showApply" title="记录投递" :fullscreen="isNarrow">
      <p class="text-sm">请确认实际投出的版本和日期。确认前不会写入 Notion。</p>
      <p class="text-sm" data-testid="apply-job-label">{{ job?.company }} · {{ job?.title }}</p>
      <select v-model="applyVersionId" data-testid="apply-version" class="h-9 rounded-md border border-neutral-200 px-3 text-sm">
        <option v-for="item in versions" :key="item.id" :value="item.id">V{{ item.versionNo }}</option>
      </select>
      <Input v-model="applyDate" data-testid="apply-date" />
      <A4Preview v-if="selectedApplyResume" :resume="selectedApplyResume" />
      <template #footer>
        <Button variant="outline" @click="showApply = false">取消</Button>
        <Button data-testid="confirm-application" @click="confirmApplication">确认记录</Button>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import {
  applyDecisions,
  beijingToday,
  findResumePlaceholders,
  type Analysis,
  type ApplicationRecord,
  type Change,
  type Decision,
  type DraftRecord,
  type Job,
  type Resume,
  type ResumeRecord,
  type ResumeVersion,
  type StoredSuggestion,
} from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import A4Preview from "../components/A4Preview.vue";
import { api } from "../api";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const route = useRoute();
const job = ref<Job | null>(null);
const jdText = ref("");
const error = ref("");
const hint = ref("");
const analyzing = ref(false);
const tailoring = ref(false);
const exporting = ref(false);
const showJd = ref(false);
const resumes = ref<ResumeRecord[]>([]);
const resumeId = ref("");
const draft = ref<DraftRecord | null>(null);
const versions = ref<ResumeVersion[]>([]);
const application = ref<ApplicationRecord | null>(null);
const snapshot = ref<Resume | null>(null);
const editingId = ref("");
const editText = ref("");
const showApply = ref(false);
const applyVersionId = ref("");
const applyDate = ref(beijingToday());
const isNarrow = computed(() => window.innerWidth <= 480);
const jdChanged = computed(() => Boolean(job.value && jdText.value !== job.value.jdText));
const previewResume = computed(() => snapshot.value ?? draft.value?.preview ?? null);
const appliedVersionNo = computed(() => versions.value.find((item) => item.id === application.value?.versionId)?.versionNo ?? null);
const selectedApplyResume = computed(() => versions.value.find((item) => item.id === applyVersionId.value)?.body ?? null);

function diffParts(before: string, after: string) {
  const parts: Array<{ type: "same" | "add" | "del"; text: string }> = [];
  let left = 0;
  let right = 0;
  while (left < before.length && right < after.length) {
    if (before[left] === after[right]) {
      const start = left;
      while (left < before.length && right < after.length && before[left] === after[right]) {
        left += 1;
        right += 1;
      }
      parts.push({ type: "same", text: before.slice(start, left) });
      continue;
    }
    const nextAfter = after.indexOf(before[left] ?? "", right);
    const nextBefore = before.indexOf(after[right] ?? "", left);
    if (nextAfter >= 0 && (nextBefore < 0 || nextAfter - right <= nextBefore - left)) {
      parts.push({ type: "add", text: after.slice(right, nextAfter) });
      right = nextAfter;
    } else if (nextBefore >= 0) {
      parts.push({ type: "del", text: before.slice(left, nextBefore) });
      left = nextBefore;
    } else {
      parts.push({ type: "del", text: before.slice(left) });
      parts.push({ type: "add", text: after.slice(right) });
      break;
    }
  }
  if (left < before.length) parts.push({ type: "del", text: before.slice(left) });
  if (right < after.length) parts.push({ type: "add", text: after.slice(right) });
  return parts;
}

function beforeText(item: StoredSuggestion) {
  if (!draft.value) return "";
  if (item.change.op === "rewrite") {
    const targetId = item.change.targetId;
    if (targetId === "summary") return draft.value.base.summary;
    const skill = draft.value.base.skills.find((row) => row.id === targetId);
    if (skill) return skill.text;
    for (const section of [...draft.value.base.work, ...draft.value.base.projects, ...draft.value.base.education]) {
      const bullet = section.bullets.find((row) => row.id === targetId);
      if (bullet) return bullet.text;
    }
  }
  if (item.change.op === "replaceProject") {
    const targetId = item.change.targetId;
    return draft.value.base.projects.find((project) => project.id === targetId)?.title ?? "";
  }
  return draft.value.base.projects.map((project) => project.title).join("、");
}

function afterText(item: StoredSuggestion) {
  const decision = draft.value?.decisions[item.id];
  const change = decision?.state === "edited" ? decision.change : item.change;
  if (change.op === "rewrite") return change.after;
  if (change.op === "replaceProject") return change.project.title;
  return change.ids.join("、");
}

function decisionLabel(id: string) {
  const state = draft.value?.decisions[id]?.state ?? "pending";
  return { pending: "待处理", accepted: "已采纳", rejected: "已拒绝", edited: "已手改" }[state];
}

async function load() {
  try {
    job.value = await api<Job>(`/api/jobs/${route.params.id}`);
    jdText.value = job.value.jdText;
    resumes.value = await api<ResumeRecord[]>("/api/resumes");
    resumeId.value = resumes.value.find((item) => item.isDefault)?.id ?? resumes.value[0]?.id ?? "";
    try {
      draft.value = await api<DraftRecord>(`/api/jobs/${job.value.id}/draft`);
    } catch {
      draft.value = null;
    }
    versions.value = await api<ResumeVersion[]>(`/api/jobs/${job.value.id}/versions`);
    try {
      application.value = await api<ApplicationRecord>(`/api/jobs/${job.value.id}/application`);
    } catch {
      application.value = null;
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取岗位";
  }
}

async function saveJd() {
  if (!job.value || !jdChanged.value) return;
  hint.value = "";
  try {
    job.value = await api<Job>(`/api/jobs/${job.value.id}`, {
      method: "PATCH",
      body: JSON.stringify({ jdText: jdText.value, revision: job.value.revision, confirmJdUpdate: true }),
    });
    jdText.value = job.value.jdText;
    hint.value = "正文已更新。旧摘要已过期，请重新分析。";
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "更新失败";
  }
}

async function analyze() {
  if (!job.value) return;
  analyzing.value = true;
  hint.value = "";
  try {
    await api<Analysis>(`/api/jobs/${job.value.id}/analyze`, {
      method: "POST",
      body: JSON.stringify({ jdRevision: job.value.jdRevision }),
    });
    job.value = await api<Job>(`/api/jobs/${job.value.id}`);
    hint.value = "已完成岗位摘要。尚未开始定制。";
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "分析失败，已保留当前正文";
  } finally {
    analyzing.value = false;
  }
}

async function startTailor() {
  if (!job.value || !resumeId.value) return;
  const resume = resumes.value.find((item) => item.id === resumeId.value);
  if (!resume) return;
  if (draft.value && !window.confirm("已有定制稿。重新定制会替换当前审核结果，是否继续？")) {
    return;
  }
  tailoring.value = true;
  hint.value = "";
  try {
    draft.value = await api<DraftRecord>(`/api/jobs/${job.value.id}/tailor`, {
      method: "POST",
      body: JSON.stringify({
        resumeId: resume.id,
        resumeRevision: resume.revision,
        jdRevision: job.value.jdRevision,
        draftRevision: draft.value?.revision,
        confirmReplace: Boolean(draft.value),
      }),
    });
    snapshot.value = null;
    hint.value = draft.value.suggestions.length ? "请逐条审核建议。母版不会被改写。" : "暂无有依据的修改建议，仍可导出当前母版。";
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "定制失败，已保留原来的手改";
  } finally {
    tailoring.value = false;
  }
}

async function persistDecisions(decisions: Record<string, Decision>) {
  if (!job.value || !draft.value) return;
  try {
    draft.value = await api<DraftRecord>(`/api/jobs/${job.value.id}/draft`, {
      method: "PATCH",
      body: JSON.stringify({
        revision: draft.value.revision,
        decisions: JSON.parse(JSON.stringify(decisions)),
      }),
    });
    snapshot.value = null;
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "保存失败";
    throw err;
  }
}

async function setDecision(id: string, decision: Decision) {
  if (!draft.value) return;
  await persistDecisions({ ...draft.value.decisions, [id]: decision });
}

function beginEdit(item: StoredSuggestion) {
  editingId.value = item.id;
  editText.value = afterText(item);
}

async function saveEdit(item: StoredSuggestion) {
  if (item.change.op === "rewrite") {
    const change: Change = { op: "rewrite", targetId: item.change.targetId, after: editText.value };
    await setDecision(item.id, { state: "edited", change });
  } else if (item.change.op === "replaceProject") {
    const current = draft.value?.decisions[item.id];
    const baseChange = current?.state === "edited" && current.change.op === "replaceProject" ? current.change : item.change;
    const change: Change = {
      op: "replaceProject",
      targetId: item.change.targetId,
      project: {
        ...baseChange.project,
        title: editText.value,
      },
    };
    await setDecision(item.id, { state: "edited", change });
  }
  editingId.value = "";
}

async function exportJob() {
  if (!job.value || !draft.value) return;
  exporting.value = true;
  hint.value = "";
  try {
    const preview = applyDecisions(draft.value.base, draft.value.suggestions, draft.value.decisions);
    const hits = findResumePlaceholders(preview);
    if (hits.length > 0) {
      hint.value = `还有未处理的占位符：${hits[0]?.text}。请先修改或删除后再打印。`;
      document.querySelector(`[data-placeholder-id="${hits[0]?.targetId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const version = await api<ResumeVersion>(`/api/jobs/${job.value.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ draftRevision: draft.value.revision }),
    });
    versions.value = await api<ResumeVersion[]>(`/api/jobs/${job.value.id}/versions`);
    snapshot.value = version.body;
    await nextTick();
    notify("info", "已保存版本，已打开打印窗口。取消打印不会创建投递记录。");
    window.print();
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "导出失败";
  } finally {
    exporting.value = false;
  }
}

async function reprint(version: ResumeVersion) {
  snapshot.value = version.body;
  await nextTick();
  notify("info", "已打开历史版本打印窗口，不会新增版本号。");
  window.print();
}

function openApplication() {
  applyVersionId.value = versions.value[0]?.id ?? "";
  applyDate.value = beijingToday();
  showApply.value = true;
}

async function confirmApplication() {
  if (!job.value || !applyVersionId.value) return;
  try {
    application.value = await api<ApplicationRecord>(`/api/jobs/${job.value.id}/application`, {
      method: "PUT",
      body: JSON.stringify({
        versionId: applyVersionId.value,
        appliedDate: applyDate.value,
        revision: application.value?.revision,
        confirmChange: Boolean(application.value),
      }),
    });
    job.value = await api<Job>(`/api/jobs/${job.value.id}`);
    showApply.value = false;
    notify("success", "已记录投递。未配置 Notion 时仍保留本地记录。");
    try {
      await api(`/api/applications/${application.value.id}/sync`, { method: "POST" });
    } catch {
      // 同步失败不影响已经落库的投递记录。
    }
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "记录投递失败";
  }
}

onMounted(() => {
  void load();
});
</script>
