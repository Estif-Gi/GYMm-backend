import { config } from "../config/env";
import { str, mixed, model } from "./schema.factory";
export const Gym = model(
  "Gym",
  {
    name: str,
    slug: str,
    description: String,
    location: String,
    timezone: { type: String, default: config.DEFAULT_TIMEZONE },
    currency: { type: String, default: config.DEFAULT_CURRENCY },
    openingHours: mixed,
    published: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    ownerPermissions: { type: mixed, default: () => ({}) },
    reminderLeadDays: { type: Number, default: 7 },
    theme: {
      type: mixed,
      default: () => ({
        primary: "#16324F",
        secondary: "#547AA5",
        accent: "#FFB000",
        background: "#FFFFFF",
      }),
    },
  },
  [[{ slug: 1 }, { unique: true }], [{ published: 1, _id: 1 }]],
);
