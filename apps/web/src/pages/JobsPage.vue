<template>
  <section class="grid min-w-0 max-w-full gap-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-[27px] font-semibold">岗位库</h1>
      </div>
      <Button data-testid="open-create-job" @click="openCreate">手动新增</Button>
    </div>

    <OnboardingCard
      v-if="showOnboarding"
      :class="{ 'hide-on-mobile-detail': Boolean(selectedId) }"
      :has-master="hasMaster"
      :has-fresh-job="hasFreshJob"
    />

    <div
      class="flex flex-wrap gap-2"
      :class="{ 'hide-on-mobile-detail': Boolean(selectedId) }"
      data-testid="job-status-filters"
    >
      <button
        class="chip"
        :class="filter === 'all' ? 'on' : ''"
        type="button"
        data-testid="filter-all"
        @click="filter = 'all'"
      >
        全部 <b>{{ jobs.length }}</b>
      </button>
      <button
        v-for="item in visibleFilters"
        :key="item.status"
        class="chip"
        :class="filter === item.status ? 'on' : ''"
        type="button"
        :data-testid="`filter-${item.status}`"
        @click="filter = item.status"
      >
        {{ item.label }} <b>{{ item.count }}</b>
      </button>
    </div>

    <Alert v-if="error" variant="error">{{ error }}</Alert>

    <div
      class="jobs-layout"
      :class="{ collapsed, 'detail-open': Boolean(selectedId) }"
      data-testid="jobs-master-detail"
    >
      <div class="job-col">
        <Input v-model="query" data-testid="job-search" placeholder="搜索公司或岗位" />
        <div
          v-if="!loading && filteredJobs.length === 0"
          data-testid="job-empty"
          class="rounded-2xl border border-dashed border-[var(--line)] bg-white px-4 py-10 text-center text-sm text-[var(--muted)]"
        >
          {{ query.trim() || filter !== "all" ? "没有找到匹配的岗位" : "还没有收藏岗位" }}
        </div>
        <div v-else class="grid gap-2.5" data-testid="job-list">
          <button
            v-for="job in filteredJobs"
            :key="job.id"
            class="job-card"
            :class="job.id === selectedId ? 'sel' : ''"
            type="button"
            :data-testid="`job-card-${job.id}`"
            @click="openJob(job.id)"
          >
            <span class="flex items-start justify-between gap-2">
              <strong>{{ job.company }}</strong>
              <span class="status-pill" :class="statusPillClass(job.progressStatus)" :data-status="job.progressStatus">{{ statusLabel(job) }}</span>
            </span>
            <span class="mt-0.5 block text-sm text-[var(--muted)]">{{ job.title }}</span>
            <span class="mt-2 flex flex-wrap gap-1.5 text-[11.5px] text-[var(--muted)]">
              <span v-if="job.salary" class="tag salary">{{ job.salary }}</span>
              <span v-if="job.city" class="tag">{{ job.city }}</span>
              <span class="tag">{{ sourceLabel(job.source) }}</span>
              <span class="tag">{{ formatLocalTime(job.updatedAt) }}</span>
              <span v-if="job.appliedDate" class="tag">投递 {{ job.appliedDate }}</span>
            </span>
          </button>
        </div>
      </div>

      <JobDetailPage
        v-if="selectedId"
        :job-id="selectedId"
        :collapsed="collapsed"
        @toggle-collapse="collapsed = !collapsed"
        @changed="reloadAfterChange"
        @back="backToList"
      />
      <div v-else class="card hidden p-8 text-sm text-[var(--muted)] min-[761px]:block">
        选择左侧岗位，或手动新增一份 JD。
      </div>
    </div>

    <Dialog v-model:open="showForm" title="手动新增岗位" :fullscreen="isNarrow">
      <div class="grid gap-2">
        <Label required>公司</Label>
        <Input v-model="form.company" data-testid="job-company" />
      </div>
      <div class="grid gap-2">
        <Label required>岗位</Label>
        <Input v-model="form.title" data-testid="job-title" />
      </div>
      <div class="grid gap-2 sm:grid-cols-2">
        <div class="grid gap-2">
          <Label>薪资</Label>
          <Input v-model="form.salary" data-testid="job-salary" />
        </div>
        <div class="grid gap-2">
          <Label>城市</Label>
          <Input v-model="form.city" data-testid="job-city" />
        </div>
      </div>
      <div class="grid gap-2">
        <Label required>JD 正文</Label>
        <Textarea v-model="form.jdText" data-testid="job-jd" :rows="6" />
      </div>
      <div class="grid gap-2">
        <Label>来源链接</Label>
        <Input v-model="form.sourceUrl" data-testid="job-url" placeholder="可选，需以 http:// 或 https:// 开头" />
      </div>
      <div class="grid gap-2">
        <Label>来源</Label>
        <Input v-model="form.source" data-testid="job-source" />
      </div>
      <p v-if="saveHint" class="text-sm text-amber-800" data-testid="job-save-hint">{{ saveHint }}</p>
      <template #footer>
        <Button variant="outline" data-testid="cancel-job" @click="showForm = false">取消</Button>
        <Button data-testid="save-job" :loading="saving" @click="save">保存</Button>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import {
  isHttpUrl,
  jobProgressLabel,
  shouldShowOnboarding,
  HANDOFF_MESSAGE_SOURCE,
  readHandoffIdFromHash,
  type HandoffIntent,
  type HandoffJobPayload,
  type Job,
  type JobProgressStatus,
  type JobSaveResult,
  type ResumeRecord,
} from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import OnboardingCard from "../components/OnboardingCard.vue";
import { api } from "../api";
import { sourceLabel } from "../source-label";
import { statusPillClass } from "../status-pill";
import { formatLocalTime } from "../time";
import { notify } from "../toast";
import { refreshWorkspace } from "../workspace";
import JobDetailPage from "./JobDetailPage.vue";

const FILTER_ORDER: Array<{ status: JobProgressStatus; label: string }> = [
  { status: "pending_analysis", label: "待分析" },
  { status: "analysis_stale", label: "摘要过期" },
  { status: "analyzed", label: "已分析" },
  { status: "reviewing", label: "审核中" },
  { status: "ready_to_export", label: "待导出" },
  { status: "exported", label: "已导出" },
  { status: "applied", label: "已投递" },
];

const route = useRoute();
const router = useRouter();
const jobs = ref<Job[]>([]);
const resumes = ref<ResumeRecord[]>([]);
const query = ref("");
const filter = ref<"all" | JobProgressStatus>("all");
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const saveHint = ref("");
const showForm = ref(false);
const collapsed = ref(false);
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
// 桌面端打开岗位库时会自动进入第一条。如果这时用户已经点去别的页面，就不能再改路由，否则会把那次跳转顶掉。
const autoOpenEnabled = ref(true);
const isNarrow = computed(() => viewportWidth.value <= 760);
const selectedId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const hasMaster = computed(() => resumes.value.length > 0);
const hasFreshJob = computed(() => jobs.value.some((job) => Boolean(job.analysis) && !job.analysisStale));
const showOnboarding = computed(() => shouldShowOnboarding(resumes.value.length, jobs.value));
const form = reactive({
  company: "",
  title: "",
  jdText: "",
  sourceUrl: "",
  source: "手动粘贴",
  salary: "",
  city: "",
});

const visibleFilters = computed(() =>
  FILTER_ORDER.map((item) => ({
    ...item,
    count: jobs.value.filter((job) => job.progressStatus === item.status).length,
  })).filter((item) => item.count > 0),
);

const filteredJobs = computed(() =>
  jobs.value.filter((job) => filter.value === "all" || job.progressStatus === filter.value),
);

function statusLabel(job: Job) {
  return jobProgressLabel(job.progressStatus, {
    latestVersionNo: job.latestVersionNo,
    applicationVersionNo: job.application?.versionNo ?? null,
  });
}

function onResize() {
  viewportWidth.value = window.innerWidth;
}

function openCreate() {
  saveHint.value = "";
  form.company = "";
  form.title = "";
  form.jdText = "";
  form.sourceUrl = "";
  form.source = "手动粘贴";
  form.salary = "";
  form.city = "";
  showForm.value = true;
}

function validateForm(): string | null {
  if (!form.company.trim()) return "请填写公司";
  if (!form.title.trim()) return "请填写岗位";
  if (!form.jdText.trim()) return "请填写 JD 正文";
  if (form.sourceUrl.trim() && !isHttpUrl(form.sourceUrl.trim())) {
    return "来源链接必须是 http 或 https 地址";
  }
  return null;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const suffix = query.value.trim() ? `?q=${encodeURIComponent(query.value.trim())}` : "";
    jobs.value = await api<Job[]>(`/api/jobs${suffix}`);
    resumes.value = await api<ResumeRecord[]>("/api/resumes");
    await refreshWorkspace();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取岗位库";
  } finally {
    loading.value = false;
  }
}

async function reloadAfterChange() {
  await load();
}

async function save() {
  const localError = validateForm();
  if (localError) {
    saveHint.value = localError;
    return;
  }
  saving.value = true;
  saveHint.value = "";
  const pathWhenSaving = route.fullPath;
  try {
    const result = await api<JobSaveResult>("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        company: form.company,
        title: form.title,
        jdText: form.jdText,
        source: form.source.trim() || "手动粘贴",
        sourceUrl: form.sourceUrl.trim() || undefined,
        salary: form.salary.trim() || undefined,
        city: form.city.trim() || undefined,
      }),
    });
    if (result.duplicate) {
      notify(
        "info",
        result.jdChanged
          ? "该岗位已存在，已打开原记录。正文有变化，请确认是否更新。"
          : "该岗位已存在，已打开原记录",
      );
    } else if (result.similar.length > 0) {
      notify("warning", "没有可靠职位链接，已新建记录。发现公司与岗位名相似的旧记录，请自行核对。");
    } else {
      notify("success", "岗位已保存");
    }
    showForm.value = false;
    await load();
    // 保存期间如果用户已经点去别的页面，就不要再把路由推回新岗位详情。
    if (route.fullPath === pathWhenSaving) {
      await router.push(`/jobs/${result.job.id}`);
    }
  } catch (err) {
    saveHint.value = err instanceof Error ? err.message : "保存失败";
  } finally {
    saving.value = false;
  }
}

function openJob(id: string) {
  void router.push(`/jobs/${id}`);
}

function backToList() {
  void router.push("/jobs");
}

watch(query, () => {
  void load();
});

watch(visibleFilters, (items) => {
  // 当前选中的状态如果已经没有岗位，就回到全部，避免筛出空列表。
  if (filter.value !== "all" && !items.some((item) => item.status === filter.value)) {
    filter.value = "all";
  }
});

watch(
  () => [route.params.id, jobs.value.length, viewportWidth.value] as const,
  () => {
    if (!autoOpenEnabled.value) return;
    if (route.path !== "/jobs") return;
    if (!route.params.id && jobs.value[0] && viewportWidth.value > 760) {
      void router.replace(`/jobs/${jobs.value[0].id}`);
    }
  },
);

onBeforeRouteLeave((to) => {
  if (!to.path.startsWith("/jobs")) {
    autoOpenEnabled.value = false;
  }
});

onMounted(() => {
  window.addEventListener("resize", onResize);
  window.addEventListener("message", onHandoffMessage);
  void load();
  void consumePluginHandoff();
});

onUnmounted(() => {
  window.removeEventListener("resize", onResize);
  window.removeEventListener("message", onHandoffMessage);
});

function onHandoffMessage(event: MessageEvent) {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { source?: string; type?: string; id?: string } | null;
  if (data?.source === HANDOFF_MESSAGE_SOURCE && data.type === "HANDOFF_READY" && data.id) {
    void consumePluginHandoff(data.id);
  }
}

async function consumePluginHandoff(explicitId?: string) {
  const id = explicitId ?? readHandoffIdFromHash(window.location.hash);
  if (!id) {
    if (window.location.hash.startsWith("#import=")) {
      error.value = "插件移交编号无效。请从插件重新打开，或手动粘贴 JD。";
    }
    return;
  }
  const payload = await askExtension<{ ok: boolean; intent?: HandoffIntent; job?: HandoffJobPayload; message?: string }>(
    "HANDOFF_PEEK",
    id,
  );
  if (!payload?.ok || !payload.job) {
    error.value = payload?.message ?? "没有取回插件暂存的岗位。若刚登录，请从插件重新打开或手动粘贴。";
    return;
  }
  try {
    const result = await api<JobSaveResult>("/api/jobs", {
      method: "POST",
      body: JSON.stringify(payload.job),
    });
    if (payload.intent === "analyze") {
      await api(`/api/jobs/${result.job.id}/analyze`, {
        method: "POST",
        body: JSON.stringify({ jdRevision: result.job.jdRevision }),
      });
    }
    await askExtension("HANDOFF_ACK", id);
    history.replaceState(null, "", `/jobs/${result.job.id}`);
    if (result.duplicate) {
      notify("info", result.jdChanged ? "该岗位已存在，已打开原记录。正文有变化，请确认是否更新。" : "该岗位已存在，已打开原记录");
    } else if (result.similar.length > 0) {
      notify("warning", "没有可靠职位链接，已新建记录。发现公司与岗位名相似的旧记录，请自行核对。");
    } else {
      notify("success", payload.intent === "analyze" ? "岗位已保存并完成分析" : "岗位已保存");
    }
    await load();
    await router.replace(`/jobs/${result.job.id}`);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "保存插件移交的岗位失败";
  }
}

function askExtension<T>(type: "HANDOFF_PEEK" | "HANDOFF_ACK", id: string): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onResult);
      resolve(null);
    }, 2500);
    function onResult(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; id?: string; response?: T } | null;
      if (data?.source !== HANDOFF_MESSAGE_SOURCE || data.type !== `${type}_RESULT` || data.id !== id) return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onResult);
      resolve(data.response ?? null);
    }
    window.addEventListener("message", onResult);
    window.postMessage({ source: HANDOFF_MESSAGE_SOURCE, type, id }, window.location.origin);
  });
}
</script>

<style scoped>
.chip {
  border: 1px solid var(--line);
  border-radius: 99px;
  background: #fff;
  padding: 6px 13px;
  color: var(--muted);
  font-size: 13px;
}
.chip.on {
  border-color: var(--ink);
  background: var(--ink);
  color: #fff;
  font-weight: 600;
}
.jobs-layout {
  display: grid;
  grid-template-columns: 322px 1fr;
  gap: 16px;
  align-items: start;
}
.jobs-layout.collapsed {
  grid-template-columns: 1fr;
}
.jobs-layout.collapsed .job-col {
  display: none;
}
.job-col {
  display: grid;
  gap: 10px;
}
.job-card {
  display: grid;
  width: 100%;
  border: 1px solid var(--line);
  border-left: 4px solid transparent;
  border-radius: 14px;
  background: #fff;
  padding: 14px 15px;
  text-align: left;
}
.job-card.sel {
  border-left-color: var(--accent);
  box-shadow: 0 6px 18px rgb(21 34 46 / 7%);
}
.tag {
  border-radius: 6px;
  background: #f1f4f6;
  padding: 2px 7px;
}
.tag.salary {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
@media (max-width: 760px) {
  .jobs-layout {
    grid-template-columns: 1fr;
  }
  .jobs-layout.detail-open .job-col {
    display: none;
  }
  .hide-on-mobile-detail {
    display: none;
  }
}
</style>
