<template>
  <section class="grid gap-4">
    <div class="no-print flex flex-wrap items-center justify-between gap-3">
      <Button variant="ghost" class="px-0" @click="$router.push('/resumes')">返回我的简历</Button>
      <div class="flex flex-wrap gap-2">
        <Button data-testid="save-resume" :loading="saving" @click="save">保存母版</Button>
        <Button variant="outline" data-testid="print-resume" @click="printResume">打印 / 导出</Button>
      </div>
    </div>
    <Alert v-if="error" variant="error" class="no-print">{{ error }}</Alert>
    <p v-if="hint" class="no-print text-sm text-amber-800" data-testid="resume-hint">{{ hint }}</p>
    <p v-if="pageHint" class="no-print text-sm text-amber-800" data-testid="page-hint">{{ pageHint }}</p>

    <div v-if="resume" class="no-print grid gap-3 rounded-xl border border-neutral-200 bg-white p-4">
      <div class="grid gap-2">
        <Label required>母版名称</Label>
        <Input v-model="name" data-testid="resume-name" />
      </div>
      <div class="grid gap-2">
        <Label>姓名</Label>
        <Input v-model="resume.basics.name" data-testid="resume-basics-name" />
      </div>
      <div class="grid gap-2">
        <Label>电话</Label>
        <Input v-model="resume.basics.phone" />
      </div>
      <div class="grid gap-2">
        <Label>邮箱</Label>
        <Input v-model="resume.basics.email" />
      </div>
      <div class="grid gap-2">
        <Label>摘要</Label>
        <Textarea v-model="resume.summary" :rows="3" data-testid="resume-summary" data-placeholder-id="summary" />
      </div>
      <div class="grid gap-2">
        <Label>技能（每行一项）</Label>
        <Textarea
          :model-value="resume.skills.map((item) => item.text).join('\n')"
          :rows="3"
          @update:model-value="updateSkills"
        />
      </div>
      <div v-for="section in resume.education" :key="section.id" class="grid gap-2 rounded-lg border border-neutral-200 p-3">
        <Input v-model="section.title" />
        <Input v-model="section.role" placeholder="学历" />
        <Textarea
          v-for="bullet in section.bullets"
          :key="bullet.id"
          v-model="bullet.text"
          :rows="2"
          :data-placeholder-id="bullet.id"
        />
      </div>
      <div class="grid gap-2">
        <Label>目标页数</Label>
        <div class="flex gap-4 text-sm">
          <label class="flex items-center gap-2"><input v-model="resume.pageTarget" type="radio" :value="1" /> 1 页</label>
          <label class="flex items-center gap-2"><input v-model="resume.pageTarget" type="radio" :value="2" /> 2 页</label>
        </div>
      </div>
      <div v-for="section in resume.work" :key="section.id" class="grid gap-2 rounded-lg border border-neutral-200 p-3">
        <Input v-model="section.title" />
        <Textarea
          v-for="bullet in section.bullets"
          :key="bullet.id"
          v-model="bullet.text"
          :rows="2"
          :data-testid="`bullet-${bullet.id}`"
          :data-placeholder-id="bullet.id"
        />
      </div>
      <div v-for="section in resume.projects" :key="section.id" class="grid gap-2 rounded-lg border border-neutral-200 p-3">
        <Input v-model="section.title" />
        <Textarea
          v-for="bullet in section.bullets"
          :key="bullet.id"
          v-model="bullet.text"
          :rows="2"
          :data-placeholder-id="bullet.id"
        />
      </div>
    </div>

    <A4Preview v-if="resume" :resume="resume" />
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { findResumePlaceholders, type Resume, type ResumeRecord } from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import A4Preview from "../components/A4Preview.vue";
import { api } from "../api";
import { notify } from "../toast";

const route = useRoute();
const router = useRouter();
const resume = ref<Resume | null>(null);
const record = ref<ResumeRecord | null>(null);
const name = ref("未命名母版");
const error = ref("");
const hint = ref("");
const pageHint = ref("");
const saving = ref(false);

async function load() {
  try {
    if (route.params.id === "draft") {
      const raw = sessionStorage.getItem("resume-draft");
      if (!raw) {
        error.value = "没有待确认的预览，请重新导入或生成。";
        return;
      }
      const draft = JSON.parse(raw) as { name: string; body: Resume };
      name.value = draft.name;
      resume.value = draft.body;
      return;
    }
    record.value = await api<ResumeRecord>(`/api/resumes/${route.params.id}`);
    name.value = record.value.name;
    resume.value = record.value.body;
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取母版";
  }
}

function updateSkills(value: string) {
  if (!resume.value) return;
  resume.value.skills = value
    .split("\n")
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, index) => ({ id: resume.value?.skills[index]?.id ?? `skill-${index + 1}`, text }));
}

async function save() {
  if (!resume.value) return;
  if (!name.value.trim()) {
    hint.value = "请填写母版名称";
    return;
  }
  saving.value = true;
  hint.value = "";
  try {
    if (record.value) {
      record.value = await api<ResumeRecord>(`/api/resumes/${record.value.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: name.value.trim(), body: resume.value, revision: record.value.revision }),
      });
    } else {
      record.value = await api<ResumeRecord>("/api/resumes", {
        method: "POST",
        body: JSON.stringify({ name: name.value.trim(), body: resume.value }),
      });
      sessionStorage.removeItem("resume-draft");
      await router.replace(`/resumes/${record.value.id}`);
    }
    notify("success", "母版已保存");
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "保存失败";
  } finally {
    saving.value = false;
  }
}

watch(
  resume,
  () => {
    // 用户改过正文后，清掉上一次打印留下的占位符提示。
    if (hint.value.includes("占位符")) {
      hint.value = "";
    }
  },
  { deep: true },
);

async function printResume() {
  if (!resume.value) return;
  hint.value = "";
  const hits = findResumePlaceholders(resume.value);
  if (hits.length > 0) {
    hint.value = `还有未处理的占位符：${hits[0]?.text}。请先修改或删除后再打印。`;
    const target = document.querySelector(`[data-placeholder-id="${hits[0]?.targetId}"]`);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  await nextTick();
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  const preview = document.querySelector("[data-testid='a4-preview']") as HTMLElement | null;
  if (preview) {
    const pages = preview.scrollHeight / ((preview.clientWidth / 210) * 297);
    pageHint.value = pages > 2.05 ? "内容已超过两页，建议精简后再投递。仍可继续打印。" : "";
  }
  notify("info", "已打开打印窗口。母版打印不会创建投递记录。");
  window.print();
}

onMounted(() => {
  void load();
});
</script>
