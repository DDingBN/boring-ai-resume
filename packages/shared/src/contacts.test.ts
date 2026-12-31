import { describe, expect, it } from "vitest";
import { mergeResumeBasics, splitResumeContacts } from "./contacts";

const SAMPLE = `张三
电话：13800138000
邮箱：zhangsan@example.test
城市：上海
https://github.com/example-zhang

工作经历
示例科技 前端开发
负责订单列表页面。`;

describe("T007 contact split", () => {
  it("pulls phone, email and links out of resume text before model input", () => {
    const split = splitResumeContacts(SAMPLE);
    expect(split.contacts.phone).toBe("13800138000");
    expect(split.contacts.email).toBe("zhangsan@example.test");
    expect(split.contacts.links).toContain("https://github.com/example-zhang");
    expect(split.bodyForModel).not.toContain("13800138000");
    expect(split.bodyForModel).not.toContain("zhangsan@example.test");
    expect(split.bodyForModel).toContain("负责订单列表页面");
  });

  it("does not invent a name when the first line looks like a heading", () => {
    const split = splitResumeContacts("个人简历\n电话 13900001111\n做过 Vue 页面");
    expect(split.contacts.name).toBeUndefined();
    expect(split.bodyForModel).not.toContain("13900001111");
  });

  it("merges proofread contacts back locally without letting the model overwrite them", () => {
    const merged = mergeResumeBasics(
      { name: "模型乱写的名字", phone: "000", email: "ai@example.test", city: "北京" },
      { name: "张三", phone: "13800138000", email: "zhangsan@example.test", city: "上海" },
    );
    expect(merged).toEqual({
      name: "张三",
      phone: "13800138000",
      email: "zhangsan@example.test",
      city: "上海",
    });
  });
});
