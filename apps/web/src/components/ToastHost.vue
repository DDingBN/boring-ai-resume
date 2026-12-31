<template>
  <div class="toast-host pointer-events-none fixed bottom-3 right-3 z-[60] flex w-[min(220px,calc(100vw-24px))] flex-col gap-2">
    <div
      v-for="item in toasts"
      :key="item.id"
      class="rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm leading-snug shadow-md"
      :data-testid="'toast-' + item.type"
    >
      {{ item.message }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { toasts } from "@/toast";
</script>
