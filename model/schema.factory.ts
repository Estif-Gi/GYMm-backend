import mongoose, { Schema, type SchemaDefinition, type Model } from "mongoose";

export const id = { type: Schema.Types.ObjectId, required: true };
export const optId = { type: Schema.Types.ObjectId };
export const str = { type: String, required: true };
export const status = {
  type: String,
  enum: ["ACTIVE", "INACTIVE"],
  default: "ACTIVE",
};
export const visibility = {
  type: String,
  enum: ["PUBLIC", "PRIVATE"],
  default: "PRIVATE",
};
export const mixed = Schema.Types.Mixed;
export function model(
  name: string,
  fields: SchemaDefinition,
  indexes: [Record<string, 1 | -1>, Record<string, unknown>?][] = [],
): Model<any> {
  const schema = new Schema(fields, { timestamps: true, strict: "throw" });
  for (const [keys, options] of indexes) schema.index(keys, options);
  return mongoose.model(name, schema);
}
