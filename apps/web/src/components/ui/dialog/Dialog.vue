<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="dialog-overlay fixed inset-0 z-50 bg-black/40" />
      <DialogContent
        :class="cn(
          'fixed z-50 border border-neutral-200 bg-white p-5 shadow-lg outline-none',
          fullscreen
            ? 'inset-0 flex max-h-none max-w-none flex-col gap-4 rounded-none'
            : pinned
              ? 'left-1/2 top-1/2 flex max-h-[85vh] w-[calc(100vw-24px)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-hidden rounded-lg'
              : 'left-1/2 top-1/2 grid max-h-[90vh] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-lg',
        )"
      >
        <div class="flex shrink-0 items-start justify-between gap-3">
          <DialogTitle class="text-lg font-semibold">{{ title }}</DialogTitle>
          <DialogClose class="rounded-md px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100">关闭</DialogClose>
        </div>
        <div v-if="$slots.toolbar" class="grid shrink-0 gap-3">
          <slot name="toolbar" />
        </div>
        <div
          :class="fullscreen || pinned ? 'grid min-h-0 flex-1 gap-3 overflow-y-auto' : 'grid gap-3'"
          :data-testid="pinned ? 'dialog-scroll-body' : undefined"
        >
          <slot />
        </div>
        <div v-if="$slots.footer" class="flex shrink-0 flex-wrap justify-end gap-2">
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { cn } from "@/lib/utils";

defineProps<{
  open: boolean;
  title: string;
  fullscreen?: boolean;
  pinned?: boolean;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
}>();
</script>
