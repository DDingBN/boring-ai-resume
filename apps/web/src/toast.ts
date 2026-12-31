import { ref } from "vue";

export type ToastItem = {
  id: number;
  type: "success" | "info" | "warning" | "error";
  message: string;
};

export const toasts = ref<ToastItem[]>([]);
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** 连续提示时先清掉旧消息，避免新旧 toast 叠在一起。 */
export function notify(type: ToastItem["type"], message: string) {
  seq += 1;
  toasts.value = [{ id: seq, type, message }];
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    toasts.value = [];
  }, 4000);
}
