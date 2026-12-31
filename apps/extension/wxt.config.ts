import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-vue"],
  manifest: {
    name: "求职助手",
    description: "把当前岗位交给私人工作台。M1 仅保证扩展可构建。",
    permissions: ["activeTab", "storage"],
  },
});
