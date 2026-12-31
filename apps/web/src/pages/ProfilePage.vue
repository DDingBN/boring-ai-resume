<template>
  <section class="grid gap-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">个人资料</h1>
      <Button data-testid="save-profile" :loading="saving" @click="save">保存资料</Button>
    </div>
    <p class="text-sm text-neutral-500">没有完整资料也可以先保存。姓名和联系方式由你本人维护，生成简历时模型不能改写。</p>
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <p v-if="hint" class="text-sm text-amber-800" data-testid="profile-hint">{{ hint }}</p>

    <form class="grid gap-4 rounded-xl border border-neutral-200 bg-white p-4 md:p-5">
      <h2 class="text-lg font-semibold">基础资料</h2>
      <div class="grid gap-2">
        <Label>姓名</Label>
        <Input v-model="form.basics.name" data-testid="profile-name" />
      </div>
      <div class="grid gap-2">
        <Label>电话</Label>
        <Input v-model="form.basics.phone" data-testid="profile-phone" />
        <p v-if="phoneError" class="text-sm text-red-700" data-testid="profile-phone-error">{{ phoneError }}</p>
      </div>
      <div class="grid gap-2">
        <Label>邮箱</Label>
        <Input v-model="form.basics.email" data-testid="profile-email" />
        <p v-if="emailError" class="text-sm text-red-700" data-testid="profile-email-error">{{ emailError }}</p>
      </div>
      <div class="grid gap-2">
        <Label>城市</Label>
        <Input v-model="form.basics.city" data-testid="profile-city" />
      </div>
      <div class="grid gap-2">
        <Label>链接（每行一个）</Label>
        <Textarea v-model="linksText" :rows="2" data-testid="profile-links" />
        <p v-if="linksError" class="text-sm text-red-700" data-testid="profile-links-error">{{ linksError }}</p>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h2 class="text-lg font-semibold">教育经历</h2>
        <Button variant="outline" data-testid="add-education" @click="addEducation">添加教育经历</Button>
      </div>
      <div v-for="(item, index) in form.education" :key="item.id" class="grid gap-3 rounded-lg border border-neutral-200 p-3">
        <div class="grid gap-2">
          <Label required>学校</Label>
          <Input v-model="item.school" :data-testid="`edu-school-${index}`" />
        </div>
        <div class="grid gap-2">
          <Label>学历</Label>
          <Input v-model="item.degree" />
        </div>
        <div class="grid gap-2">
          <Label>时间</Label>
          <Input v-model="item.period" />
        </div>
        <div class="grid gap-2">
          <Label>补充说明</Label>
          <Textarea v-model="item.details" :rows="2" />
        </div>
        <Button variant="ghost" class="w-fit text-red-700" @click="form.education.splice(index, 1)">删除这条教育经历</Button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h2 class="text-lg font-semibold">工作经历</h2>
        <Button variant="outline" data-testid="add-work" @click="addWork">添加工作经历</Button>
      </div>
      <div v-for="(item, index) in form.work" :key="item.id" class="grid gap-3 rounded-lg border border-neutral-200 p-3">
        <div class="grid gap-2">
          <Label required>公司</Label>
          <Input v-model="item.company" :data-testid="`work-company-${index}`" />
        </div>
        <div class="grid gap-2">
          <Label>岗位</Label>
          <Input v-model="item.title" />
        </div>
        <div class="grid gap-2">
          <Label>任职时间</Label>
          <Input v-model="item.period" />
        </div>
        <div class="grid gap-2">
          <Label>职责</Label>
          <Textarea v-model="item.responsibilities" :rows="3" />
        </div>
        <div class="grid gap-2">
          <Label>补充说明</Label>
          <Textarea v-model="item.notes" :rows="2" />
        </div>
        <Button variant="ghost" class="w-fit text-red-700" @click="form.work.splice(index, 1)">删除这条工作经历</Button>
      </div>
    </form>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold">项目档案</h2>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" data-testid="copy-prompt" @click="copyPrompt">复制项目分析提示词</Button>
        <Button data-testid="open-upload-project" @click="openUpload">上传项目 MD</Button>
      </div>
    </div>
    <div v-if="projects.length === 0" class="rounded-lg border border-dashed border-neutral-200 bg-white px-4 py-8 text-center text-sm text-neutral-500">
      还没有项目档案。没有 MD 也可以先导入旧简历。
    </div>
    <article v-for="project in projects" :key="project.id" class="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4" :data-testid="`project-${project.id}`">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <strong>{{ project.name }}</strong>
        <span class="text-sm text-neutral-500">{{ project.enabled ? "已启用" : "未启用" }} · {{ formatLocalTime(project.updatedAt) }}</span>
      </div>
      <pre class="md-preview max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-neutral-50 p-3 text-sm" data-testid="project-preview">{{ previewMarkdownAsText(project.markdown) }}</pre>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" @click="downloadProject(project)">下载</Button>
        <Button variant="outline" @click="startReplace(project)">替换</Button>
        <Button v-if="!project.enabled" @click="enableProject(project)">确认贡献并启用</Button>
        <Button v-else variant="outline" @click="disableProject(project)">停用</Button>
        <Button variant="ghost" class="text-red-700" @click="removeProject(project)">删除</Button>
      </div>
    </article>

    <Dialog v-model:open="showUpload" title="上传项目 Markdown" :fullscreen="isNarrow">
      <div class="grid gap-2">
        <Label required>项目名称</Label>
        <Input v-model="uploadName" data-testid="project-name" />
      </div>
      <div class="grid gap-2">
        <Label required>Markdown 文件</Label>
        <input data-testid="project-file" type="file" accept=".md,text/markdown,text/plain" @change="onProjectFile" />
      </div>
      <div class="grid gap-2">
        <Label>预览</Label>
        <pre class="md-preview max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-neutral-50 p-3 text-sm" data-testid="project-preview">{{ previewMarkdownAsText(uploadMarkdown) }}</pre>
      </div>
      <p v-if="uploadHint" class="text-sm text-amber-800" data-testid="project-upload-hint">{{ uploadHint }}</p>
      <template #footer>
        <Button variant="outline" @click="showUpload = false">取消</Button>
        <Button data-testid="save-project" @click="saveProject">保存为未启用</Button>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import {
  MAX_PROJECT_MD_BYTES,
  PROJECT_ANALYSIS_PROMPT,
  optionalEmailError,
  optionalPhoneError,
  previewMarkdownAsText,
  profileLinkError,
  utf8ByteLength,
  type Profile,
  type Project,
} from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "../api";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const error = ref("");
const hint = ref("");
const emailError = ref("");
const phoneError = ref("");
const linksError = ref("");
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
  emailError.value = optionalEmailError(form.basics.email) ?? "";
  phoneError.value = optionalPhoneError(form.basics.phone) ?? "";
  linksError.value = "";
  for (const link of linksText.value.split("\n").map((item) => item.trim()).filter(Boolean)) {
    const message = profileLinkError(link);
    if (message) {
      linksError.value = message;
      break;
    }
  }
  if (emailError.value || phoneError.value || linksError.value) {
    return;
  }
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
