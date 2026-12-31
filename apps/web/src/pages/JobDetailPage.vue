<template>
  <section class="grid gap-4">
    <Button variant="ghost" class="w-fit px-0" @click="$router.push('/jobs')">返回岗位库</Button>
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <template v-else-if="job">
      <h1 class="text-2xl font-semibold leading-snug break-words">{{ job.company }} · {{ job.title }}</h1>
      <p class="text-sm text-neutral-500">来源：{{ job.source || "手动粘贴" }}　最近保存：{{ formatLocalTime(job.updatedAt) }}</p>
      <p v-if="job.sourceUrl" class="text-sm">
        原链接：
        <a :href="job.sourceUrl" target="_blank" rel="noreferrer" class="underline">{{ job.sourceUrl }}</a>
      </p>
      <Textarea v-model="jdText" :rows="12" data-testid="job-detail-jd" />
      <div>
        <Button
          data-testid="confirm-jd-update"
          :disabled="!jdChanged"
          @click="saveJd"
        >
          确认更新正文
        </Button>
      </div>
      <p v-if="hint" class="text-sm text-neutral-600">{{ hint }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import type { Job } from "@boring-ai-resume/shared";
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
    hint.value = "正文已更新。";
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "更新失败";
  }
}

onMounted(() => {
  void load();
});
</script>
