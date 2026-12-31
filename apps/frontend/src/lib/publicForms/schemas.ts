import { z } from "zod";

/**
 * What the public forms may send. Unknown fields are dropped. If the contact
 * form gets a new element in the message files, add it here too (a test
 * reminds you).
 */

const email = z.string().trim().max(254).pipe(z.email());

const uploadedFile = z.object({
  name: z.string().max(300),
  size: z.number().nonnegative(),
  status: z.string().max(50),
  downloadUrl: z.string().max(2000),
});
export type UploadedFile = z.infer<typeof uploadedFile>;

export const contactFormSchema = z.object({
  to: email,
  message: z.string().max(10_000).optional(),
  formData: z.object({
    name: z.string().max(200).optional(),
    phone: z.string().max(100).optional(),
    servicesSelection: z.array(z.string().max(200)).max(50).optional(),
    fileUpload: z.array(uploadedFile).max(50).optional(),
  }),
});
export type ContactForm = z.infer<typeof contactFormSchema>;

const answer = z.union([z.string().max(10_000), z.number(), z.boolean()]);

const funnelForm = z.object({
  formTitle: z.string().max(1000).nullish(),
  formType: z.string().max(100).nullish(),
  selected: z.union([answer, z.array(answer).max(200)]).nullish(),
});
export type FunnelForm = z.infer<typeof funnelForm>;

export const contactFunnelSchema = z.object({
  to: email,
  submitId: z
    .string()
    .regex(/^[0-9a-f]{24}$/i)
    .optional(),
  formData: z
    .array(z.object({ forms: z.array(funnelForm).max(100) }))
    .max(100),
});
export type ContactFunnel = z.infer<typeof contactFunnelSchema>;
