<template>
  <section>
    <div class="header no-print">
      <el-button text @click="$router.push('/resumes')">返回我的简历</el-button>
      <div class="actions">
        <el-button data-testid="save-resume" type="primary" :loading="saving" @click="save">保存母版</el-button>
        <el-button data-testid="print-resume" @click="printResume">打印 / 导出</el-button>
      </div>
    </div>
    <el-alert v-if="error" :title="error" type="error" show-icon class="no-print" />
    <p v-if="hint" class="hint no-print" data-testid="resume-hint">{{ hint }}</p>
    <p v-if="pageHint" class="hint no-print" data-testid="page-hint">{{ pageHint }}</p>

    <div class="editor no-print" v-if="resume">
      <el-form label-position="top">
        <el-form-item label="母版名称" required>
          <el-input v-model="name" data-testid="resume-name" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="resume.basics.name" data-testid="resume-basics-name" />
        </el-form-item>
        <el-form-item label="电话">
          <el-input v-model="resume.basics.phone" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="resume.basics.email" />
        </el-form-item>
        <el-form-item label="摘要">
          <el-input v-model="resume.summary" type="textarea" :rows="3" data-testid="resume-summary" data-placeholder-id="summary" />
        </el-form-item>
        <el-form-item label="技能（每行一项）">
          <el-input
            :model-value="resume.skills.map((item) => item.text).join('\n')"
            type="textarea"
            :rows="3"
            @update:model-value="updateSkills"
          />
        </el-form-item>
        <div v-for="section in resume.education" :key="section.id" class="card">
          <el-input v-model="section.title" />
          <el-input v-model="section.role" placeholder="学历" />
          <el-input
            v-for="bullet in section.bullets"
            :key="bullet.id"
            v-model="bullet.text"
            class="block"
            :data-placeholder-id="bullet.id"
          />
        </div>
        <el-form-item label="目标页数">
          <el-radio-group v-model="resume.pageTarget">
            <el-radio :value="1">1 页</el-radio>
            <el-radio :value="2">2 页</el-radio>
          </el-radio-group>
        </el-form-item>
        <div v-for="section in resume.work" :key="section.id" class="card">
          <el-input v-model="section.title" />
          <el-input
            v-for="bullet in section.bullets"
            :key="bullet.id"
            v-model="bullet.text"
            class="block"
            :data-testid="`bullet-${bullet.id}`"
            :data-placeholder-id="bullet.id"
          />
        </div>
        <div v-for="section in resume.projects" :key="section.id" class="card">
          <el-input v-model="section.title" />
          <el-input
            v-for="bullet in section.bullets"
            :key="bullet.id"
            v-model="bullet.text"
            class="block"
            :data-placeholder-id="bullet.id"
          />
        </div>
      </el-form>
    </div>

    <A4Preview v-if="resume" :resume="resume" />
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { findResumePlaceholders, type Resume, type ResumeRecord } from "@boring-ai-resume/shared";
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

async function printResume() {
  if (!resume.value) return;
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

<style scoped>
.header, .actions { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.editor { margin: 16px 0; }
.card { margin-top: 12px; padding: 12px; background: #fff; border: 1px solid #e5e7eb; }
.block { margin-top: 8px; }
.hint { color: #92400e; }
</style>
