<template>
  <div class="min-h-screen bg-neutral-50 text-neutral-900">
    <header v-if="showNav" class="topbar border-b border-neutral-200 bg-white">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
        <strong class="text-sm tracking-wide">求职助手</strong>
        <nav class="flex flex-wrap items-center gap-4 text-sm">
          <RouterLink to="/profile" class="text-neutral-600 hover:text-neutral-900" active-class="font-semibold text-neutral-900">个人资料</RouterLink>
          <RouterLink to="/resumes" class="text-neutral-600 hover:text-neutral-900" active-class="font-semibold text-neutral-900">我的简历</RouterLink>
          <RouterLink to="/jobs" class="text-neutral-600 hover:text-neutral-900" active-class="font-semibold text-neutral-900">岗位库</RouterLink>
          <button class="text-neutral-500 hover:text-neutral-900" type="button" data-testid="logout" @click="logout">退出登录</button>
        </nav>
      </div>
    </header>
    <main class="mx-auto max-w-5xl px-4 py-6 md:px-6">
      <RouterView />
    </main>
    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import ToastHost from "@/components/ToastHost.vue";
import { api } from "./api";

const route = useRoute();
const router = useRouter();
const showNav = computed(() => route.path !== "/login");

async function logout() {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } finally {
    await router.replace("/login");
  }
}
</script>
