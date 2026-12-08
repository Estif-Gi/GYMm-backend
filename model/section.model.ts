import { id, str, status, model } from "./schema.factory";
export const Section = model(
  "Section",
  { gymId: id, name: str, description: String, status },
  [[{ gymId: 1, _id: 1 }]],
);
