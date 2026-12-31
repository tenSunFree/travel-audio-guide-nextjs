import { z } from "zod";
import { parseTags, stringifyTags } from "@/shared/lib/tags";

export const productStatusSchema = z.enum(["draft", "published"]);
export const productCategorySchema = z.enum([
  "旅遊小物",
  "生活小物",
  "收納用品",
  "其他",
]);

/** 前台卡片左上角的徽章；"none" 代表不指定，前台改顯示商品分類。 */
export const productBadgeSchema = z.enum([
  "none",
  "bestseller",
  "popular",
  "new",
  "customizable",
  "essential",
  "taipei",
  "outdoor",
]);

export const PRODUCT_BADGE_LABELS: Record<
  z.infer<typeof productBadgeSchema>,
  string
> = {
  none: "不指定（顯示分類）",
  bestseller: "熱銷",
  popular: "人氣",
  new: "新品",
  customizable: "可客製",
  essential: "旅行必備",
  taipei: "台北限定",
  outdoor: "戶外推薦",
};

/** 前台首頁六個快捷圖示會依這些標籤篩選商品（「客製禮贈」則依 customizable）。 */
export const SUGGESTED_PRODUCT_TAGS = [
  "旅行必備",
  "行李收納",
  "台北特色",
  "戶外探索",
  "旅行配件",
] as const;

export const MAX_PRODUCT_TAGS = 8;
export const MAX_PRODUCT_TAG_LENGTH = 20;

// 儲存的 JSON 與後台表單共用同一組標籤限制。表單會先正規化分隔符號並去重，
// 再交給這個 schema 檢查。
const productTagsSchema = z
  .array(z.string().trim())
  .max(MAX_PRODUCT_TAGS, `標籤最多 ${MAX_PRODUCT_TAGS} 個`)
  // 用 refine 檢查每個標籤，錯誤才會掛在 tags 欄位本身，後台表單才顯示得出來。
  .refine((tags) => tags.every((tag) => tag.length > 0), "標籤不可為空白")
  .refine(
    (tags) => tags.every((tag) => tag.length <= MAX_PRODUCT_TAG_LENGTH),
    `每個標籤最多 ${MAX_PRODUCT_TAG_LENGTH} 個字`,
  )
  .refine((tags) => new Set(tags).size === tags.length, "標籤不可重複");

export const productSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  category: productCategorySchema,
  imageUrl: z.string(),
  minPrice: z.number().nonnegative(),
  maxPrice: z.number().nonnegative(),
  status: productStatusSchema,
  featured: z.boolean(),
  // 以下三個欄位是第二階段新增；用 default 讓舊的 products.json 仍可讀取。
  tags: productTagsSchema.default([]),
  customizable: z.boolean().default(false),
  badge: productBadgeSchema.default("none"),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

/**
 * Price fields: when the form input is provided, strings (including empty strings)
 * are allowed; after validation the value is always converted to a number.
 * We intentionally avoid using z.preprocess here because in Zod v4 the preprocess
 * input type degrades to unknown, which prevents the form input type (ProductFormInput)
 * from being usable for string interpolation or comparisons.
 * Instead we use z.union + transform + pipe so the input type is correctly inferred
 * as string | number.
 */
const priceSchema = z
  .union([z.string(), z.number()])
  .transform((value) => {
    if (typeof value === "number") return value;
    const trimmed = value.trim();
    return trimmed === "" ? Number.NaN : Number(trimmed);
  })
  .pipe(z.number({ error: "請輸入價格" }).min(0, "價格不可小於 0"));

/**
 * Tags: the admin form edits them as one comma separated string, while the API
 * and storage use string[]. Same union + transform + pipe approach as priceSchema
 * so the form input type stays `string | string[]`.
 */
const tagsSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    parseTags(
      (typeof value === "string" ? value : value.join(",")).replace(
        /[，、]/g,
        ",",
      ),
    ),
  )
  .pipe(productTagsSchema);

export const productFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "商品名稱至少需要 2 個字")
      .max(100, "商品名稱最多 100 個字"),
    slug: z
      .string()
      .trim()
      .min(2, "網址代稱至少需要 2 個字")
      .max(120, "網址代稱最多 120 個字")
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "只能使用小寫英文、數字與連字號"),
    description: z.string().trim().max(300, "商品說明最多 300 個字"),
    category: productCategorySchema,
    imageUrl: z
      .string()
      .trim()
      .min(1, "請上傳圖片或輸入圖片網址")
      .refine(
        (value) => /^https?:\/\//.test(value) || /^data:image\//.test(value),
        "請上傳圖片或輸入有效的圖片網址",
      ),
    minPrice: priceSchema,
    maxPrice: priceSchema,
    status: productStatusSchema,
    featured: z.boolean(),
    tags: tagsSchema.default([]),
    customizable: z.boolean().default(false),
    badge: productBadgeSchema.default("none"),
  })
  .refine((value) => value.maxPrice >= value.minPrice, {
    message: "最高價格不可低於最低價格",
    path: ["maxPrice"],
  });

export type Product = z.infer<typeof productSchema>;
export type ProductBadge = z.infer<typeof productBadgeSchema>;

/** Form "input" type: minPrice / maxPrice allow string or number (empty string represents not filled) */
export type ProductFormInput = z.input<typeof productFormSchema>;
/** Form "validated" type: minPrice / maxPrice are guaranteed to be numbers; use this type when sending to the API */
export type ProductFormValues = z.output<typeof productFormSchema>;

/** Convert a stored product into the (string based) admin form values. */
export function productToFormInput(product: Product): ProductFormInput {
  return {
    name: product.name,
    slug: product.slug,
    description: product.description,
    category: product.category,
    imageUrl: product.imageUrl,
    minPrice: product.minPrice,
    maxPrice: product.maxPrice,
    status: product.status,
    featured: product.featured,
    tags: stringifyTags(product.tags),
    customizable: product.customizable,
    badge: product.badge,
  };
}
