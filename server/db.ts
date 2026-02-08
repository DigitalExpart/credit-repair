import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL environment variable is required in production but was not found.");
  }
  console.warn(
    "CRITICAL: DATABASE_URL is not set. Database queries will fail.",
  );
}

// Create pool with clear error if connection fails
export const pool = new Pool({
  connectionString: databaseUrl || "postgresql://localhost:5432/postgres",
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: databaseUrl?.includes("neon.tech") ? { rejectUnauthorized: false } : false,
});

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

