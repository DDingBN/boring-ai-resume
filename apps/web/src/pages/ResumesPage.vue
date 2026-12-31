<template>
  <section class="grid gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-[27px] font-semibold">我的简历</h1>
        <p class="mt-1 text-sm text-[var(--muted)]">母版是定制的起点。审核建议只改岗位草稿，不动母版。</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" data-testid="open-import" @click="openImport">导入旧简历</Button>
        <Button data-testid="open-generate" @click="openGenerate">从资料生成</Button>
      </div>
    </div>
    <OnboardingCard v-if="showOnboarding" :has-master="resumes.length > 0" :has-fresh-job="hasFreshJob" />
    <Alert v-if="error" variant="error">{{ error }}</Alert>
    <div
      v-if="!loading && resumes.length === 0"
      data-testid="resume-empty"
      class="rounded-2xl border border-dashed border-[var(--line)] bg-white px-4 py-10 text-center text-sm text-[var(--muted)]"
    >
      还没有母版简历
    </div>
    <div class="resume-grid">
      <article v-for="item in resumes" :key="item.id" class="card grid gap-3 p-4">
        <button class="text-left" type="button" :data-testid="`preview-resume-${item.id}`" @click="previewResume(item)">
          <ResumeThumb :resume="item.body" />
        </button>
        <div class="flex flex-wrap items-center gap-2">
          <strong>{{ item.name }}</strong>
          <span v-if="item.isDefault" class="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] text-white">默认母版</span>
        </div>
        <p class="text-sm leading-6 text-[var(--muted)]">
          {{ item.body.targetRole || "未填求职方向" }} · 目标 {{ item.body.pageTarget }} 页
          <br />
          项目：{{ projectTitles(item) }}
          <br />
          更新于 {{ formatLocalTime(item.updatedAt) }}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" @click="$router.push(`/resumes/${item.id}`)">编辑</Button>
          <DropdownMenu>
            <template #trigger>
              <Button size="sm" variant="outline" :data-testid="`resume-more-${item.id}`">更多</Button>
            </template>
            <DropdownMenuItem @select="previewResume(item)">预览</DropdownMenuItem>
            <DropdownMenuItem @select="copyResume(item)">复制</DropdownMenuItem>
            <DropdownMenuItem v-if="!item.isDefault" @select="setDefault(item)">设为默认</DropdownMenuItem>
            <DropdownMenuItem @select="renameResume(item)">改名</DropdownMenuItem>
            <DropdownMenuItem danger @select="removeResume(item)">删除</DropdownMenuItem>
          </DropdownMenu>
        </div>
      </article>
      <button class="new-card" type="button" @click="openImport">
        <span>
          <b>导入或生成新母版</b>
          旧简历导入，或从个人资料与项目档案生成
        </span>
      </button>
    </div>

    <Dialog v-model:open="showPreview" :title="previewTarget?.name || '预览母版'" :fullscreen="isNarrow">
      <A4Preview v-if="previewTarget" :resume="previewTarget.body" />
    </Dialog>

    <Dialog v-model:open="showImport" title="导入旧简历" :fullscreen="isNarrow">
      <p class="text-sm text-neutral-600">支持文本 PDF、DOCX、Markdown、粘贴和本应用 JSON。原始文件只在浏览器解析。</p>
      <p class="text-sm text-amber-800">整理时会把去掉联系方式后的职业文本发给模型。测试和默认本地环境使用模拟结果。</p>
      <input data-testid="resume-file" type="file" accept=".pdf,.docx,.md,.txt,.json" @change="onFile" />
      <Textarea
        v-model="importText"
        :rows="8"
        data-testid="resume-paste"
        placeholder="也可以直接粘贴简历正文"
      />
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="grid gap-2">
          <Label>姓名</Label>
          <Input v-model="contacts.name" data-testid="import-name" />
        </div>
        <div class="grid gap-2">
          <Label>电话</Label>
          <Input v-model="contacts.phone" data-testid="import-phone" />
        </div>
        <div class="grid gap-2">
          <Label>邮箱</Label>
          <Input v-model="contacts.email" data-testid="import-email" />
        </div>
        <div class="grid gap-2">
          <Label>城市</Label>
          <Input v-model="contacts.city" data-testid="import-city" />
        </div>
      </div>
      <p class="text-sm text-amber-800">电话和邮箱会从模型输入中分离，整理后再由你校对合并。</p>
      <p v-if="importHint" class="text-sm text-amber-800" data-testid="import-hint">{{ importHint }}</p>
      <template #footer>
        <Button variant="outline" @click="showImport = false">取消</Button>
        <Button data-testid="parse-resume" :loading="working" @click="parseImport">校对并整理</Button>
      </template>
    </Dialog>

    <Dialog v-model:open="showGenerate" title="从个人资料生成" :fullscreen="isNarrow">
      <div class="grid gap-2">
        <Label>求职方向</Label>
        <Input v-model="generateForm.targetRole" data-testid="generate-role" />
      </div>
      <div class="grid gap-2">
        <Label>目标页数</Label>
        <div class="flex gap-4 text-sm">
          <label class="flex items-center gap-2"><input v-model="generateForm.pageTarget" type="radio" :value="1" /> 1 页</label>
          <label class="flex items-center gap-2"><input v-model="generateForm.pageTarget" type="radio" :value="2" /> 2 页</label>
        </div>
      </div>
      <div class="grid gap-2">
        <Label>重点</Label>
        <Input v-model="generateForm.focus" />
      </div>
      <div class="grid gap-2">
        <Label>必选项目</Label>
        <label v-for="project in enabledProjects" :key="`in-${project.id}`" class="flex items-center gap-2 text-sm">
          <input v-model="generateForm.includeIds" type="checkbox" :value="project.id" />
          {{ project.name }}
        </label>
      </div>
      <div class="grid gap-2">
        <Label>排除项目</Label>
        <label v-for="project in enabledProjects" :key="`ex-${project.id}`" class="flex items-center gap-2 text-sm">
          <input v-model="generateForm.excludeIds" type="checkbox" :value="project.id" />
          {{ project.name }}
        </label>
      </div>
      <p v-if="generateHint" class="text-sm text-amber-800">{{ generateHint }}</p>
      <template #footer>
        <Button variant="outline" @click="showGenerate = false">取消</Button>
        <Button data-testid="generate-resume" :loading="working" @click="generate">生成预览</Button>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import {
  isAppResumeJson,
  mergeResumeBasics,
  shouldShowOnboarding,
  splitResumeContacts,
  type Job,
  type Project,
  type ResumeDraft,
  type ResumeRecord,
} from "@boring-ai-resume/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import A4Preview from "../components/A4Preview.vue";
import OnboardingCard from "../components/OnboardingCard.vue";
import ResumeThumb from "../components/ResumeThumb.vue";
import { api } from "../api";
import { extractResumeFile } from "../import-file";
import { formatLocalTime } from "../time";
import { notify } from "../toast";
import { refreshWorkspace } from "../workspace";

const router = useRouter();
const resumes = ref<ResumeRecord[]>([]);
const projects = ref<Project[]>([]);
const jobs = ref<Job[]>([]);
const loading = ref(false);
const working = ref(false);
const error = ref("");
const showImport = ref(false);
const showGenerate = ref(false);
const showPreview = ref(false);
const previewTarget = ref<ResumeRecord | null>(null);
const importText = ref("");
const importHint = ref("");
const generateHint = ref("");
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
const isNarrow = computed(() => viewportWidth.value <= 760);
const enabledProjects = computed(() => projects.value.filter((item) => item.enabled));
const hasFreshJob = computed(() => jobs.value.some((job) => Boolean(job.analysis) && !job.analysisStale));
const showOnboarding = computed(() => shouldShowOnboarding(resumes.value.length, jobs.value));
const contacts = reactive({ name: "", phone: "", email: "", city: "" });
const generateForm = reactive({
  targetRole: "",
  pageTarget: 2 as 1 | 2,
  focus: "",
  includeIds: [] as string[],
  excludeIds: [] as string[],
});

function onResize() {
  viewportWidth.value = window.innerWidth;
}

function projectTitles(item: ResumeRecord) {
  const titles = item.body.projects.map((project) => project.title).filter(Boolean);
  return titles.length ? titles.join("、") : "正文暂无项目段落";
}

async function load() {
  loading.value = true;
  try {
    resumes.value = await api<ResumeRecord[]>("/api/resumes");
    projects.value = await api<Project[]>("/api/projects");
    jobs.value = await api<Job[]>("/api/jobs");
    await refreshWorkspace();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取母版";
  } finally {
    loading.value = false;
  }
}

function openImport() {
  importHint.value = "";
  showImport.value = true;
}

function openGenerate() {
  generateHint.value = "";
  showGenerate.value = true;
}

function previewResume(item: ResumeRecord) {
  previewTarget.value = item;
  showPreview.value = true;
}

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const previous = importText.value;
  const result = await extractResumeFile(file);
  if (!result.ok) {
    importHint.value = result.message;
    importText.value = previous;
    return;
  }
  importHint.value = "";
  importText.value = result.text;
  const split = splitResumeContacts(result.text);
  contacts.name = split.contacts.name ?? contacts.name;
  contacts.phone = split.contacts.phone ?? contacts.phone;
  contacts.email = split.contacts.email ?? contacts.email;
  contacts.city = split.contacts.city ?? contacts.city;
}

async function parseImport() {
  if (!importText.value.trim()) {
    // 损坏的 JSON 已经给出明确原因时，不要被“请先上传”盖掉。
    if (importHint.value !== "JSON 文件格式损坏，无法解析") {
      importHint.value = "请先上传文件或粘贴简历正文";
    }
    return;
  }
  working.value = true;
  importHint.value = "";
  try {
    const split = splitResumeContacts(importText.value);
    contacts.name = contacts.name || split.contacts.name || "";
    contacts.phone = contacts.phone || split.contacts.phone || "";
    contacts.email = contacts.email || split.contacts.email || "";
    contacts.city = contacts.city || split.contacts.city || "";
    const trimmed = importText.value.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        JSON.parse(trimmed);
      } catch {
        importHint.value = "JSON 文件格式损坏，无法解析";
        return;
      }
    }
    const json = isAppResumeJson(importText.value);
    const draft = await api<ResumeDraft>("/api/resumes/parse", {
      method: "POST",
      body: JSON.stringify({
        // 非 JSON 时把校对后的正文交给服务端，由服务端再次拆出联系方式后再送模型。
        text: importText.value,
        source: json ? "json" : "text",
      }),
    });
    const merged = mergeResumeBasics(draft.resume.basics, {
      name: contacts.name || draft.resume.basics.name,
      phone: contacts.phone || draft.resume.basics.phone,
      email: contacts.email || draft.resume.basics.email,
      city: contacts.city || draft.resume.basics.city,
    });
    sessionStorage.setItem(
      "resume-draft",
      JSON.stringify({
        name: "导入的母版",
        body: { ...draft.resume, basics: { ...draft.resume.basics, ...merged } },
      }),
    );
    showImport.value = false;
    await router.push("/resumes/draft");
  } catch (err) {
    importHint.value = err instanceof Error ? err.message : "整理失败，已保留刚才的正文";
  } finally {
    working.value = false;
  }
}

async function generate() {
  working.value = true;
  generateHint.value = "";
  try {
    const draft = await api<ResumeDraft>("/api/resumes/generate", {
      method: "POST",
      body: JSON.stringify(generateForm),
    });
    sessionStorage.setItem(
      "resume-draft",
      JSON.stringify({ name: generateForm.targetRole || "生成的母版", body: draft.resume }),
    );
    showGenerate.value = false;
    await router.push("/resumes/draft");
  } catch (err) {
    generateHint.value = err instanceof Error ? err.message : "生成失败";
  } finally {
    working.value = false;
  }
}

async function copyResume(item: ResumeRecord) {
  const copied = await api<ResumeRecord>("/api/resumes", {
    method: "POST",
    body: JSON.stringify({ name: `${item.name} 副本`, body: item.body, copyFromId: item.id }),
  });
  notify("success", "已复制母版");
  await router.push(`/resumes/${copied.id}`);
}

async function renameResume(item: ResumeRecord) {
  const name = prompt("新的母版名称", item.name)?.trim();
  if (!name) return;
  await api(`/api/resumes/${item.id}`, {
    method: "PATCH",
    body: JSON.stringify({ name, revision: item.revision }),
  });
  await load();
}

async function setDefault(item: ResumeRecord) {
  await api(`/api/resumes/${item.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isDefault: true, revision: item.revision }),
  });
  await load();
}

async function removeResume(item: ResumeRecord) {
  if (!confirm(`删除母版「${item.name}」？已保存的岗位版本会保留。`)) return;
  await api(`/api/resumes/${item.id}`, { method: "DELETE" });
  await load();
}

onMounted(() => {
  window.addEventListener("resize", onResize);
  void load();
});
onUnmounted(() => window.removeEventListener("resize", onResize));
</script>

<style scoped>
.resume-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 280px));
  gap: 16px;
}
.new-card {
  display: grid;
  min-height: 280px;
  place-items: center;
  border: 1.5px dashed #c4ced7;
  border-radius: 16px;
  background: transparent;
  padding: 34px 20px;
  color: var(--muted);
  text-align: center;
  line-height: 1.8;
}
.new-card b {
  display: block;
  color: var(--ink);
  font-size: 15px;
}
</style>
