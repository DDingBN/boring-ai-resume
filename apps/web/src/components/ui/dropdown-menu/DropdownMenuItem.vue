<template>
  <DropdownMenuItem
    class="flex w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm outline-none hover:bg-neutral-100 data-[highlighted]:bg-neutral-100"
    :class="danger ? 'text-red-700' : ''"
    @select="emit('select')"
  >
    <slot />
  </DropdownMenuItem>
</template>

<script setup lang="ts">
import { DropdownMenuItem } from "reka-ui";

defineProps<{ danger?: boolean }>();
const emit = defineEmits<{ select: [] }>();
</script>
