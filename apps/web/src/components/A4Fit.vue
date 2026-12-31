<template>
  <!-- 只在屏幕上把现有 A4 预览等比缩小，打印时恢复原尺寸，不改纸张模板。 -->
  <div ref="wrap" class="a4-fit" data-testid="a4-fit">
    <div class="a4-fit-inner" :style="innerStyle">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";

const wrap = ref<HTMLElement | null>(null);
const scale = ref(1);
const innerHeight = ref(0);

const innerStyle = computed(() => ({
  width: "210mm",
  transform: `scale(${scale.value})`,
  transformOrigin: "top left",
}));

function measure() {
  const el = wrap.value;
  if (!el) return;
  const inner = el.querySelector(".a4-preview") as HTMLElement | null;
  const pageWidth = inner?.offsetWidth || 794;
  const nextScale = Math.min(1, el.clientWidth / pageWidth);
  scale.value = nextScale;
  innerHeight.value = (inner?.offsetHeight || 0) * nextScale;
  el.style.height = innerHeight.value ? `${innerHeight.value}px` : "";
}

let resizeObserver: ResizeObserver | undefined;
let mutationObserver: MutationObserver | undefined;

onMounted(async () => {
  await nextTick();
  measure();
  resizeObserver = new ResizeObserver(() => measure());
  mutationObserver = new MutationObserver(() => measure());
  if (wrap.value) {
    resizeObserver.observe(wrap.value);
    mutationObserver.observe(wrap.value, { childList: true, subtree: true, characterData: true });
  }
  window.addEventListener("beforeprint", resetForPrint);
  window.addEventListener("afterprint", measure);
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  mutationObserver?.disconnect();
  window.removeEventListener("beforeprint", resetForPrint);
  window.removeEventListener("afterprint", measure);
});

function resetForPrint() {
  scale.value = 1;
  if (wrap.value) wrap.value.style.height = "";
}
</script>

<style scoped>
.a4-fit {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
}
.a4-fit-inner {
  width: 210mm;
  max-width: none;
}
@media print {
  .a4-fit {
    height: auto !important;
    overflow: visible;
  }
  .a4-fit-inner {
    transform: none !important;
    width: auto !important;
  }
}
</style>
