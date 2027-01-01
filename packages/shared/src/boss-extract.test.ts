import { describe, expect, it } from "vitest";
import { computeDedupeKey } from "./dedupe";
import { extractJobFromHtml } from "./boss-extract";

const detailHtml = `<!doctype html><html lang="zh-CN"><body>
  <div class="job-banner"><div class="info-primary"><div class="name"><h1>Vue 前端</h1><span class="salary">15-25K</span></div><p>北京 海淀区 3-5年 本科</p></div></div>
  <div class="job-detail"><div class="job-sec"><h3>职位描述</h3><div class="job-sec-text">负责 Vue3 页面开发，了解 SSE。参与前端工程化建设。</div></div></div>
  <div class="sider-company"><div class="company-info"><a ka="job-detail-company_custompage" href="/gongsi/demo.html">示例科技</a></div></div>
</body></html>`;

const spaHtml = `<!doctype html><html lang="zh-CN"><body>
  <div class="job-list-box"><ul>
    <li class="job-card-wrapper"><a href="/job_detail/oldJob111.html" data-jobid="oldJob111">旧岗位</a></li>
    <li class="job-card-wrapper active selected"><a href="/job_detail/spaJob222.html" data-jobid="spaJob222">当前选中</a></li>
  </ul></div>
  <div class="job-detail-box">
    <div class="job-detail-header"><h1 class="job-name">全栈偏前端</h1><span class="job-salary">20-30K</span><p class="job-area">上海</p></div>
    <div class="job-detail-company"><a class="company-name">另一家示例</a></div>
    <div class="job-detail-section"><div class="job-sec-text">负责后台管理页面和接口联调，使用 Vue3。</div></div>
  </div>
</body></html>`;

const missingHtml = `<!doctype html><html lang="zh-CN"><body>
  <div class="job-banner"><div class="name"><h1>前端开发</h1></div></div>
  <div class="job-sec-text">只写了岗位职责，没有薪资和城市。</div>
  <div class="company-info"><a>缺字段科技</a></div>
</body></html>`;

const emptyJdHtml = `<!doctype html><html lang="zh-CN"><body>
  <div class="job-banner"><div class="name"><h1>空正文岗位</h1><span class="salary">10-15K</span></div><p>深圳</p></div>
  <div class="sider-company"><div class="company-info"><a>示例科技</a></div></div>
  <div class="job-sec"><h3>职位描述</h3><div class="job-sec-text">   </div></div>
</body></html>`;

const notJobHtml = `<!doctype html><html lang="zh-CN"><body><main><h1>账号设置</h1><p>这里没有招聘职位描述。</p></main></body></html>`;

describe("T017 BOSS job extraction", () => {
  it("reads company, title, salary, city, url, dedupe key and JD from a typical detail page", () => {
    const result = extractJobFromHtml(
      detailHtml,
      "https://www.zhipin.com/job_detail/demoVue001.html?lid=track-1&utm_source=share",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.kind).toBe("boss");
    expect(result.job.company).toBe("示例科技");
    expect(result.job.title).toBe("Vue 前端");
    expect(result.job.salary).toContain("15-25K");
    expect(result.job.city).toContain("北京");
    expect(result.job.jdText).toContain("Vue3");
    expect(result.job.jdText).toContain("SSE");
    expect(result.job.source).toBe("BOSS 直聘");
    expect(result.job.sourceUrl).toContain("/job_detail/demoVue001.html");
    expect(result.job.sourceJobId).toBe("demoVue001");
    expect(result.missingJd).toBe(false);
    expect(result.dedupeKey).toBe(
      computeDedupeKey({
        source: "BOSS 直聘",
        sourceUrl: result.job.sourceUrl,
        sourceJobId: result.job.sourceJobId,
      }),
    );
    expect(result.dedupeKey).toBe("boss:id:demoVue001");
  });

  it("reads the currently selected job after an in-page switch, not the previous card", () => {
    const result = extractJobFromHtml(spaHtml, "https://www.zhipin.com/web/geek/job?query=vue");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.job.title).toBe("全栈偏前端");
    expect(result.job.company).toBe("另一家示例");
    expect(result.job.city).toContain("上海");
    expect(result.job.jdText).toContain("Vue3");
    expect(result.job.sourceJobId).toBe("spaJob222");
    expect(result.dedupeKey).toBe("boss:id:spaJob222");
    expect(result.job.title).not.toBe("旧岗位");
  });

  it("keeps available fields when salary or city is missing", () => {
    const result = extractJobFromHtml(missingHtml, "https://www.zhipin.com/job_detail/missingFields9.html");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.job.company).toBe("缺字段科技");
    expect(result.job.title).toBe("前端开发");
    expect(result.job.jdText).toContain("岗位职责");
    expect(result.job.salary).toBe("");
    expect(result.job.city).toBe("");
    expect(result.missingJd).toBe(false);
  });

  it("asks the user to paste JD when the detail page has an empty body", () => {
    const result = extractJobFromHtml(emptyJdHtml, "https://www.zhipin.com/job_detail/emptyJd001.html");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.job.title).toBe("空正文岗位");
    expect(result.missingJd).toBe(true);
    expect(result.job.jdText.trim()).toBe("");
    expect(result.warnings.join("")).toMatch(/正文|粘贴/);
  });

  it("rejects a non-job page instead of inventing a posting", () => {
    const result = extractJobFromHtml(notJobHtml, "https://example.test/account");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("not_job_page");
    expect(result.message).toMatch(/职位|岗位|粘贴/);
  });

  it("does not treat a BOSS search list without a selected detail as one job", () => {
    const html = `<!doctype html><html><body><h1>搜索职位</h1><div class="job-list-box"><a href="/job_detail/aaa.html">岗位A</a></div></body></html>`;
    const result = extractJobFromHtml(html, "https://www.zhipin.com/web/geek/job?query=vue");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(["not_job_page", "empty_page"]).toContain(result.reason);
  });
});
