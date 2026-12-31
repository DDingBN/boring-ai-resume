import { createRouter, createWebHistory } from "vue-router";
import ProfilePage from "./pages/ProfilePage.vue";
import ResumesPage from "./pages/ResumesPage.vue";
import ResumeEditorPage from "./pages/ResumeEditorPage.vue";
import JobsPage from "./pages/JobsPage.vue";
import JobDetailPage from "./pages/JobDetailPage.vue";
import LoginPage from "./pages/LoginPage.vue";
import { api } from "./api";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/jobs" },
    { path: "/login", component: LoginPage },
    { path: "/profile", component: ProfilePage },
    { path: "/resumes", component: ResumesPage },
    { path: "/resumes/:id", component: ResumeEditorPage },
    { path: "/jobs", component: JobsPage },
    { path: "/jobs/:id", component: JobDetailPage },
  ],
});

router.beforeEach(async (to) => {
  if (to.path === "/login") {
    return true;
  }
  try {
    await api("/api/session");
    return true;
  } catch {
    return { path: "/login", query: { next: to.fullPath } };
  }
});
