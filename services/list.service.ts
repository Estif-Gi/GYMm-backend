import { page } from "../utils/pagination";
import { clean } from "../serializers/index";
export async function list(model: any, filter: any, query: any, view = clean) {
  const p = page(query);
  const rows = await model
    .find({ $and: [filter, p.filter] })
    .sort({ _id: 1 })
    .limit(p.limit + 1);
  return {
    items: rows.slice(0, p.limit).map(view),
    nextCursor: rows.length > p.limit ? String(rows[p.limit - 1]._id) : null,
  };
}
