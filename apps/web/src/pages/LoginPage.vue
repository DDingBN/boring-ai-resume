<template>
  <section class="card">
    <h1>登录工作台</h1>
    <p>本地开发使用虚构账号。生产环境由 Cloudflare Access 保护，不会走这个表单。</p>
    <el-form @submit.prevent="submit">
      <el-form-item label="邮箱">
        <el-input v-model="email" data-testid="login-email" />
      </el-form-item>
      <el-button type="primary" native-type="submit" data-testid="login-submit" :loading="loading">
        进入
      </el-button>
    </el-form>
    <p v-if="error" class="error" data-testid="login-error">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api } from "../api";

const email = ref("owner@example.test");
const error = ref("");
const loading = ref(false);
const route = useRoute();
const router = useRouter();

function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "请输入邮箱";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return "邮箱格式不正确";
  }
  return null;
}

async function submit() {
  error.value = "";
  const localError = validateEmail(email.value);
  if (localError) {
    error.value = localError;
    return;
  }
  loading.value = true;
  try {
    await api("/api/auth/local", {
      method: "POST",
      body: JSON.stringify({ email: email.value.trim() }),
    });
    const next = typeof route.query.next === "string" ? route.query.next : "/jobs";
    await router.replace(next);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.card {
  max-width: 420px;
  margin: 80px auto;
  padding: 24px;
  background: #fff;
  border-radius: 12px;
}
.error {
  color: #b91c1c;
}
@media (max-width: 480px) {
  .card {
    margin: 24px 12px;
  }
}
</style>
