<template>
  <section class="card">
    <h1>登录工作台</h1>
    <p>本地开发使用虚构账号。生产环境由 Cloudflare Access 保护，不会走这个表单。</p>
    <el-form @submit.prevent="submit">
      <el-form-item label="邮箱">
        <el-input v-model="email" data-testid="login-email" />
      </el-form-item>
      <el-button type="primary" native-type="submit" data-testid="login-submit">进入</el-button>
    </el-form>
    <p v-if="error" class="error">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api } from "../api";

const email = ref("owner@example.test");
const error = ref("");
const route = useRoute();
const router = useRouter();

async function submit() {
  error.value = "";
  try {
    await api("/api/auth/local", {
      method: "POST",
      body: JSON.stringify({ email: email.value }),
    });
    const next = typeof route.query.next === "string" ? route.query.next : "/jobs";
    await router.replace(next);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "登录失败";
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
</style>
