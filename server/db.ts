import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error("################################################################");
  console.error("FATAL CONFIGURATION ERROR: DATABASE_URL is NOT set.");
  console.error("In production, this will cause all database-dependent routes to fail.");
  console.error("Please check your .env file and ensure it is in the project root.");
  console.error("################################################################");
}

// Create pool lazily or with a dummy URL to prevent top-level crashes
export const pool = new Pool({
  connectionString: databaseUrl || "postgresql://missing_url_placeholder:5432/nothing",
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

