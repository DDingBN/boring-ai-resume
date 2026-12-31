<template>
  <div
    role="alert"
    :class="cn('rounded-md border px-3 py-2 text-sm', variant === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-neutral-200 bg-neutral-50 text-neutral-700')"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
import { cn } from "@/lib/utils";

withDefaults(
  defineProps<{
    variant?: "error" | "default";
  }>(),
  { variant: "default" },
);
</script>
