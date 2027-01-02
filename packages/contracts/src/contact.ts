import { z } from "zod";
import { SiteLocale } from "./catalogue";

export const CONTACT_TOPICS = ["question", "profile", "personal_data", "complaint"] as const;
export const ContactTopic = z.enum(CONTACT_TOPICS);
export type ContactTopic = z.infer<typeof ContactTopic>;

/** The form on "Контакти" (D-128). The message goes by e-mail and is not kept in the database. */
export const ContactRequest = z.object({
  /** One line: it is used in the subject of the e-mail. */
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\p{Cc}]*$/u),
  email: z.string().trim().toLowerCase().email().max(200),
  topic: ContactTopic,
  message: z.string().trim().min(10).max(3000),
  locale: SiteLocale,
  /** Hidden from people; only bots fill it in, and then nothing is sent. */
  website: z.string().max(500).default(""),
});
export type ContactRequest = z.input<typeof ContactRequest>;
