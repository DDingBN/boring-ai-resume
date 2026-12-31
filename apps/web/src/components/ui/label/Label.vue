<template>
  <label :class="cn('text-sm font-medium text-neutral-800', props.class)">
    <slot />
    <span v-if="required" class="ml-0.5 text-red-700">*</span>
  </label>
</template>

<script setup lang="ts">
import { cn } from "@/lib/utils";

const props = defineProps<{
  required?: boolean;
  class?: string;
}>();
</script>
