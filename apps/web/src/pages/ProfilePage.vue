<template>
  <section>
    <div class="header">
      <h1>个人资料</h1>
      <el-button type="primary" data-testid="save-profile" :loading="saving" @click="save">保存资料</el-button>
    </div>
    <p>没有完整资料也可以先保存。姓名和联系方式由你本人维护，生成简历时模型不能改写。</p>
    <el-alert v-if="error" :title="error" type="error" show-icon />
    <p v-if="hint" class="hint" data-testid="profile-hint">{{ hint }}</p>

    <el-form label-position="top" class="block">
      <h2>基础资料</h2>
      <el-form-item label="姓名">
        <el-input v-model="form.basics.name" data-testid="profile-name" />
      </el-form-item>
      <el-form-item label="电话">
        <el-input v-model="form.basics.phone" data-testid="profile-phone" />
      </el-form-item>
      <el-form-item label="邮箱">
        <el-input v-model="form.basics.email" data-testid="profile-email" />
      </el-form-item>
      <el-form-item label="城市">
        <el-input v-model="form.basics.city" data-testid="profile-city" />
      </el-form-item>
      <el-form-item label="链接（每行一个）">
        <el-input v-model="linksText" type="textarea" :rows="2" data-testid="profile-links" />
      </el-form-item>

      <div class="header section-head">
        <h2>教育经历</h2>
        <el-button data-testid="add-education" @click="addEducation">添加教育经历</el-button>
      </div>
      <div v-for="(item, index) in form.education" :key="item.id" class="card">
        <el-form-item label="学校" required>
          <el-input v-model="item.school" :data-testid="`edu-school-${index}`" />
        </el-form-item>
        <el-form-item label="学历">
          <el-input v-model="item.degree" />
        </el-form-item>
        <el-form-item label="时间">
          <el-input v-model="item.period" />
        </el-form-item>
        <el-form-item label="补充说明">
          <el-input v-model="item.details" type="textarea" :rows="2" />
        </el-form-item>
        <el-button text type="danger" @click="form.education.splice(index, 1)">删除这条教育经历</el-button>
      </div>

      <div class="header section-head">
        <h2>工作经历</h2>
        <el-button data-testid="add-work" @click="addWork">添加工作经历</el-button>
      </div>
      <div v-for="(item, index) in form.work" :key="item.id" class="card">
        <el-form-item label="公司" required>
          <el-input v-model="item.company" :data-testid="`work-company-${index}`" />
        </el-form-item>
        <el-form-item label="岗位">
          <el-input v-model="item.title" />
        </el-form-item>
        <el-form-item label="任职时间">
          <el-input v-model="item.period" />
        </el-form-item>
        <el-form-item label="职责">
          <el-input v-model="item.responsibilities" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="补充说明">
          <el-input v-model="item.notes" type="textarea" :rows="2" />
        </el-form-item>
        <el-button text type="danger" @click="form.work.splice(index, 1)">删除这条工作经历</el-button>
      </div>
    </el-form>

    <div class="header block">
      <h2>项目档案</h2>
      <div class="actions">
        <el-button data-testid="copy-prompt" @click="copyPrompt">复制项目分析提示词</el-button>
        <el-button type="primary" data-testid="open-upload-project" @click="openUpload">上传项目 MD</el-button>
      </div>
    </div>
    <el-empty v-if="projects.length === 0" description="还没有项目档案。没有 MD 也可以先导入旧简历。" />
    <div v-else class="project-list">
      <article v-for="project in projects" :key="project.id" class="card" :data-testid="`project-${project.id}`">
        <div class="header">
          <strong>{{ project.name }}</strong>
          <span>{{ project.enabled ? "已启用" : "未启用" }} · {{ formatLocalTime(project.updatedAt) }}</span>
        </div>
        <pre class="md-preview" data-testid="project-preview">{{ previewMarkdownAsText(project.markdown) }}</pre>
        <div class="actions">
          <el-button @click="downloadProject(project)">下载</el-button>
          <el-button @click="startReplace(project)">替换</el-button>
          <el-button v-if="!project.enabled" type="primary" @click="enableProject(project)">确认贡献并启用</el-button>
          <el-button v-else @click="disableProject(project)">停用</el-button>
          <el-button type="danger" text @click="removeProject(project)">删除</el-button>
        </div>
      </article>
    </div>

    <el-dialog v-model="showUpload" title="上传项目 Markdown" :fullscreen="isNarrow" class="wide-dialog">
      <el-form label-position="top">
        <el-form-item label="项目名称" required>
          <el-input v-model="uploadName" data-testid="project-name" />
        </el-form-item>
        <el-form-item label="Markdown 文件" required>
          <input data-testid="project-file" type="file" accept=".md,text/markdown,text/plain" @change="onProjectFile" />
        </el-form-item>
        <el-form-item label="预览">
          <pre class="md-preview">{{ previewMarkdownAsText(uploadMarkdown) }}</pre>
        </el-form-item>
      </el-form>
      <p v-if="uploadHint" class="hint" data-testid="project-upload-hint">{{ uploadHint }}</p>
      <template #footer>
        <el-button @click="showUpload = false">取消</el-button>
        <el-button type="primary" data-testid="save-project" @click="saveProject">保存为未启用</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import {
  MAX_PROJECT_MD_BYTES,
  PROJECT_ANALYSIS_PROMPT,
  previewMarkdownAsText,
  utf8ByteLength,
  type Profile,
  type Project,
} from "@boring-ai-resume/shared";
import { api } from "../api";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const error = ref("");
const hint = ref("");
const saving = ref(false);
const projects = ref<Project[]>([]);
const showUpload = ref(false);
const uploadName = ref("");
const uploadMarkdown = ref("");
const uploadHint = ref("");
const replaceTarget = ref<Project | null>(null);
const linksText = ref("");
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
const isNarrow = computed(() => viewportWidth.value <= 480);
const form = reactive({
  basics: { name: "", phone: "", email: "", city: "" },
  education: [] as Profile["education"],
  work: [] as Profile["work"],
  revision: 0,
});

function onResize() {
  viewportWidth.value = window.innerWidth;
}

function addEducation() {
  form.education.push({ id: crypto.randomUUID(), school: "", degree: "", period: "", details: "" });
}

function addWork() {
  form.work.push({ id: crypto.randomUUID(), company: "", title: "", period: "", responsibilities: "", notes: "" });
}

async function load() {
  try {
    const profile = await api<Profile>("/api/profile");
    form.basics.name = profile.basics.name;
    form.basics.phone = profile.basics.phone ?? "";
    form.basics.email = profile.basics.email ?? "";
    form.basics.city = profile.basics.city ?? "";
    linksText.value = (profile.basics.links ?? []).join("\n");
    form.education = profile.education;
    form.work = profile.work;
    form.revision = profile.revision;
    projects.value = await api<Project[]>("/api/projects");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取个人资料";
  }
}

async function save() {
  hint.value = "";
  for (const item of form.education) {
    if (!item.school.trim()) {
      hint.value = "请填写学校";
      return;
    }
  }
  for (const item of form.work) {
    if (!item.company.trim()) {
      hint.value = "请填写公司";
      return;
    }
  }
  saving.value = true;
  try {
    const saved = await api<Profile>("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        basics: {
          name: form.basics.name,
          phone: form.basics.phone || undefined,
          email: form.basics.email || undefined,
          city: form.basics.city || undefined,
          links: linksText.value.split("\n").map((item) => item.trim()).filter(Boolean),
        },
        education: form.education,
        work: form.work,
        revision: form.revision,
      }),
    });
    form.revision = saved.revision;
    notify("success", "个人资料已保存");
  } catch (err) {
    hint.value = err instanceof Error ? err.message : "保存失败";
  } finally {
    saving.value = false;
  }
}

async function copyPrompt() {
  await navigator.clipboard.writeText(PROJECT_ANALYSIS_PROMPT);
  notify("success", "已复制项目分析提示词");
}

function openUpload() {
  replaceTarget.value = null;
  uploadName.value = "";
  uploadMarkdown.value = "";
  uploadHint.value = "";
  showUpload.value = true;
}

async function onProjectFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const text = await file.text();
  if (utf8ByteLength(text) > MAX_PROJECT_MD_BYTES) {
    uploadHint.value = "项目 Markdown 超过 128 KB，请精简后再上传";
    return;
  }
  uploadMarkdown.value = text;
  if (!uploadName.value) {
    uploadName.value = file.name.replace(/\.(md|markdown|txt)$/i, "");
  }
}

async function saveProject() {
  if (!uploadName.value.trim()) {
    uploadHint.value = "请填写项目名称";
    return;
  }
  if (!uploadMarkdown.value.trim()) {
    uploadHint.value = "请选择或粘贴项目 Markdown";
    return;
  }
  try {
    if (replaceTarget.value) {
      await api(`/api/projects/${replaceTarget.value.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: uploadName.value.trim(),
          markdown: uploadMarkdown.value,
          revision: replaceTarget.value.revision,
        }),
      });
      notify("success", "项目已替换，仍保持原来的启用状态");
    } else {
      await api("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name: uploadName.value.trim(), markdown: uploadMarkdown.value }),
      });
      notify("success", "项目已保存，默认停用");
    }
    showUpload.value = false;
    projects.value = await api<Project[]>("/api/projects");
  } catch (err) {
    uploadHint.value = err instanceof Error ? err.message : "保存失败";
  }
}

function startReplace(project: Project) {
  if (!confirm(`即将替换项目「${project.name}」，确认继续？`)) return;
  replaceTarget.value = project;
  uploadName.value = project.name;
  uploadMarkdown.value = project.markdown;
  uploadHint.value = "";
  showUpload.value = true;
}

async function enableProject(project: Project) {
  if (!confirm("已核对本人贡献，可用于生成简历？")) return;
  await api(`/api/projects/${project.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: true, confirmContribution: true, revision: project.revision }),
  });
  projects.value = await api<Project[]>("/api/projects");
}

async function disableProject(project: Project) {
  await api(`/api/projects/${project.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: false, revision: project.revision }),
  });
  projects.value = await api<Project[]>("/api/projects");
}

async function removeProject(project: Project) {
  if (!confirm(`删除项目「${project.name}」？已保存的简历不会被改写。`)) return;
  await api(`/api/projects/${project.id}`, { method: "DELETE" });
  projects.value = await api<Project[]>("/api/projects");
}

function downloadProject(project: Project) {
  const blob = new Blob([project.markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${project.name}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

onMounted(() => {
  window.addEventListener("resize", onResize);
  void load();
});
onUnmounted(() => window.removeEventListener("resize", onResize));
</script>

<style scoped>
.header, .actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.block { margin-top: 20px; }
.card {
  margin: 12px 0;
  padding: 16px;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}
.md-preview {
  white-space: pre-wrap;
  word-break: break-word;
  background: #f8fafc;
  padding: 12px;
  max-height: 240px;
  overflow: auto;
}
.hint { color: #92400e; }
h1, h2 { margin: 0; }
.section-head { margin: 20px 0 8px; }
</style>
<style>
.wide-dialog { max-width: calc(100vw - 24px); }
</style>
