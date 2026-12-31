<template>
  <div class="layout">
    <header v-if="showNav" class="topbar">
      <strong>求职助手</strong>
      <nav>
        <RouterLink to="/profile">个人资料</RouterLink>
        <RouterLink to="/resumes">我的简历</RouterLink>
        <RouterLink to="/jobs">岗位库</RouterLink>
      </nav>
    </header>
    <main>
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";

const route = useRoute();
const showNav = computed(() => route.path !== "/login");
</script>

<style scoped>
.layout {
  min-height: 100vh;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
}
nav {
  display: flex;
  gap: 16px;
}
nav a.router-link-active {
  color: #2563eb;
  font-weight: 600;
}
main {
  padding: 24px;
}
</style>
