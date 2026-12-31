<template>
  <section>
    <div class="header">
      <h1>岗位库</h1>
      <el-button type="primary" data-testid="open-create-job" @click="openCreate">手动新增</el-button>
    </div>
    <el-input
      v-model="query"
      data-testid="job-search"
      placeholder="搜索公司或岗位"
      clearable
      @input="load"
      @clear="load"
    />
    <el-alert v-if="error" :title="error" type="error" show-icon class="block" />
    <el-empty
      v-if="!loading && jobs.length === 0"
      data-testid="job-empty"
      :description="query.trim() ? '没有找到匹配的岗位' : '还没有收藏岗位'"
    />
    <div v-else class="block">
      <el-table
        :data="jobs"
        class="desktop-table"
        data-testid="job-table"
        @row-click="openJob"
      >
        <el-table-column prop="company" label="公司" min-width="120" />
        <el-table-column prop="title" label="岗位" min-width="120" />
        <el-table-column prop="source" label="来源" width="100" />
        <el-table-column label="最近保存" min-width="160">
          <template #default="{ row }">{{ formatLocalTime(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="投递日期" width="120">
          <template #default="{ row }">{{ row.appliedDate || "—" }}</template>
        </el-table-column>
      </el-table>
      <div class="mobile-list" data-testid="job-mobile-list">
        <button
          v-for="job in jobs"
          :key="job.id"
          class="job-card"
          type="button"
          @click="openJob(job)"
        >
          <strong>{{ job.company }} · {{ job.title }}</strong>
          <span>来源：{{ job.source || "手动粘贴" }}</span>
          <span>最近保存：{{ formatLocalTime(job.updatedAt) }}</span>
        </button>
      </div>
    </div>

    <el-dialog
      v-model="showForm"
      title="手动新增岗位"
      class="job-dialog"
      width="560px"
      :fullscreen="isNarrow"
    >
      <el-form label-position="top">
        <el-form-item label="公司" required>
          <el-input v-model="form.company" data-testid="job-company" />
        </el-form-item>
        <el-form-item label="岗位" required>
          <el-input v-model="form.title" data-testid="job-title" />
        </el-form-item>
        <el-form-item label="JD 正文" required>
          <el-input v-model="form.jdText" data-testid="job-jd" type="textarea" :rows="6" />
        </el-form-item>
        <el-form-item label="来源链接">
          <el-input v-model="form.sourceUrl" data-testid="job-url" placeholder="可选，需以 http:// 或 https:// 开头" />
        </el-form-item>
        <el-form-item label="来源">
          <el-input v-model="form.source" data-testid="job-source" />
        </el-form-item>
      </el-form>
      <p v-if="saveHint" class="hint" data-testid="job-save-hint">{{ saveHint }}</p>
      <template #footer>
        <el-button data-testid="cancel-job" @click="showForm = false">取消</el-button>
        <el-button type="primary" data-testid="save-job" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { isHttpUrl, type Job, type JobSaveResult } from "@boring-ai-resume/shared";
import { api } from "../api";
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

onMounted(() => {
  window.addEventListener("resize", onResize);
  void load();
});

onUnmounted(() => {
  window.removeEventListener("resize", onResize);
});
</script>

<style scoped>
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.header h1 {
  margin: 0;
  font-size: 24px;
}
.block {
  margin-top: 16px;
}
.hint {
  color: #92400e;
}
.mobile-list {
  display: none;
}
.job-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  margin-bottom: 12px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}
@media (max-width: 640px) {
  .desktop-table {
    display: none;
  }
  .mobile-list {
    display: block;
  }
  .header h1 {
    font-size: 22px;
  }
}
</style>

<style>
.job-dialog {
  max-width: calc(100vw - 24px);
}
</style>
