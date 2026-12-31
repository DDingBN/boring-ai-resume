<template>
  <textarea
    :value="modelValue"
    :rows="rows"
    :class="cn('flex min-h-20 w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm shadow-sm outline-none placeholder:text-neutral-400 focus-visible:ring-2 focus-visible:ring-neutral-400', props.class)"
    @input="onInput"
  />
</template>

<script setup lang="ts">
import { cn } from "@/lib/utils";

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    rows?: number;
    class?: string;
  }>(),
  { rows: 4 },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

function onInput(event: Event) {
  emit("update:modelValue", (event.target as HTMLTextAreaElement).value);
}
</script>
