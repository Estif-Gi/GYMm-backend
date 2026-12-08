import { pageSchema } from "../validators/common.validator";
export function page(query: unknown) {
  const p = pageSchema.parse(query);
  return { filter: p.after ? { _id: { $gt: p.after } } : {}, limit: p.limit };
}
