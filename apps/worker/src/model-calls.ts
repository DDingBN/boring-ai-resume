/**
 * 记录模型被调用了几次。收藏岗位时这个数字必须保持 0。
 * 真正的 DeepSeek 客户端会在 M2 接入；现在先放一个可观察的计数器。
 */
let modelCallCount = 0;
let lastModelPayload: unknown = null;

export function getModelCallCount(): number {
  return modelCallCount;
}

export function resetModelCallCount(): void {
  modelCallCount = 0;
  lastModelPayload = null;
}

export function recordModelCall(payload?: unknown): void {
  modelCallCount += 1;
  lastModelPayload = payload ?? null;
}

export function getLastModelPayload(): unknown {
  return lastModelPayload;
}
