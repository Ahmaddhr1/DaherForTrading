import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

// One shared connection per server instance. On serverless hosting (Vercel)
// many requests hit a cold instance at once and instances are frozen and
// thawed between requests, so:
//  - everyone waiting on a cold start shares ONE connect() (cached promise);
//  - "connected" is read from mongoose itself every time, never remembered in
//    a flag that could go stale after the socket died while the instance slept;
//  - a failed attempt is not cached, and is retried once before giving up;
//  - connecting fails fast (8 s) instead of hanging until the platform kills
//    the request, which is what showed up as random "try again" errors.
const state = (globalThis.__invMongo ||= { promise: null });

const OPTIONS = {
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 8000,
  socketTimeoutMS: 45000,
  maxPoolSize: 10,
  bufferCommands: true,
};

function connectOnce() {
  if (!state.promise) {
    state.promise = mongoose
      .connect(process.env.DATABASE_CONNECTION, OPTIONS)
      .then(() => mongoose)
      .catch((err) => {
        state.promise = null;
        throw err;
      });
  }
  return state.promise;
}

export async function connectToDB() {
  // 1 = connected. Anything else (0 disconnected, 3 disconnecting, or a
  // promise left over from a dead connection) means connect afresh.
  if (mongoose.connection.readyState === 1) return;
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) state.promise = null;

  try {
    await connectOnce();
  } catch (first) {
    console.error("MongoDB connection error (retrying once):", first?.message);
    state.promise = null;
    try {
      await connectOnce();
    } catch (err) {
      console.error("MongoDB connection error:", err);
      throw new Error("MongoDB connection failed");
    }
  }
}
