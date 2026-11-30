import { z } from "zod";
export const text = (max) => z.string().trim().max(max);
const safe = (max) =>
  text(max)
    .min(1)
    .refine((v) => !/^[-=+@\t\r]/.test(v), "Formula-like text is not allowed");
const money = z
  .number()
  .finite()
  .min(0)
  .max(1000000)
  .refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7,
    "Use at most two decimals",
  );
export const productSchema = z
  .object({
    item_name: safe(120),
    pack_size: safe(60),
    aliases: text(300)
      .default("")
      .refine((v) => !/^[-=+@\t\r]/.test(v)),
    retail_price: money,
    wholesale_price: money,
    min_wholesale_qty: z.number().int().min(1).max(100000),
    stock_status: z.enum(["In Stock", "Out of Stock"]),
  })
  .strict()
  .refine(
    (v) => v.wholesale_price <= v.retail_price,
    "Wholesale price exceeds retail price",
  );
export const chatSchema = z
  .object({
    message: text(1000).min(1),
    history: z
      .array(
        z
          .object({ role: z.enum(["user", "assistant"]), content: text(2000) })
          .strict(),
      )
      .max(10)
      .default([]),
    channel: z.enum(["web", "widget"]).default("web"),
  })
  .strict();
export const intentSchema = z
  .object({
    intent: z.enum([
      "quote",
      "stock_check",
      "product_info",
      "policy_question",
      "greeting",
      "off_topic",
      "negotiation",
      "contact_email",
      "contact_phone",
      "contact_human",
      "acknowledgement",
      "clarification",
      "complaint",
    ]),
    language: z.enum(["en", "hinglish", "hi"]),
    message: text(300),
    policy_query: text(300).nullable(),
    items: z
      .array(
        z
          .object({
            requested_text: text(120),
            product_id: z.string().nullable(),
            candidate_ids: z.array(z.string()).max(10),
            quantity: z
              .number()
              .finite()
              .nullable()
              .transform((v) =>
                v === null
                  ? null
                  : Math.max(1, Math.min(100000, Math.round(v))),
              ),
            unit: z.enum(["packs", "pieces"]),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export const answerSchema = z
  .object({
    answer: text(2000),
    citations: z.array(z.number().int().min(1)).max(5),
    answerable: z.boolean(),
  })
  .strict();
export function validateProducts(rows) {
  const result = rows.map((r) => productSchema.parse(r));
  const seen = new Set();
  for (const r of result) {
    const key = (r.item_name + "|" + r.pack_size).toLowerCase();
    if (seen.has(key)) throw Error("Duplicate product name and pack size");
    seen.add(key);
  }
  return result;
}
export const settingsSchema = z
  .object({
    shop_name: text(120).min(1),
    city: text(120),
    address: text(300),
    whatsapp_number: z.string().regex(/^(\d{10,13})?$/),
    business_hours: text(300),
    price_note: text(300),
    quote_validity_days: z.number().int().min(1).max(365),
    widget_allowed_origins: z
      .array(
        z.url().refine((v) => {
          try {
            return new URL(v).origin === v && /^https?:/.test(v);
          } catch {
            return false;
          }
        }),
      )
      .max(20),
  })
  .strict();