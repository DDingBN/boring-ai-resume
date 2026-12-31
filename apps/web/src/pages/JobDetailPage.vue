<template>
  <section>
    <el-button text @click="$router.push('/jobs')">返回岗位库</el-button>
    <el-alert v-if="error" :title="error" type="error" show-icon />
    <template v-else-if="job">
      <h1>{{ job.company }} · {{ job.title }}</h1>
      <p>来源：{{ job.source || "手动粘贴" }}　最近保存：{{ job.updatedAt }}</p>
      <p v-if="job.sourceUrl">原链接：{{ job.sourceUrl }}</p>
      <el-input v-model="jdText" type="textarea" :rows="12" data-testid="job-detail-jd" />
      <div class="actions">
        <el-button type="primary" data-testid="confirm-jd-update" @click="saveJd">确认更新正文</el-button>
      </div>
      <p v-if="hint">{{ hint }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import type { Job } from "@boring-ai-resume/shared";
import { api } from "../api";

const route = useRoute();
const job = ref<Job | null>(null);
const jdText = ref("");
const error = ref("");
const hint = ref("");

async function load() {
  try {
    job.value = await api<Job>(`/api/jobs/${route.params.id}`);
    jdText.value = job.value.jdText;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取岗位";
  }
}

async function saveJd() {
  if (!job.value) return;
  hint.value = "";
  try {
    job.value = await api<Job>(`/api/jobs/${job.value.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        jdText: jdText.value,
        revision: job.value.revision,
        confirmJdUpdate: true,
      }),
    });
    hint.value = "正文已更新。";
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "更新失败";
  }
}

onMounted(() => {
  void load();
});
</script>

<style scoped>
.actions {
  margin-top: 12px;
}
</style>
