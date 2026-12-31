<template>
  <div v-if="!showNav" class="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
    <main class="mx-auto max-w-5xl px-4 py-6">
      <RouterView />
    </main>
    <ToastHost />
  </div>
  <div v-else class="app-shell">
    <aside class="app-sidebar no-print">
      <div class="brand">
        <div class="mark">B</div>
        <div>
          <strong>Boring AI Resume</strong>
          <span>私人求职助手</span>
        </div>
      </div>
      <p class="nav-label">工作区</p>
      <nav>
        <RouterLink to="/jobs" class="nav-btn" :class="{ active: route.path.startsWith('/jobs') }">
          岗位库
          <span class="cnt" data-testid="nav-job-count">{{ workspaceJobs.length }}</span>
        </RouterLink>
        <RouterLink to="/resumes" class="nav-btn" :class="{ active: route.path.startsWith('/resumes') }">
          我的简历
          <span class="cnt" data-testid="nav-resume-count">{{ workspaceResumes.length }}</span>
        </RouterLink>
        <RouterLink to="/profile" class="nav-btn" :class="{ active: route.path.startsWith('/profile') }">个人资料</RouterLink>
      </nav>
      <div class="side-card">
        <h4>默认母版</h4>
        <p v-if="defaultResume">
          <b>{{ defaultResume.name }}</b>
          · {{ defaultResume.body.pageTarget }} 页
          <br />
          更新于 {{ formatLocalTime(defaultResume.updatedAt) }}
        </p>
        <p v-else>尚未导入母版</p>
      </div>
      <button class="logout" type="button" data-testid="logout" @click="logout">退出登录</button>
    </aside>
    <main class="app-main">
      <RouterView />
    </main>
    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import ToastHost from "@/components/ToastHost.vue";
import { api } from "./api";
import { formatLocalTime } from "./time";
import { refreshWorkspace, workspaceJobs, workspaceResumes } from "./workspace";

const route = useRoute();
const router = useRouter();
const showNav = computed(() => route.path !== "/login");
const defaultResume = computed(
  () => workspaceResumes.value.find((item) => item.isDefault) ?? workspaceResumes.value[0] ?? null,
);

async function logout() {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } finally {
    await router.replace("/login");
  }
}

watch(
  () => route.fullPath,
  () => {
    if (showNav.value) {
      void refreshWorkspace().catch(() => undefined);
    }
  },
);

onMounted(() => {
  if (showNav.value) {
    void refreshWorkspace().catch(() => undefined);
  }
});
</script>
