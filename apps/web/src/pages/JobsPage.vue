<template>
  <section class="grid gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">岗位库</h1>
      <Button data-testid="open-create-job" @click="openCreate">手动新增</Button>
    </div>
    <Input
      v-model="query"
      data-testid="job-search"
      placeholder="搜索公司或岗位"
    />
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <div
      v-if="!loading && jobs.length === 0"
      data-testid="job-empty"
      class="rounded-lg border border-dashed border-neutral-200 bg-white px-4 py-10 text-center text-sm text-neutral-500"
    >
      {{ query.trim() ? "没有找到匹配的岗位" : "还没有收藏岗位" }}
    </div>
    <div v-else class="grid gap-3">
      <div class="hidden overflow-hidden rounded-lg border border-neutral-200 bg-white md:block">
        <table class="w-full text-left text-sm" data-testid="job-table">
          <thead class="bg-neutral-50 text-neutral-500">
            <tr>
              <th class="px-3 py-2 font-medium">公司</th>
              <th class="px-3 py-2 font-medium">岗位</th>
              <th class="px-3 py-2 font-medium">来源</th>
              <th class="px-3 py-2 font-medium">最近保存</th>
              <th class="px-3 py-2 font-medium">投递日期</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="job in jobs"
              :key="job.id"
              class="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50"
              @click="openJob(job)"
            >
              <td class="px-3 py-2">{{ job.company }}</td>
              <td class="px-3 py-2">{{ job.title }}</td>
              <td class="px-3 py-2">{{ sourceLabel(job.source) }}</td>
              <td class="px-3 py-2">{{ formatLocalTime(job.updatedAt) }}</td>
              <td class="px-3 py-2">{{ job.appliedDate || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="grid gap-3 md:hidden" data-testid="job-mobile-list">
        <button
          v-for="job in jobs"
          :key="job.id"
          class="grid gap-1 rounded-lg border border-neutral-200 bg-white p-3 text-left"
          type="button"
          @click="openJob(job)"
        >
          <strong>{{ job.company }} · {{ job.title }}</strong>
          <span class="text-sm text-neutral-500">来源：{{ sourceLabel(job.source) }}</span>
          <span class="text-sm text-neutral-500">最近保存：{{ formatLocalTime(job.updatedAt) }}</span>
          <span class="text-sm text-neutral-500">投递日期：{{ job.appliedDate || "—" }}</span>
        </button>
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
import { useRouter } from "vue-router";
import { isHttpUrl, type Job, type JobSaveResult } from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "../api";
import { sourceLabel } from "../source-label";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const router = useRouter();
const jobs = ref<Job[]>([]);
const query = ref("");
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const saveHint = ref("");
const showForm = ref(false);
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
const isNarrow = computed(() => viewportWidth.value <= 480);
const form = reactive({
  company: "",
  title: "",
  jdText: "",
  sourceUrl: "",
  source: "manual",
});

function onResize() {
  viewportWidth.value = window.innerWidth;
}

function openCreate() {
  saveHint.value = "";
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
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取岗位库";
  } finally {
    loading.value = false;
  }
}

async function save() {
  const localError = validateForm();
  if (localError) {
    saveHint.value = localError;
    return;
  }
  saving.value = true;
  saveHint.value = "";
  try {
    const result = await api<JobSaveResult>("/api/jobs", {
      method: "POST",
      body: JSON.stringify({
        company: form.company,
        title: form.title,
        jdText: form.jdText,
        source: form.source || undefined,
        sourceUrl: form.sourceUrl.trim() || undefined,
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
    await router.push(`/jobs/${result.job.id}`);
  } catch (err) {
    saveHint.value = err instanceof Error ? err.message : "保存失败";
  } finally {
    saving.value = false;
  }
}

function openJob(row: Job) {
  void router.push(`/jobs/${row.id}`);
}

watch(query, () => {
  void load();
});

onMounted(() => {
  window.addEventListener("resize", onResize);
  void load();
});

onUnmounted(() => {
  window.removeEventListener("resize", onResize);
});
</script>
