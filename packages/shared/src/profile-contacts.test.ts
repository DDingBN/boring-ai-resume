import { describe, expect, it } from "vitest";
import { profileWriteSchema } from "./profile";
import { optionalEmailError, optionalPhoneError, profileLinkError } from "./validate";

const base = {
  basics: { name: "张三" },
  education: [],
  work: [],
  revision: 0,
};

describe("G1 profile contact validation", () => {
  it("allows empty email, phone and links", () => {
    expect(profileWriteSchema.safeParse(base).success).toBe(true);
    expect(optionalEmailError("")).toBeNull();
    expect(optionalPhoneError("")).toBeNull();
  });

  it("accepts common email, phone and http(s) links", () => {
    const parsed = profileWriteSchema.safeParse({
      ...base,
      basics: {
        name: "张三",
        email: "zhangsan@example.test",
        phone: "+86 138-0013-8000",
        links: ["https://github.com/example-zhang"],
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects illegal email, phone and javascript links", () => {
    expect(optionalEmailError("not-an-email")).toBe("邮箱格式不正确");
    expect(optionalPhoneError("not-a-phone")).toBe("电话格式不正确");
    expect(profileLinkError("javascript:alert(1)")).toBe("链接必须是 http 或 https 地址");

    expect(
      profileWriteSchema.safeParse({
        ...base,
        basics: { name: "张三", email: "not-an-email" },
      }).success,
    ).toBe(false);
    expect(
      profileWriteSchema.safeParse({
        ...base,
        basics: { name: "张三", phone: "not-a-phone" },
      }).success,
    ).toBe(false);
    expect(
      profileWriteSchema.safeParse({
        ...base,
        basics: { name: "张三", links: ["javascript:alert(1)"] },
      }).success,
    ).toBe(false);
  });
});
