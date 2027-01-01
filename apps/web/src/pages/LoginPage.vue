<template>
  <section class="mx-auto mt-16 w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
    <h1 class="text-2xl font-semibold">登录工作台</h1>
    <p class="mt-2 text-sm text-neutral-500">本地开发使用虚构账号。生产环境由 Cloudflare Access 保护，不会走这个表单。</p>
    <form class="mt-6 grid gap-4" @submit.prevent="submit">
      <div class="grid gap-2">
        <Label>邮箱</Label>
        <Input v-model="email" data-testid="login-email" />
      </div>
      <Button type="submit" data-testid="login-submit" :loading="loading">进入</Button>
    </form>
    <p v-if="error" class="mt-3 text-sm text-red-700" data-testid="login-error">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    const handoff = typeof route.query.handoff === "string" ? route.query.handoff : "";
    const next = typeof route.query.next === "string" ? route.query.next : "/jobs";
    await router.replace(handoff ? `/jobs#import=${handoff}` : next);
  } catch (err) {
    error.value = err instanceof Error ? err.message : "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>
