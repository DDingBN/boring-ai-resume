<template>
  <section class="onboard card mb-4 p-6" data-testid="onboarding-card">
    <h2 class="text-2xl font-semibold">三步开始第一次投递</h2>
    <p class="mt-2 max-w-2xl text-sm leading-7 text-[var(--muted)]">
      不用先把资料填满。收藏和分析不用等母版；只有定制需要母版和一份未过期的 JD 摘要。个人资料、项目档案、插件和 Notion 都可以后面再补。
    </p>
    <div class="mt-5 grid gap-3 md:grid-cols-3">
      <article class="rounded-2xl border border-[var(--line)] bg-white p-4" :class="hasMaster ? '' : 'border-[var(--accent)]'">
        <div class="mb-2 grid h-7 w-7 place-items-center rounded-full text-sm font-bold text-white" :class="hasMaster ? 'bg-emerald-700' : 'bg-[var(--accent)]'">
          {{ hasMaster ? "✓" : "1" }}
        </div>
        <strong class="block">导入一份母版简历</strong>
        <p class="mt-1 text-sm leading-6 text-[var(--muted)]">支持 PDF、DOCX、Markdown 或直接粘贴。解析结果先预览，确认后才保存。</p>
        <Button class="mt-3" size="sm" :variant="hasMaster ? 'outline' : 'default'" @click="$router.push('/resumes')">
          {{ hasMaster ? "母版已就绪" : "导入旧简历" }}
        </Button>
      </article>
      <article class="rounded-2xl border border-[var(--line)] bg-white p-4">
        <div class="mb-2 grid h-7 w-7 place-items-center rounded-full text-sm font-bold text-white" :class="hasFreshJob ? 'bg-emerald-700' : 'bg-neutral-900'">
          {{ hasFreshJob ? "✓" : "2" }}
        </div>
        <strong class="block">收藏一个岗位并分析</strong>
        <p class="mt-1 text-sm leading-6 text-[var(--muted)]">手动粘贴 JD 不会调用 AI；点「分析 JD」后才提炼职责与要求。</p>
        <Button class="mt-3" size="sm" variant="outline" data-testid="onboarding-collect" @click="$router.push('/jobs')">
          {{ hasFreshJob ? "岗位已分析" : "粘贴 JD 并分析" }}
        </Button>
      </article>
      <article class="rounded-2xl border border-[var(--line)] bg-white p-4">
        <div class="mb-2 grid h-7 w-7 place-items-center rounded-full bg-neutral-900 text-sm font-bold text-white">3</div>
        <strong class="block">定制、审核、导出</strong>
        <p class="mt-1 text-sm leading-6 text-[var(--muted)]">
          {{ missingText }}
        </p>
        <Button class="mt-3" size="sm" variant="outline" :disabled="!hasMaster || !hasFreshJob" @click="$router.push('/jobs')">
          开始定制
        </Button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Button } from "@/components/ui/button";

const props = defineProps<{
  hasMaster: boolean;
  hasFreshJob: boolean;
}>();

const missingText = computed(() => {
  const missing: string[] = [];
  if (!props.hasMaster) missing.push("母版");
  if (!props.hasFreshJob) missing.push("已分析且摘要未过期的岗位");
  return missing.length ? `还差：${missing.join("、")}。齐了这张引导卡会自动消失。` : "两个输入都齐了，可以开始定制。";
});
</script>
