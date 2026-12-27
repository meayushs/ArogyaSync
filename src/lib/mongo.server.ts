import { timedSpan } from "./tracing.server";
import type { Db } from "mongodb";
import { logEvent, OperationError } from "./production.server";

export type MongoFailure = "not_configured" | "unavailable";

export class MongoError extends Error {
  constructor(public reason: MongoFailure) {
    super(reason);
  }
}

// Indexes are created once per server instance; the flag holds a finished value only.
let indexed = false;

/**
 * Runs one piece of work against MongoDB Atlas with the connection string from the server's secrets.
 * The connection is opened for this request and closed when it ends, because requests must not share one.
 */
export async function withDb<T>(run: (db: Db) => Promise<T>): Promise<T> {
  const uri = process.env["MONGODB_URI"];
  if (!uri) {
    logEvent("error", "mongo", "not_configured");
    throw new MongoError("not_configured");
  }
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    maxPoolSize: 4,
    minPoolSize: 0,
    socketTimeoutMS: 15000,
  });
  try {
    await client.connect();
    const db = client.db(process.env["MONGODB_DB"] || "arogyasync");
    if (!indexed) {
      await Promise.all([
        db.collection("medications").createIndex({ userId: 1, startDate: 1, _id: 1 }),
        db.collection("medication_logs").createIndex({ userId: 1, date: 1, _id: 1 }),
        db.collection("calorie_logs").createIndex({ userId: 1, recordedAt: -1, _id: -1 }),
        db.collection("calorie_logs").createIndex({ userId: 1, date: -1, _id: -1 }),
        db.collection("users").createIndex({ userId: 1 }, { unique: true }),
        db.collection("checkups").createIndex({ userId: 1, recordedAt: -1 }),
        db.collection("checkups").createIndex({ userId: 1, recordedAt: -1, _id: -1 }),
        db.collection("ai_consultations").createIndex({ userId: 1, createdAt: -1 }),
        db.collection("ai_consultations").createIndex({ userId: 1, createdAt: -1, _id: -1 }),
        db.collection("user_roles").createIndex({ userId: 1 }, { unique: true }),
        db.collection("idempotency_keys").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        db.collection("request_metrics").createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 }),
        db.collection("health_connections").createIndex({ userId: 1 }, { unique: true }),
        // A sign-in ticket for Google Health that is never used removes itself.
        db.collection("oauth_states").createIndex({ createdAt: 1 }, { expireAfterSeconds: 900 }),
      ]);
      indexed = true;
    }
    return await timedSpan("mongo", () => run(db));
  } catch (error) {
    if (error instanceof MongoError || error instanceof OperationError) throw error;
    // The driver's messages can carry the host name, so only the error name is logged.
    logEvent("error", "mongo", "unavailable");
    throw new MongoError("unavailable");
  } finally {
    await client.close().catch(() => undefined);
  }
}
