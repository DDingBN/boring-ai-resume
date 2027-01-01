<template>
  <section class="card detail-panel min-w-0 max-w-full overflow-x-hidden p-5" data-testid="job-detail">
    <Button variant="ghost" class="no-print mb-2 w-fit px-0 min-[761px]:hidden" data-testid="back-to-list" @click="emit('back')">
      返回列表
    </Button>
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <template v-else-if="job">
      <div class="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold leading-snug break-words">{{ job.company }} · {{ job.title }}</h2>
          <p class="mt-1 text-sm text-[var(--muted)] break-words">
            来源：{{ sourceLabel(job.source) }}　最近保存：{{ formatLocalTime(job.updatedAt) }}
            <span v-if="job.salary">　{{ job.salary }}</span>
            <span v-if="job.city">　{{ job.city }}</span>
          </p>
          <p v-if="job.sourceUrl" class="text-sm break-all">
            原链接：
            <a :href="job.sourceUrl" target="_blank" rel="noreferrer" class="underline break-all">{{ job.sourceUrl }}</a>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="status-pill" :class="statusPillClass(job.progressStatus)" :data-status="job.progressStatus" data-testid="job-status">{{ statusLabel }}</span>
          <Button variant="outline" size="sm" class="hidden min-[761px]:inline-flex" data-testid="toggle-job-list" @click="emit('toggle-collapse')">
            {{ collapsed ? "展开岗位列表" : "收起岗位列表" }}
          </Button>
        </div>
      </div>

      <!-- 五步进度：桌面用灰线把节点撑开；对勾用 SVG 居中，避免字体 ✓ 在圆圈里偏移。 -->
      <div class="flow no-print" data-testid="job-flow">
        <template v-for="(step, index) in flowSteps" :key="step">
          <span v-if="index > 0" class="bar" aria-hidden="true"></span>
          <span class="st" :class="{ done: isFlowStepDone(index) }">
            <i>
              <svg
                v-if="isFlowStepChecked(index)"
                class="flow-check"
                viewBox="0 0 24 24"
                width="12"
                height="12"
                aria-hidden="true"
              >
                <path
                  d="M20 6 9 17l-5-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <template v-else>{{ index + 1 }}</template>
            </i>{{ step }}
          </span>
        </template>
      </div>

      <Alert v-if="job.analysisStale" variant="error" data-testid="analysis-stale">
        正文已更新，旧摘要已过期。请重新分析后再定制。
      </Alert>
      <Alert v-if="job.draftStale" variant="error" data-testid="draft-stale">
        JD 已更新，当前草稿仍基于旧正文。重新定制前请先重新分析。
      </Alert>
      <p v-if="job.appliedDate" class="no-print text-sm" data-testid="applied-date">
        已记录投递：{{ job.appliedDate }}
        <span v-if="job.application"> · 实际版本 V{{ job.application.versionNo }}</span>
      </p>
      <section v-if="application" class="no-print mb-3 grid gap-2 rounded-xl border border-[var(--line)] bg-[#f7f9fa] p-3" data-testid="notion-sync-panel">
        <p class="text-sm" data-testid="notion-sync-state">Notion：{{ syncStateLabel(application.syncState) }}</p>
        <p v-if="application.syncMessage" class="text-sm text-[var(--muted)]" data-testid="notion-sync-message">{{ application.syncMessage }}</p>
        <div v-if="application.syncState === 'needs_check'" class="grid gap-2" data-testid="notion-candidates">
          <p class="text-sm">请先核对 Notion。有候选记录时请选择更新哪一条；没有候选或确认没有建成时，再明确新建。确认前不会改看板。</p>
          <label v-for="item in application.candidates ?? []" :key="item.pageId" class="flex items-start gap-2 text-sm">
            <input v-model="selectedCandidateId" type="radio" :value="item.pageId" :data-testid="`notion-candidate-${item.pageId}`" />
            <span>{{ item.company }} · {{ item.title || "未填岗位" }} · {{ item.status || "无状态" }}</span>
          </label>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" data-testid="notion-recheck" @click="retrySync">重新核对</Button>
            <Button size="sm" data-testid="notion-link-candidate" :disabled="!selectedCandidateId" @click="resolveSync('link')">更新所选记录</Button>
            <Button size="sm" variant="outline" data-testid="notion-create-new" @click="resolveSync('create')">确认新建记录</Button>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button v-if="application.syncState === 'failed' || application.syncState === 'pending'" size="sm" variant="outline" data-testid="notion-retry-sync" @click="retrySync">
            重试同步
          </Button>
          <a v-if="application.notionUrl" :href="application.notionUrl" target="_blank" rel="noreferrer" class="text-sm underline" data-testid="notion-open-link">打开 Notion</a>
        </div>
      </section>
      <p v-if="hint" class="no-print text-sm text-neutral-600" data-testid="job-hint">{{ hint }}</p>
      <p v-if="!job.analysis || job.analysisStale" class="no-print text-sm text-neutral-600" data-testid="tailor-need-analysis">
        请先分析 JD 后再开始定制
      </p>

      <div class="detail-grid">
        <div class="min-w-0">
          <section class="no-print mb-5 grid min-w-0 gap-3">
            <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h3 class="min-w-0 text-sm font-semibold break-words">岗位摘要 <span class="font-normal text-[var(--muted)]">· 只提炼 JD，不评分</span></h3>
              <div class="flex min-w-0 flex-wrap gap-2">
                <Button data-testid="analyze-jd" :loading="analyzing" @click="analyze">{{ job.analysis ? "重新分析" : "分析 JD" }}</Button>
                <Button variant="outline" data-testid="open-jd-edit" @click="openJdEditor">编辑 JD</Button>
              </div>
            </div>
            <div v-if="job.analysis" class="grid gap-3" data-testid="jd-analysis">
              <div>
                <h4 class="text-sm font-medium text-[var(--muted)]">岗位职责</h4>
                <ul class="mt-1 list-disc pl-5 text-sm">
                  <li v-for="item in job.analysis.duties" :key="item">{{ item }}</li>
                </ul>
              </div>
              <div>
                <h4 class="text-sm font-medium text-[var(--muted)]">明确要求</h4>
                <ul class="mt-1 list-disc pl-5 text-sm">
                  <li v-for="item in job.analysis.required" :key="item">{{ item }}</li>
                </ul>
              </div>
              <div>
                <h4 class="text-sm font-medium text-[var(--muted)]">加分项</h4>
                <ul class="mt-1 list-disc pl-5 text-sm">
                  <li v-for="item in job.analysis.preferred" :key="item">{{ item }}</li>
                </ul>
              </div>
            </div>
            <details class="min-w-0 rounded-xl border border-[var(--line)] bg-[#fbfcfd] p-3">
              <summary class="cursor-pointer text-sm font-semibold">JD 原文</summary>
              <pre class="mt-2 whitespace-pre-wrap break-words text-sm leading-7">{{ job.jdText }}</pre>
            </details>
          </section>

          <section v-if="job.analysis && !job.analysisStale && !draft" class="no-print mb-5 grid gap-3">
            <h3 class="text-lg font-semibold">选择母版并定制</h3>
            <p v-if="resumes.length === 0" class="text-sm text-neutral-600">还没有母版。请先到「我的简历」导入或生成一份。</p>
            <select v-else v-model="resumeId" data-testid="resume-select" class="h-9 max-w-full rounded-md border border-[var(--line)] px-3 text-sm">
              <option v-for="item in resumes" :key="item.id" :value="item.id">{{ item.name }}{{ item.isDefault ? "（默认）" : "" }}</option>
            </select>
            <Button data-testid="start-tailor" class="w-full md:w-fit" :disabled="!resumeId || tailoring" :loading="tailoring" @click="startTailor">
              开始定制
            </Button>
          </section>

          <section v-if="draft" class="no-print grid gap-3" data-testid="review-panel">
            <h3 class="text-lg font-semibold">
              审核修改建议
              <span class="text-[var(--accent)]" data-testid="pending-count">· 待处理 {{ job.pendingSuggestionCount }}/{{ job.suggestionCount }}</span>
            </h3>
            <p v-if="draft.suggestions.length === 0" data-testid="no-suggestions" class="text-sm text-neutral-600">暂无有依据的修改建议</p>
            <Alert v-for="notice in draft.notices" :key="notice" data-testid="draft-notice">{{ notice }}</Alert>
            <article v-for="item in draft.suggestions" :key="item.id" class="grid gap-2 rounded-xl border border-[var(--line)] bg-white p-4" :data-testid="`suggestion-${item.id}`">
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
            <Button variant="outline" class="w-fit" data-testid="retailor" @click="showRetailor = true">重新定制</Button>
          </section>
        </div>

        <aside class="a4-col min-w-0 max-w-full">
          <A4Fit v-if="previewResume">
            <A4Preview :resume="previewResume" />
          </A4Fit>
          <p v-else class="text-sm text-[var(--muted)]">开始定制后，这里会显示审核预览。导出第一个版本后才能记录投递。</p>
          <div class="mt-3 grid gap-2 no-print">
            <Button v-if="draft" data-testid="export-job" :loading="exporting" :disabled="savingDecision" @click="exportJob">
              导出 PDF（保存 V{{ nextVersionNo }} 快照）
            </Button>
            <Button v-if="versions.length" variant="outline" data-testid="record-application" @click="openApplication">
              {{ application ? "更正投递记录" : "记录投递" }}
            </Button>
          </div>
          <section v-if="versions.length" class="no-print mt-3 grid gap-2" data-testid="version-list">
            <h3 class="text-sm font-semibold">历史版本</h3>
            <div v-for="item in versions" :key="item.id" class="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>V{{ item.versionNo }} · {{ formatLocalTime(item.createdAt) }}</span>
              <Button size="sm" variant="outline" :data-testid="`reprint-v${item.versionNo}`" @click="reprint(item)">重印</Button>
            </div>
          </section>
        </aside>
      </div>
    </template>

    <Dialog v-model:open="showJdEditor" title="编辑 JD" :fullscreen="isNarrow">
      <Textarea v-model="jdText" :rows="8" data-testid="job-detail-jd" />
      <template #footer>
        <Button variant="outline" @click="showJdEditor = false">取消</Button>
        <Button data-testid="confirm-jd-update" :disabled="!jdChanged" @click="saveJd">确认更新正文</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="showRetailor" title="重新定制">
      <p class="text-sm leading-7">重新定制会替换当前手改和审核结果，新建议会回到待处理。母版本身不会被改写。</p>
      <template #footer>
        <Button variant="outline" @click="showRetailor = false">取消</Button>
        <Button data-testid="confirm-retailor" @click="confirmRetailor">确认替换并重新定制</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="showApply" title="记录投递" :fullscreen="isNarrow" pinned>
      <template #toolbar>
        <p class="text-sm">请确认实际投出的版本和日期。确认前不会写入 Notion。</p>
        <p class="text-sm" data-testid="apply-job-label">{{ job?.company }} · {{ job?.title }}</p>
        <select v-model="applyVersionId" data-testid="apply-version" class="h-9 rounded-md border border-[var(--line)] px-3 text-sm">
          <option v-for="item in versions" :key="item.id" :value="item.id">V{{ item.versionNo }}</option>
        </select>
        <Input v-model="applyDate" data-testid="apply-date" />
      </template>
      <A4Preview v-if="selectedApplyResume" :resume="selectedApplyResume" />
      <template #footer>
        <Button variant="outline" @click="showApply = false">取消</Button>
        <Button data-testid="confirm-application" @click="confirmApplication">确认记录</Button>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  applyDecisions,
  beijingToday,
  findResumePlaceholders,
  jobProgressLabel,
  jobProgressStep,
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
import A4Fit from "../components/A4Fit.vue";
import A4Preview from "../components/A4Preview.vue";
import { api } from "../api";
import { diffParts } from "../diff-parts";
import { sourceLabel } from "../source-label";
import { statusPillClass } from "../status-pill";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const props = defineProps<{ jobId: string; collapsed: boolean }>();
const emit = defineEmits<{ changed: []; back: []; "toggle-collapse": [] }>();

const job = ref<Job | null>(null);
const jdText = ref("");
const error = ref("");
const hint = ref("");
const analyzing = ref(false);
const tailoring = ref(false);
const exporting = ref(false);
const savingDecision = ref(false);
let pendingDecisionWrites = 0;
// 审核保存和导出必须排队。采纳还没写进草稿时如果立刻导出，会拿旧 revision 去建版本，结果不是冲突失败就是快照仍是旧内容。
let draftWriteChain = Promise.resolve();

function enqueueDraftWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = draftWriteChain.then(task, task);
  draftWriteChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
const resumes = ref<ResumeRecord[]>([]);
const resumeId = ref("");
const draft = ref<DraftRecord | null>(null);
const versions = ref<ResumeVersion[]>([]);
const application = ref<ApplicationRecord | null>(null);
const snapshot = ref<Resume | null>(null);
const editingId = ref("");
const editText = ref("");
const showApply = ref(false);
const showJdEditor = ref(false);
const showRetailor = ref(false);
const applyVersionId = ref("");
const applyDate = ref(beijingToday());
const selectedCandidateId = ref("");
const isNarrow = computed(() => window.innerWidth <= 760);
const jdChanged = computed(() => Boolean(job.value && jdText.value !== job.value.jdText));
const previewResume = computed(() => snapshot.value ?? draft.value?.preview ?? null);
const selectedApplyResume = computed(() => versions.value.find((item) => item.id === applyVersionId.value)?.body ?? null);
const nextVersionNo = computed(() => (job.value?.latestVersionNo ?? 0) + 1);
const flowSteps = ["收藏", "分析", "定制审核", "导出", "已投递"];
const currentStep = computed(() => (job.value ? jobProgressStep(job.value.progressStatus) : 1));

/** 这一步是否已经走过。已投递时最后一步也算完成，和原型步骤条一致。 */
function isFlowStepDone(index: number) {
  return currentStep.value > index || (job.value?.progressStatus === "applied" && index === 4);
}

/** 圆圈里画对勾：只有真正完成的步骤才换掉数字。 */
function isFlowStepChecked(index: number) {
  return currentStep.value > index;
}

const statusLabel = computed(() =>
  job.value
    ? jobProgressLabel(job.value.progressStatus, {
        latestVersionNo: job.value.latestVersionNo,
        applicationVersionNo: job.value.application?.versionNo ?? null,
      })
    : "",
);

let loadSeq = 0;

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
  const seq = ++loadSeq;
  error.value = "";
  try {
    const nextJob = await api<Job>(`/api/jobs/${props.jobId}`);
    const nextResumes = await api<ResumeRecord[]>("/api/resumes");
    let nextDraft: DraftRecord | null = null;
    if (nextJob.hasDraft) {
      nextDraft = await api<DraftRecord>(`/api/jobs/${nextJob.id}/draft`);
    }
    const nextVersions = await api<ResumeVersion[]>(`/api/jobs/${nextJob.id}/versions`);
    let nextApplication: ApplicationRecord | null = null;
    if (nextJob.appliedDate) {
      nextApplication = await api<ApplicationRecord>(`/api/jobs/${nextJob.id}/application`);
    }
    // 切换岗位时，旧请求如果后到，不能盖住当前详情。
    if (seq !== loadSeq) return;
    job.value = nextJob;
    jdText.value = nextJob.jdText;
    resumes.value = nextResumes;
    resumeId.value = nextResumes.find((item) => item.isDefault)?.id ?? nextResumes[0]?.id ?? "";
    draft.value = nextDraft;
    versions.value = nextVersions;
    application.value = nextApplication;
    selectedCandidateId.value = nextApplication?.candidates?.[0]?.pageId ?? "";
    snapshot.value = null;
  } catch (err) {
    if (seq !== loadSeq) return;
    error.value = err instanceof Error ? err.message : "无法读取岗位";
  }
}

function openJdEditor() {
  jdText.value = job.value?.jdText ?? "";
  showJdEditor.value = true;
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
    showJdEditor.value = false;
    emit("changed");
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
    await load();
    hint.value = "已完成岗位摘要。尚未开始定制。";
    emit("changed");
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
    await load();
    emit("changed");
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "定制失败，已保留原来的手改";
  } finally {
    tailoring.value = false;
    showRetailor.value = false;
  }
}

async function confirmRetailor() {
  await startTailor();
}

async function persistDecisions(update: (current: Record<string, Decision>) => Record<string, Decision>) {
  if (!job.value || !draft.value) return;
  pendingDecisionWrites += 1;
  savingDecision.value = true;
  try {
    await enqueueDraftWrite(async () => {
      if (!job.value || !draft.value) return;
      const decisions = update(draft.value.decisions);
      draft.value = await api<DraftRecord>(`/api/jobs/${job.value.id}/draft`, {
        method: "PATCH",
        body: JSON.stringify({
          revision: draft.value.revision,
          decisions: JSON.parse(JSON.stringify(decisions)),
        }),
      });
      snapshot.value = null;
      await load();
      emit("changed");
    });
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "保存失败";
    throw err;
  } finally {
    pendingDecisionWrites -= 1;
    if (pendingDecisionWrites === 0) savingDecision.value = false;
  }
}

async function setDecision(id: string, decision: Decision) {
  if (!draft.value) return;
  await persistDecisions((current) => ({ ...current, [id]: decision }));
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
    await draftWriteChain;
    if (!job.value || !draft.value) return;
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
    await load();
    emit("changed");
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
    showApply.value = false;
    notify("success", "已记录投递。接下来才会尝试同步 Notion。");
    try {
      application.value = await api<ApplicationRecord>(`/api/applications/${application.value.id}/sync`, {
        method: "POST",
        body: JSON.stringify({ revision: application.value.revision }),
      });
    } catch {
      // 同步失败不影响已经落库的投递记录。
    }
    await load();
    emit("changed");
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "记录投递失败";
  }
}

function syncStateLabel(state: ApplicationRecord["syncState"]) {
  return {
    pending: "待同步",
    syncing: "同步中",
    synced: "已同步",
    failed: "同步失败",
    needs_check: "需核对",
    unconfigured: "未配置",
  }[state];
}

async function retrySync() {
  if (!application.value) return;
  try {
    application.value = await api<ApplicationRecord>(`/api/applications/${application.value.id}/sync`, {
      method: "POST",
      body: JSON.stringify({ revision: application.value.revision }),
    });
    await load();
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "同步失败，本地投递记录仍保留";
  }
}

async function resolveSync(action: "link" | "create") {
  if (!application.value) return;
  try {
    application.value = await api<ApplicationRecord>(`/api/applications/${application.value.id}/sync`, {
      method: "POST",
      body: JSON.stringify({
        revision: application.value.revision,
        resolution: action === "link" ? { action: "link", pageId: selectedCandidateId.value } : { action: "create" },
      }),
    });
    await load();
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "核对失败，请重试";
  }
}

watch(
  () => props.jobId,
  () => {
    hint.value = "";
    void load();
  },
  { immediate: true },
);
</script>

<style scoped>
.flow {
  display: flex;
  align-items: center;
  overflow-x: auto;
  margin: 18px 0;
  padding: 13px 16px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: #f7f9fa;
}
.flow .st {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
  white-space: nowrap;
}
.flow .st i {
  display: flex;
  width: 23px;
  height: 23px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1.5px solid #c4ced7;
  border-radius: 50%;
  background: #fff;
  font-style: normal;
  font-size: 11.5px;
  line-height: 1;
}
.flow .flow-check {
  display: block;
}
.flow .st.done {
  color: var(--ink);
  font-weight: 600;
}
.flow .st.done i {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
}
/* 相邻步骤之间的灰线，flex:1 把五个节点均匀撑满整行。颜色跟原型 .bar 一致。 */
.flow .bar {
  flex: 1;
  height: 1.5px;
  min-width: 12px;
  margin: 0 12px;
  background: #d8dfe5;
}
.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 302px);
  gap: 18px;
  align-items: start;
  min-width: 0;
}
.a4-col {
  position: sticky;
  top: 18px;
  min-width: 0;
  max-width: 100%;
}
@media (max-width: 1180px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .a4-col {
    position: static;
    max-width: 100%;
  }
}
@media (max-width: 760px) {
  .flow {
    flex-wrap: wrap;
    overflow-x: visible;
    gap: 8px 10px;
    padding: 10px 12px;
  }
  .flow .st {
    white-space: nowrap;
  }
  /* 手机换行后横线会对不齐，直接藏掉，靠紧凑间距把五步都留在 375px 里。 */
  .flow .bar {
    display: none;
  }
}
</style>
