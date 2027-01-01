import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-vue"],
  manifest: {
    name: "Boring AI Resume",
    description: "把当前打开的岗位交给私人工作台。只在你点击插件时读取页面。",
    permissions: ["activeTab", "scripting", "storage"],
    // 工作台地址由用户配置。默认只预授权本地开发地址，其它域名要用户点保存后再申请。
    host_permissions: ["http://127.0.0.1/*", "http://localhost/*"],
    optional_host_permissions: ["http://*/*", "https://*/*"],
  },
});
