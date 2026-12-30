import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { config } from "../config/env";
import { AuthSession } from "../model/auth-session.model";
import { GymUser } from "../model/gym-user.model";
import { User } from "../model/user.model";
import { verify } from "./token.service";

let io: SocketIOServer | null = null;

export function initRealtime(server: HttpServer): SocketIOServer {
  if (io) return io;
  io = new SocketIOServer(server, {
    cors: {
      origin: (origin, cb) =>
        cb(null, !origin || config.origins.includes(origin)),
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use(async (socket, next) => {
    try {
      const token =
        typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : undefined;
      if (!token) return next(new Error("AUTH_REQUIRED"));

      const claims = await verify(token, "access");
      const user = await User.findOne({ _id: claims.sub, status: "ACTIVE" });
      if (!user) return next(new Error("ACCOUNT_INACTIVE"));

      const validSession = await AuthSession.exists({
        _id: claims.sid,
        userId: user._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (!validSession) return next(new Error("SESSION_REVOKED"));

      socket.data.userId = String(user._id);
      next();
    } catch {
      next(new Error("AUTH_INVALID"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.userId as string | undefined;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    await socket.join(`user:${userId}`);

    const memberships = await GymUser.find({ userId, status: "ACTIVE" }).select(
      "gymId roles",
    );
    for (const gu of memberships) {
      const gymId = String(gu.gymId);
      await socket.join(`gym:${gymId}`);
      if (gu.roles.some((r: string) => ["OWNER", "CASHIER"].includes(r))) {
        await socket.join(`gym:${gymId}:staff`);
      }
      if (gu.roles.includes("OWNER")) {
        await socket.join(`gym:${gymId}:owner`);
      }
    }
  });

  return io;
}

export function emitGymEvent(
  gymId: string,
  event: string,
  payload: Record<string, unknown> = {},
  audience: "all" | "staff" | "owner" = "all",
): void {
  if (!io) return;
  const room =
    audience === "all" ? `gym:${gymId}` : `gym:${gymId}:${audience}`;
  io.to(room).emit(event, { gymId, ...payload });
}

export function emitUserEvent(
  userId: string,
  event: string,
  payload: Record<string, unknown> = {},
): void {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}
