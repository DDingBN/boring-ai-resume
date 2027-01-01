<template>
  <section class="grid gap-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-[27px] font-semibold">个人资料</h1>
        <p class="mt-1 text-sm text-[var(--muted)]">生成简历的事实来源。姓名和联系方式由你维护，模型不能改写；资料不完整也可以先保存。</p>
      </div>
      <Button data-testid="save-profile" :loading="saving" :disabled="!profileReady" @click="save">保存资料</Button>
    </div>
    <OnboardingCard v-if="showOnboarding" :has-master="resumeCount > 0" :has-fresh-job="hasFreshJob" />
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <p v-if="hint" class="text-sm text-amber-800" data-testid="profile-hint">{{ hint }}</p>

    <div class="profile-grid">
      <div class="grid gap-4">
        <form class="card grid gap-4 p-5">
          <h2 class="text-lg font-semibold">基础资料</h2>
          <div class="grid gap-2">
            <Label>姓名</Label>
            <Input v-model="form.basics.name" data-testid="profile-name" :disabled="!profileReady" />
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <div class="grid gap-2">
              <Label>电话</Label>
              <Input v-model="form.basics.phone" data-testid="profile-phone" :disabled="!profileReady" />
              <p v-if="phoneError" class="text-sm text-red-700" data-testid="profile-phone-error">{{ phoneError }}</p>
            </div>
            <div class="grid gap-2">
              <Label>城市</Label>
              <Input v-model="form.basics.city" data-testid="profile-city" :disabled="!profileReady" />
            </div>
          </div>
          <div class="grid gap-2">
            <Label>邮箱</Label>
            <Input v-model="form.basics.email" data-testid="profile-email" :disabled="!profileReady" />
            <p v-if="emailError" class="text-sm text-red-700" data-testid="profile-email-error">{{ emailError }}</p>
          </div>
          <div class="grid gap-2">
            <Label>链接（每行一个）</Label>
            <Textarea v-model="linksText" :rows="2" data-testid="profile-links" :disabled="!profileReady" />
            <p v-if="linksError" class="text-sm text-red-700" data-testid="profile-links-error">{{ linksError }}</p>
          </div>
        </form>

        <div class="card grid gap-3 p-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-lg font-semibold">工作经历</h2>
            <Button variant="outline" data-testid="add-work" @click="addWork">添加工作经历</Button>
          </div>
          <div v-for="(item, index) in form.work" :key="item.id" class="grid gap-2">
            <div class="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-3">
              <div class="min-w-0 flex-1">
                <strong>{{ item.company || "未填公司" }}</strong>
                <span v-if="item.title"> · {{ item.title }}</span>
                <small class="mt-1 block text-[var(--muted)]">{{ item.period || "未填时间" }}</small>
              </div>
              <Button size="sm" variant="outline" @click="toggleEdit(`work:${item.id}`)">编辑</Button>
              <Button size="sm" variant="ghost" class="text-red-700" @click="removeWork(index)">删除</Button>
            </div>
            <div v-if="editingKey === `work:${item.id}`" class="grid gap-3 rounded-xl border border-dashed border-[var(--line)] p-3">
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
            </div>
          </div>
        </div>

        <div class="card grid gap-3 p-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-lg font-semibold">教育经历</h2>
            <Button variant="outline" data-testid="add-education" @click="addEducation">添加教育经历</Button>
          </div>
          <div v-for="(item, index) in form.education" :key="item.id" class="grid gap-2">
            <div class="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-3">
              <div class="min-w-0 flex-1">
                <strong>{{ item.school || "未填学校" }}</strong>
                <span v-if="item.degree"> · {{ item.degree }}</span>
                <small class="mt-1 block text-[var(--muted)]">{{ item.period || "未填时间" }}</small>
              </div>
              <Button size="sm" variant="outline" @click="toggleEdit(`edu:${item.id}`)">编辑</Button>
              <Button size="sm" variant="ghost" class="text-red-700" @click="form.education.splice(index, 1)">删除</Button>
            </div>
            <div v-if="editingKey === `edu:${item.id}`" class="grid gap-3 rounded-xl border border-dashed border-[var(--line)] p-3">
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
            </div>
          </div>
        </div>
      </div>

      <div class="card grid gap-4 p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">项目档案</h2>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" data-testid="copy-prompt" @click="copyPrompt">复制项目分析提示词</Button>
            <Button data-testid="open-upload-project" @click="openUpload">上传项目 MD</Button>
          </div>
        </div>
        <p class="text-sm leading-6 text-[var(--muted)]">
          在本地 AI 对话中确认本人贡献后导出 MD 再上传。这里只控制启用或停用，上传后默认停用。启用的档案才会参与生成与定制。
        </p>
        <div v-if="projects.length === 0" class="rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center text-sm text-[var(--muted)]">
          还没有项目档案。没有 MD 也可以先导入旧简历。
        </div>
        <article v-for="project in projects" :key="project.id" class="grid gap-3 rounded-xl border border-[var(--line)] p-4" :data-testid="`project-${project.id}`">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <strong>{{ project.name }}</strong>
              <p class="text-sm text-[var(--muted)]">
                {{ project.enabled ? "已启用" : "已停用" }} · {{ formatLocalTime(project.updatedAt) }}
                · 关联：{{ companyLabel(project.companyId) }}
              </p>
            </div>
            <Button
              size="sm"
              :variant="project.enabled ? 'outline' : 'default'"
              :data-testid="`toggle-project-${project.id}`"
              @click="toggleProject(project)"
            >
              {{ project.enabled ? "停用" : "启用" }}
            </Button>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" @click="previewProject(project)">预览原文</Button>
            <Button size="sm" variant="outline" @click="editProject(project)">编辑</Button>
            <Button size="sm" variant="outline" @click="downloadProject(project)">下载</Button>
            <Button size="sm" variant="outline" @click="startReplace(project)">替换</Button>
            <Button size="sm" variant="outline" @click="openCompany(project)">关联工作经历</Button>
            <Button size="sm" variant="ghost" class="text-red-700" @click="removeProject(project)">删除</Button>
          </div>
        </article>
      </div>
    </div>

    <Dialog v-model:open="showUpload" :title="replaceTarget ? '替换项目 Markdown' : '上传项目 Markdown'" :fullscreen="isNarrow">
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
        <Button data-testid="save-project" @click="saveProject">{{ replaceTarget ? "确认替换" : "保存为停用" }}</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="showPreview" :title="previewTarget?.name || '预览原文'" :fullscreen="isNarrow">
      <pre class="md-preview max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-neutral-50 p-3 text-sm">{{ previewMarkdownAsText(previewTarget?.markdown || "") }}</pre>
    </Dialog>

    <Dialog v-model:open="showEdit" title="编辑项目档案" :fullscreen="isNarrow">
      <Textarea v-model="editMarkdown" :rows="12" data-testid="project-edit-markdown" />
      <template #footer>
        <Button variant="outline" @click="showEdit = false">取消</Button>
        <Button data-testid="save-project-edit" @click="saveProjectEdit">保存</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="showCompany" title="关联工作经历">
      <select v-model="companyChoice" class="h-9 rounded-md border border-[var(--line)] px-3 text-sm" data-testid="project-company">
        <option value="">个人项目</option>
        <option v-for="item in form.work" :key="item.id" :value="item.id">{{ item.company || "未填公司" }}</option>
      </select>
      <template #footer>
        <Button variant="outline" @click="showCompany = false">取消</Button>
        <Button @click="saveCompany">保存</Button>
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
  shouldShowOnboarding,
  utf8ByteLength,
  type Job,
  type Profile,
  type Project,
  type ResumeRecord,
} from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import OnboardingCard from "../components/OnboardingCard.vue";
import { api } from "../api";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const error = ref("");
const hint = ref("");
const emailError = ref("");
const phoneError = ref("");
const linksError = ref("");
const saving = ref(false);
// 资料还没读回来之前先锁住表单。否则用户刚填的姓名会被晚到的空资料盖掉，保存后刷新就变成空白。
const profileReady = ref(false);
let loadSeq = 0;
const projects = ref<Project[]>([]);
const jobs = ref<Job[]>([]);
const resumeCount = ref(0);
const showUpload = ref(false);
const showPreview = ref(false);
const showEdit = ref(false);
const showCompany = ref(false);
const uploadName = ref("");
const uploadMarkdown = ref("");
const uploadHint = ref("");
const replaceTarget = ref<Project | null>(null);
const previewTarget = ref<Project | null>(null);
const editTarget = ref<Project | null>(null);
const editMarkdown = ref("");
const companyTarget = ref<Project | null>(null);
const companyChoice = ref("");
const editingKey = ref("");
const linksText = ref("");
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
const isNarrow = computed(() => viewportWidth.value <= 760);
const hasFreshJob = computed(() => jobs.value.some((job) => Boolean(job.analysis) && !job.analysisStale));
const showOnboarding = computed(() => shouldShowOnboarding(resumeCount.value, jobs.value));
const form = reactive({
  basics: { name: "", phone: "", email: "", city: "" },
  education: [] as Profile["education"],
  work: [] as Profile["work"],
  revision: 0,
});

function onResize() {
  viewportWidth.value = window.innerWidth;
}

function toggleEdit(key: string) {
  editingKey.value = editingKey.value === key ? "" : key;
}

function addEducation() {
  const item = { id: crypto.randomUUID(), school: "", degree: "", period: "", details: "" };
  form.education.push(item);
  editingKey.value = `edu:${item.id}`;
}

function addWork() {
  const item = { id: crypto.randomUUID(), company: "", title: "", period: "", responsibilities: "", notes: "" };
  form.work.push(item);
  editingKey.value = `work:${item.id}`;
}

function removeWork(index: number) {
  if (!confirm("删除这条工作经历？")) return;
  form.work.splice(index, 1);
}

function companyLabel(companyId: string | null) {
  if (!companyId) return "个人项目";
  return form.work.find((item) => item.id === companyId)?.company || "已关联工作经历";
}

async function load() {
  const seq = ++loadSeq;
  profileReady.value = false;
  try {
    const profile = await api<Profile>("/api/profile");
    if (seq !== loadSeq) return;
    form.basics.name = profile.basics.name;
    form.basics.phone = profile.basics.phone ?? "";
    form.basics.email = profile.basics.email ?? "";
    form.basics.city = profile.basics.city ?? "";
    linksText.value = (profile.basics.links ?? []).join("\n");
    form.education = profile.education;
    form.work = profile.work;
    form.revision = profile.revision;
    profileReady.value = true;
    projects.value = await api<Project[]>("/api/projects");
    jobs.value = await api<Job[]>("/api/jobs");
    resumeCount.value = (await api<ResumeRecord[]>("/api/resumes")).length;
    if (seq !== loadSeq) return;
  } catch (err) {
    if (seq !== loadSeq) return;
    error.value = err instanceof Error ? err.message : "无法读取个人资料";
  }
}

async function save() {
  if (!profileReady.value) return;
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

function previewProject(project: Project) {
  previewTarget.value = project;
  showPreview.value = true;
}

function editProject(project: Project) {
  editTarget.value = project;
  editMarkdown.value = project.markdown;
  showEdit.value = true;
}

async function saveProjectEdit() {
  if (!editTarget.value) return;
  await api(`/api/projects/${editTarget.value.id}`, {
    method: "PATCH",
    body: JSON.stringify({ markdown: editMarkdown.value, revision: editTarget.value.revision }),
  });
  showEdit.value = false;
  projects.value = await api<Project[]>("/api/projects");
}

function openCompany(project: Project) {
  companyTarget.value = project;
  companyChoice.value = project.companyId ?? "";
  showCompany.value = true;
}

async function saveCompany() {
  if (!companyTarget.value) return;
  await api(`/api/projects/${companyTarget.value.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      companyId: companyChoice.value || null,
      revision: companyTarget.value.revision,
    }),
  });
  showCompany.value = false;
  projects.value = await api<Project[]>("/api/projects");
}

async function toggleProject(project: Project) {
  await api(`/api/projects/${project.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: !project.enabled, revision: project.revision }),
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
.profile-grid {
  display: grid;
  grid-template-columns: 400px 1fr;
  gap: 16px;
  align-items: start;
}
@media (max-width: 1180px) {
  .profile-grid {
    grid-template-columns: 1fr;
  }
}
</style>
