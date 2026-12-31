<template>
  <section>
    <div class="header">
      <h1>我的简历</h1>
      <div class="actions">
        <el-button data-testid="open-import" @click="openImport">导入旧简历</el-button>
        <el-button type="primary" data-testid="open-generate" @click="openGenerate">从资料生成</el-button>
      </div>
    </div>
    <p>没有项目 MD 也可以导入。解析结果会先进入预览，确认后才保存。</p>
    <el-alert v-if="error" :title="error" type="error" show-icon />
    <el-empty v-if="!loading && resumes.length === 0" data-testid="resume-empty" description="还没有母版简历" />
    <div v-else class="list">
      <article v-for="item in resumes" :key="item.id" class="card">
        <div class="header">
          <strong>{{ item.name }}</strong>
          <span>{{ item.isDefault ? "默认 · " : "" }}{{ formatLocalTime(item.updatedAt) }}</span>
        </div>
        <div class="actions">
          <el-button type="primary" @click="$router.push(`/resumes/${item.id}`)">编辑预览</el-button>
          <el-button @click="copyResume(item)">复制</el-button>
          <el-button @click="renameResume(item)">改名</el-button>
          <el-button v-if="!item.isDefault" @click="setDefault(item)">设为默认</el-button>
          <el-button type="danger" text @click="removeResume(item)">删除</el-button>
        </div>
      </article>
    </div>

    <el-dialog v-model="showImport" title="导入旧简历" :fullscreen="isNarrow" class="wide-dialog">
      <p>支持文本 PDF、DOCX、Markdown、粘贴和本应用 JSON。原始文件只在浏览器解析。</p>
      <p class="hint">整理时会把去掉联系方式后的职业文本发给模型。测试和默认本地环境使用模拟结果。</p>
      <input data-testid="resume-file" type="file" accept=".pdf,.docx,.md,.txt,.json" @change="onFile" />
      <el-input
        v-model="importText"
        class="block"
        type="textarea"
        :rows="8"
        data-testid="resume-paste"
        placeholder="也可以直接粘贴简历正文"
      />
      <div class="grid">
        <el-form-item label="姓名">
          <el-input v-model="contacts.name" data-testid="import-name" />
        </el-form-item>
        <el-form-item label="电话">
          <el-input v-model="contacts.phone" data-testid="import-phone" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="contacts.email" data-testid="import-email" />
        </el-form-item>
        <el-form-item label="城市">
          <el-input v-model="contacts.city" data-testid="import-city" />
        </el-form-item>
      </div>
      <p class="hint">电话和邮箱会从模型输入中分离，整理后再由你校对合并。</p>
      <p v-if="importHint" class="hint" data-testid="import-hint">{{ importHint }}</p>
      <template #footer>
        <el-button @click="showImport = false">取消</el-button>
        <el-button type="primary" data-testid="parse-resume" :loading="working" @click="parseImport">校对并整理</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showGenerate" title="从个人资料生成" :fullscreen="isNarrow" class="wide-dialog">
      <el-form label-position="top">
        <el-form-item label="求职方向">
          <el-input v-model="generateForm.targetRole" data-testid="generate-role" />
        </el-form-item>
        <el-form-item label="目标页数">
          <el-radio-group v-model="generateForm.pageTarget">
            <el-radio :value="1">1 页</el-radio>
            <el-radio :value="2">2 页</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="重点">
          <el-input v-model="generateForm.focus" />
        </el-form-item>
        <el-form-item label="必选项目">
          <el-select v-model="generateForm.includeIds" multiple placeholder="可选，不选则使用全部启用项目" style="width: 100%">
            <el-option v-for="project in enabledProjects" :key="project.id" :label="project.name" :value="project.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="排除项目">
          <el-select v-model="generateForm.excludeIds" multiple placeholder="可选" style="width: 100%">
            <el-option v-for="project in enabledProjects" :key="project.id" :label="project.name" :value="project.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <p v-if="generateHint" class="hint">{{ generateHint }}</p>
      <template #footer>
        <el-button @click="showGenerate = false">取消</el-button>
        <el-button type="primary" data-testid="generate-resume" :loading="working" @click="generate">生成预览</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import {
  isAppResumeJson,
  mergeResumeBasics,
  splitResumeContacts,
  type Project,
  type ResumeDraft,
  type ResumeRecord,
} from "@boring-ai-resume/shared";
import { api } from "../api";
import { extractResumeFile } from "../import-file";
import { formatLocalTime } from "../time";
import { notify } from "../toast";

const router = useRouter();
const resumes = ref<ResumeRecord[]>([]);
const projects = ref<Project[]>([]);
const loading = ref(false);
const working = ref(false);
const error = ref("");
const showImport = ref(false);
const showGenerate = ref(false);
const importText = ref("");
const importHint = ref("");
const generateHint = ref("");
const viewportWidth = ref(typeof window === "undefined" ? 1024 : window.innerWidth);
const isNarrow = computed(() => viewportWidth.value <= 480);
const enabledProjects = computed(() => projects.value.filter((item) => item.enabled));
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

async function load() {
  loading.value = true;
  try {
    resumes.value = await api<ResumeRecord[]>("/api/resumes");
    projects.value = await api<Project[]>("/api/projects");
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
    importHint.value = "请先上传文件或粘贴简历正文";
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
.header, .actions { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; }
.card { margin-top: 12px; padding: 16px; background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; }
.block { margin-top: 12px; }
.hint { color: #92400e; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; margin-top: 12px; }
h1 { margin: 0; }
</style>
