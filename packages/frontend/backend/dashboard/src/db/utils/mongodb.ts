import mongoose from "mongoose";
import { chooseDatabaseName } from "./databaseName";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please define the MONGODB_URI environment variable");
}

/**
 * Cached connection for MongoDB.
 */
interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongoose: MongooseCache | undefined;
  // eslint-disable-next-line no-var
  var loggedDatabaseName: string | undefined;
}

let cached: MongooseCache = global.mongoose || { conn: null, promise: null };

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null };
}

/** Name of the connected database, for logs and scripts. */
export function connectedDatabaseName(): string {
  return mongoose.connection.name;
}

/** In development, once: which database this is. Never its address. */
function logDatabaseName() {
  if (process.env.NODE_ENV !== "development") return;
  const name = connectedDatabaseName();
  if (global.loggedDatabaseName === name) return;
  global.loggedDatabaseName = name;
  console.info(`MongoDB: database "${name}"`);
}

export async function dbConnect() {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(MONGODB_URI as string, {
        dbName: chooseDatabaseName(process.env),
      })
      .then((mongoose) => {
        logDatabaseName();
        return mongoose;
      })
      .catch((error) => {
        // Otherwise every later request would get this same failure.
        cached.promise = null;
        throw error;
      });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}

/** Does the database answer? Asks for nothing that is in it. */
export async function pingDatabase(): Promise<void> {
  await dbConnect();
  await mongoose.connection.db!.admin().ping();
}

export default dbConnect;
