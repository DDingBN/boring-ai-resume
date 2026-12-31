<template>
  <section class="grid gap-4">
    <Button variant="ghost" class="no-print w-fit px-0" @click="$router.push('/jobs')">返回岗位库</Button>
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <template v-else-if="job">
      <h1 class="text-2xl font-semibold leading-snug break-words">{{ job.company }} · {{ job.title }}</h1>
      <p class="text-sm text-neutral-500">来源：{{ job.source || "手动粘贴" }}　最近保存：{{ formatLocalTime(job.updatedAt) }}</p>
      <p v-if="job.sourceUrl" class="text-sm">
        原链接：
        <a :href="job.sourceUrl" target="_blank" rel="noreferrer" class="underline">{{ job.sourceUrl }}</a>
      </p>
      <Textarea v-model="jdText" :rows="12" data-testid="job-detail-jd" />
      <div class="no-print flex flex-wrap gap-2">
        <Button
          data-testid="confirm-jd-update"
          :disabled="!jdChanged"
          @click="saveJd"
        >
          确认更新正文
        </Button>
        <Button data-testid="analyze-jd" :loading="analyzing" @click="analyze">分析 JD</Button>
      </div>
      <p v-if="hint" class="text-sm text-neutral-600">{{ hint }}</p>

      <section v-if="job.analysis" class="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4" data-testid="jd-analysis">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold">岗位摘要</h2>
          <Button variant="ghost" size="sm" class="no-print" @click="showJd = !showJd">{{ showJd ? "收起原文" : "查看原文" }}</Button>
        </div>
        <Alert v-if="job.analysisStale" variant="error" data-testid="analysis-stale">
          正文已更新，旧摘要已过期。请重新分析后再定制。
        </Alert>
        <pre v-if="showJd" class="whitespace-pre-wrap rounded-md bg-neutral-50 p-3 text-sm">{{ job.jdText }}</pre>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">岗位职责</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.duties" :key="item">{{ item }}</li>
            <li v-if="job.analysis.duties.length === 0" class="list-none pl-0 text-neutral-500">JD 未写明职责</li>
          </ul>
        </div>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">明确要求</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.required" :key="item">{{ item }}</li>
            <li v-if="job.analysis.required.length === 0" class="list-none pl-0 text-neutral-500">JD 未写明硬性要求</li>
          </ul>
        </div>
        <div>
          <h3 class="text-sm font-medium text-neutral-500">加分项</h3>
          <ul class="mt-1 list-disc pl-5 text-sm">
            <li v-for="item in job.analysis.preferred" :key="item">{{ item }}</li>
            <li v-if="job.analysis.preferred.length === 0" class="list-none pl-0 text-neutral-500">JD 未写明加分项</li>
          </ul>
        </div>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import type { Analysis, Job } from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "../api";
import { formatLocalTime } from "../time";

const route = useRoute();
const job = ref<Job | null>(null);
const jdText = ref("");
const error = ref("");
const hint = ref("");
const analyzing = ref(false);
const showJd = ref(false);
const jdChanged = computed(() => Boolean(job.value && jdText.value !== job.value.jdText));

async function load() {
  try {
    job.value = await api<Job>(`/api/jobs/${route.params.id}`);
    jdText.value = job.value.jdText;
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
      body: JSON.stringify({
        jdText: jdText.value,
        revision: job.value.revision,
        confirmJdUpdate: true,
      }),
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

onMounted(() => {
  void load();
});
</script>
