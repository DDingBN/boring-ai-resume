<template>
  <div class="layout">
    <header v-if="showNav" class="topbar">
      <strong class="brand">求职助手</strong>
      <nav>
        <RouterLink to="/profile">个人资料</RouterLink>
        <RouterLink to="/resumes">我的简历</RouterLink>
        <RouterLink to="/jobs">岗位库</RouterLink>
        <button class="logout" type="button" data-testid="logout" @click="logout">退出登录</button>
      </nav>
    </header>
    <main>
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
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

<style scoped>
.layout {
  min-height: 100vh;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 16px 24px;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
}
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
}
nav a.router-link-active {
  color: #2563eb;
  font-weight: 600;
}
.brand {
  white-space: nowrap;
}
.logout {
  border: 0;
  background: none;
  color: #4b5563;
  cursor: pointer;
  padding: 0;
  font: inherit;
}
main {
  padding: 24px;
}
@media (max-width: 480px) {
  .topbar,
  main {
    padding: 12px;
  }
}
</style>
