<template>
  <section>
    <h1>个人资料</h1>
    <p>这里维护姓名、联系方式和经历。M1 先保证页面能打开，完整编辑在后续里程碑补齐。</p>
    <el-alert v-if="error" :title="error" type="error" show-icon />
    <el-descriptions v-else :column="1" border>
      <el-descriptions-item label="姓名">{{ profile?.basics.name || "尚未填写" }}</el-descriptions-item>
      <el-descriptions-item label="城市">{{ profile?.basics.city || "尚未填写" }}</el-descriptions-item>
    </el-descriptions>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { Profile } from "@boring-ai-resume/shared";
import { api } from "../api";

const profile = ref<Profile | null>(null);
const error = ref("");

onMounted(async () => {
  try {
    profile.value = await api<Profile>("/api/profile");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "无法读取个人资料";
  }
});
</script>
