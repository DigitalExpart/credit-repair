import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.warn(
    "CRITICAL: DATABASE_URL is not set. Database queries will fail.",
  );
}

// Create pool lazily or safely
export const pool = new Pool(databaseUrl ? {
  connectionString: databaseUrl,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
} : {});

export const db = drizzle(pool, { schema });


// Add a simple connectivity test
export async function testDbConnection() {
  if (!databaseUrl) return false;
  try {
    const client = await pool.connect();
    client.release();
    return true;
  } catch (err) {
    console.error("Database connection test failed:", err);
    return false;
  }
}

