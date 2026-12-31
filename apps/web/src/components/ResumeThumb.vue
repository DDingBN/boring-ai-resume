<template>
  <!-- 外层只负责把现有 A4 预览缩小成卡片缩略图，不改纸张模板本身。 -->
  <div class="resume-thumb" data-testid="resume-thumb">
    <div class="resume-thumb-scale">
      <A4Preview :resume="resume" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Resume } from "@boring-ai-resume/shared";
import A4Preview from "./A4Preview.vue";

defineProps<{ resume: Resume }>();
</script>

<style scoped>
.resume-thumb {
  overflow: hidden;
  width: 100%;
  aspect-ratio: 210 / 297;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 8px 20px rgb(21 34 46 / 9%);
  container-type: inline-size;
}
.resume-thumb-scale {
  width: 210mm;
  transform-origin: top left;
  /* 按卡片实际宽度缩小现有 A4 预览，只露出第一页。 */
  transform: scale(calc(100cqw / 210mm));
  pointer-events: none;
}
</style>
