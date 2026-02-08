
import 'dotenv/config';
import pg from "pg";

async function diagnose() {
    const { Pool } = pg;
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
    });

    try {
        const client = await pool.connect();
        console.log("Connected to database successfully.");

        const testEmail = `test-${Date.now()}@example.com`;
        try {
            const insertRes = await client.query(`
        INSERT INTO users (email, password, first_name, last_name)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      `, [testEmail, 'testpass', 'Test', 'User']);
            console.log("Insert test: SUCCESS, created ID:", insertRes.rows[0].id);

            // Clean up
            await client.query("DELETE FROM users WHERE id = $1", [insertRes.rows[0].id]);
            console.log("Cleanup test: SUCCESS");
        } catch (e: any) {
            console.error("Insert test: FAILED", e.message, e.detail || "");
        }

        client.release();
    } catch (err) {
        console.error("Diagnosis failed:", err);
    } finally {
        await pool.end();
    }
}

diagnose();
