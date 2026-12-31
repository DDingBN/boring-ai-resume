import { ElMessage } from "element-plus";

/** 连续提示时先关掉旧消息，避免新旧 toast 叠在一起。 */
export function notify(type: "success" | "info" | "warning" | "error", message: string) {
  ElMessage.closeAll();
  ElMessage({ type, message, duration: 2800, grouping: true });
}
