<template>
  <article class="a4-preview" data-testid="a4-preview">
    <header class="a4-head">
      <h2>{{ resume.basics.name || "未填写姓名" }}</h2>
      <p v-if="contacts.length" class="a4-contact">
        <span v-for="(item, index) in contacts" :key="item" class="a4-contact-item">
          <span v-if="index > 0" class="a4-contact-sep">·</span>{{ item }}
        </span>
      </p>
      <p v-if="resume.targetRole" class="a4-role">求职方向：{{ resume.targetRole }}</p>
    </header>
    <section v-if="resume.summary">
      <h3>摘要</h3>
      <p :data-placeholder-id="'summary'">{{ resume.summary }}</p>
    </section>
    <section v-if="resume.skills.length">
      <h3>技能</h3>
      <p>{{ resume.skills.map((item) => item.text).join(" · ") }}</p>
    </section>
    <section v-if="resume.education.length">
      <h3>教育经历</h3>
      <div v-for="item in resume.education" :key="item.id" class="a4-block">
        <strong>{{ item.title }}</strong>
        <span>{{ item.role }} {{ item.period }}</span>
        <ul>
          <li v-for="bullet in item.bullets" :key="bullet.id" :data-placeholder-id="bullet.id">{{ bullet.text }}</li>
        </ul>
      </div>
    </section>
    <section v-if="resume.work.length">
      <h3>工作经历</h3>
      <div v-for="item in resume.work" :key="item.id" class="a4-block">
        <strong>{{ item.title }}</strong>
        <span>{{ item.role }} {{ item.period }}</span>
        <ul>
          <li v-for="bullet in item.bullets" :key="bullet.id" :data-placeholder-id="bullet.id">{{ bullet.text }}</li>
        </ul>
      </div>
    </section>
    <section v-if="resume.projects.length">
      <h3>项目经历</h3>
      <div v-for="item in resume.projects" :key="item.id" class="a4-block">
        <strong>{{ item.title }}</strong>
        <span>{{ item.role }} {{ item.period }}</span>
        <ul>
          <li v-for="bullet in item.bullets" :key="bullet.id" :data-placeholder-id="bullet.id">{{ bullet.text }}</li>
        </ul>
      </div>
    </section>
  </article>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Resume } from "@boring-ai-resume/shared";

const props = defineProps<{ resume: Resume }>();
const contacts = computed(() =>
  [props.resume.basics.phone, props.resume.basics.email, props.resume.basics.city].filter(
    (item): item is string => Boolean(item),
  ),
);
</script>

<style scoped>
.a4-preview {
  width: min(210mm, 100%);
  min-height: 297mm;
  margin: 0 auto;
  padding: 16mm;
  background: #fff;
  color: #111;
  /* 简历纸张不用界面英文字体，打印时也不等外链字体。 */
  font-family: "PingFang SC", "MiSans", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  box-shadow: 0 8px 24px rgb(15 23 42 / 8%);
  line-height: 1.65;
  word-break: break-word;
}
.a4-head h2 {
  margin: 0 0 8px;
  font-size: 26px;
}
.a4-contact,
.a4-role {
  margin: 0 0 8px;
  color: #374151;
}
.a4-contact {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 0;
}
.a4-contact-item {
  white-space: nowrap;
}
.a4-contact-sep {
  margin: 0 6px;
}
h3 {
  margin: 18px 0 8px;
  font-size: 16px;
  border-bottom: 1px solid #e5e7eb;
}
.a4-block {
  margin-bottom: 12px;
  break-inside: auto;
}
.a4-block span {
  display: block;
  color: #4b5563;
  font-size: 13px;
}
ul {
  margin: 6px 0 0;
  padding-left: 18px;
}
li {
  break-inside: auto;
  margin-bottom: 4px;
}
@media print {
  .a4-preview {
    width: auto;
    min-height: auto;
    box-shadow: none;
    padding: 0;
    font-family: "PingFang SC", "MiSans", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  }
}
@media (max-width: 480px) {
  .a4-preview {
    min-height: auto;
    padding: 16px;
  }
}
</style>
