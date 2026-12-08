import mongoose from "mongoose";
import { setServers } from "node:dns";
import "../model";
import { PlatformLock } from "../model";
import { config } from "./env";
export * from "../model";
export { mongoose };
export async function connect(uri = config.MONGODB_URI) {
  if (config.MONGODB_DNS_SERVERS) {
    setServers(
      config.MONGODB_DNS_SERVERS.split(",").map((server) => server.trim()),
    );
  }
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await PlatformLock.updateOne(
    { key: "admins" },
    { $setOnInsert: { revision: 0 } },
    { upsert: true },
  );
}
export async function transaction<T>(
  fn: (session: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  return mongoose.connection.transaction(fn) as Promise<T>;
}
