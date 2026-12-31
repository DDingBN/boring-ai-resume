import { z } from "zod";

export const workItemSchema = z.object({
  id: z.string().min(1),
  company: z.string(),
  title: z.string().optional(),
  period: z.string().optional(),
  responsibilities: z.string().optional(),
  notes: z.string().optional(),
});

export const educationItemSchema = z.object({
  id: z.string().min(1),
  school: z.string(),
  degree: z.string().optional(),
  period: z.string().optional(),
  details: z.string().optional(),
});

export const profileBasicsSchema = z.object({
  name: z.string(),
  phone: z.string().optional(),
  email: z.string().optional(),
  city: z.string().optional(),
  links: z.array(z.string()).optional(),
});

/** 保存个人资料时必须带当前 revision，防止旧页面把新内容覆盖掉。 */
export const profileWriteSchema = z.object({
  basics: profileBasicsSchema,
  education: z.array(educationItemSchema),
  work: z.array(workItemSchema),
  revision: z.number().int().nonnegative(),
});

export const profileSchema = profileWriteSchema.extend({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type Profile = z.infer<typeof profileSchema>;
export type ProfileWrite = z.infer<typeof profileWriteSchema>;

export const emptyProfile = (): ProfileWrite => ({
  basics: { name: "" },
  education: [],
  work: [],
  revision: 0,
});
