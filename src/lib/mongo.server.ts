import type { Db } from "mongodb";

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
    console.error("[MongoDB] MONGODB_URI is not set on the server.");
    throw new MongoError("not_configured");
  }
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    maxPoolSize: 4,
    minPoolSize: 0,
  });
  try {
    await client.connect();
    const db = client.db(process.env["MONGODB_DB"] || "arogyasync");
    if (!indexed) {
      await Promise.all([
        db.collection("users").createIndex({ userId: 1 }, { unique: true }),
        db.collection("checkups").createIndex({ userId: 1, recordedAt: -1 }),
        db.collection("ai_consultations").createIndex({ userId: 1, createdAt: -1 }),
        db.collection("health_connections").createIndex({ userId: 1 }, { unique: true }),
        // A sign-in ticket for Google Health that is never used removes itself.
        db.collection("oauth_states").createIndex({ createdAt: 1 }, { expireAfterSeconds: 900 }),
      ]);
      indexed = true;
    }
    return await run(db);
  } catch (error) {
    if (error instanceof MongoError) throw error;
    // The driver's messages can carry the host name, so only the error name is logged.
    console.error(
      `[MongoDB] Request failed: ${error instanceof Error ? error.name : "unknown error"}`,
    );
    throw new MongoError("unavailable");
  } finally {
    await client.close().catch(() => undefined);
  }
}
