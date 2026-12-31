<template>
  <section>
    <div class="header">
      <h1>岗位库</h1>
      <el-button type="primary" data-testid="open-create-job" @click="showForm = true">手动新增</el-button>
    </div>
    <el-input
      v-model="query"
      data-testid="job-search"
      placeholder="搜索公司或岗位"
      clearable
      @change="load"
    />
    <el-alert v-if="error" :title="error" type="error" show-icon class="block" />
    <el-empty v-if="!loading && jobs.length === 0" description="还没有收藏岗位" />
    <el-table v-else :data="jobs" class="block" data-testid="job-table" @row-click="openJob">
      <el-table-column prop="company" label="公司" />
      <el-table-column prop="title" label="岗位" />
      <el-table-column prop="source" label="来源" />
      <el-table-column prop="updatedAt" label="最近保存" />
      <el-table-column prop="appliedDate" label="投递日期" />
    </el-table>

    <el-dialog v-model="showForm" title="手动新增岗位" width="560px">
      <el-form label-width="88px">
        <el-form-item label="公司">
          <el-input v-model="form.company" data-testid="job-company" />
        </el-form-item>
        <el-form-item label="岗位">
          <el-input v-model="form.title" data-testid="job-title" />
        </el-form-item>
        <el-form-item label="JD 正文">
          <el-input v-model="form.jdText" data-testid="job-jd" type="textarea" :rows="6" />
        </el-form-item>
        <el-form-item label="来源链接">
          <el-input v-model="form.sourceUrl" data-testid="job-url" />
        </el-form-item>
        <el-form-item label="来源">
          <el-input v-model="form.source" data-testid="job-source" />
        </el-form-item>
      </el-form>
      <p v-if="saveHint" class="hint">{{ saveHint }}</p>
      <template #footer>
        <el-button @click="showForm = false">取消</el-button>
        <el-button type="primary" data-testid="save-job" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import type { Job, JobSaveResult } from "@boring-ai-resume/shared";
import { api } from "../api";

const router = useRouter();
const jobs = ref<Job[]>([]);
const query = ref("");
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const saveHint = ref("");
const showForm = ref(false);
const form = reactive({
  company: "",
  title: "",
  jdText: "",
  sourceUrl: "",
  source: "manual",
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const suffix = query.value ? `?q=${encodeURIComponent(query.value)}` : "";
    jobs.value = await api<Job[]>(`/api/jobs${suffix}`);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取岗位库";
  } finally {
    loading.value = false;
  }
}

async function save() {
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
        sourceUrl: form.sourceUrl || undefined,
      }),
    });
    if (result.duplicate) {
      saveHint.value = result.jdChanged
        ? "已找到同一岗位。正文有变化，请打开详情后确认是否更新。"
        : "该岗位已收藏，没有新建重复记录。";
    } else if (result.similar.length > 0) {
      saveHint.value = "没有可靠职位链接，已新建记录。发现公司与岗位名相似的旧记录，请自行核对。";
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
  void load();
});
</script>

<style scoped>
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.block {
  margin-top: 16px;
}
.hint {
  color: #92400e;
}
</style>
