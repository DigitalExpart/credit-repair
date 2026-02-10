import session from "express-session";
import { sql } from "drizzle-orm";
import type { Express, Request, Response, NextFunction } from "express";
import connectPg from "connect-pg-simple";
import crypto from "crypto";
import { promisify } from "util";
import fs from "fs";
import path from "path";

// Storage for user management
import { db } from "./db";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";

const scryptAsync = promisify(crypto.scrypt);

// Password hashing utilities
async function hashPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(16).toString("hex");
    const buf = (await scryptAsync(password, salt, 64)) as Buffer;
    return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string): Promise<boolean> {
    const [hashedPassword, salt] = stored.split(".");
    const buf = (await scryptAsync(supplied, salt, 64)) as Buffer;
    return buf.toString("hex") === hashedPassword;
}

// User storage functions
class DatabaseStorage {
    async getUser(id: string) {
        const [user] = await db.select().from(users).where(eq(users.id, id));
        return user;
    }

    async getUserByEmail(email: string) {
        const [user] = await db.select().from(users).where(eq(users.email, email));
        return user;
    }

    async createUser(userData: {
        email: string;
        password: string;
        firstName?: string;
        lastName?: string;
    }) {
        try {
            console.log("[createUser] Starting password hashing...");
            const hashedPassword = await hashPassword(userData.password);
            console.log("[createUser] Password hashed. Email:", userData.email);
            console.log("[createUser] Raw data to insert (redacted pw):", { ...userData, password: "[REDACTED]" });

            if (!db) {
                console.error("[createUser] DB instance is undefined!");
                throw new Error("DB instance is not initialized");
            }

            const [user] = await db
                .insert(users)
                .values({
                    ...userData,
                    password: hashedPassword,
                })
                .returning();

            if (!user) {
                console.error("[createUser] DB returned no user record after insert");
                throw new Error("DB insert returned no user record");
            }

            console.log("[createUser] SUCCESS. Created User ID:", user.id);
            return user;
        } catch (dbError: any) {
            console.error("[createUser] FATAL Database error:", dbError);
            const errDetail = dbError instanceof Error ? `${dbError.name}: ${dbError.message}\n${dbError.stack}` : JSON.stringify(dbError);
            throw new Error(`DB Error during creation: ${errDetail}`);
        }
    }

    async upsertUser(userData: {
        id: string;
        email: string;
        firstName?: string;
        lastName?: string;
        profileImageUrl?: string;
    }) {
        const [user] = await db
            .insert(users)
            .values(userData)
            .onConflictDoUpdate({
                target: users.id,
                set: { ...userData, updatedAt: new Date() },
            })
            .returning();
        return user;
    }
}

export const userStorage = new DatabaseStorage();

// Session configuration
function getSession() {
    const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week
    const pgStore = connectPg(session);
    const sessionStore = new pgStore({
        conString: process.env.DATABASE_URL,
        createTableIfMissing: true,
        ttl: sessionTtl,
        tableName: "sessions",
    });

    return session({
        secret: process.env.SESSION_SECRET || "credit-repair-demo-secret-key",
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            maxAge: sessionTtl,
        },
    });
}

// Setup authentication
export async function setupAuth(app: Express) {
    app.set("trust proxy", 1);
    app.use(getSession());
}

// Authentication middleware
export const isAuthenticated = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const user = (req.session as any)?.user;
    if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
    }
    // Attach user to request for downstream handlers
    (req as any).user = { claims: { sub: user.id } };
    next();
};

// Auth routes
export function registerAuthRoutes(app: Express) {
    // Register new user
    app.post("/api/register", async (req, res) => {
        try {
            const { email, password, firstName, lastName } = req.body;

            if (!email || !password) {
                return res.status(400).json({ message: "Email and password are required" });
            }

            // Check if user already exists
            const existingUser = await userStorage.getUserByEmail(email);
            if (existingUser) {
                return res.status(400).json({ message: "User with this email already exists" });
            }

            // Create new user
            const user = await userStorage.createUser({
                email,
                password,
                firstName,
                lastName,
            });

            // Log user in
            (req.session as any).user = user;

            // Return user without password
            const { password: _, ...userWithoutPassword } = user;
            res.json(userWithoutPassword);
        } catch (error: any) {
            console.error("[/api/register] CRITICAL registration error caught:", error);
            let detail = "No detail extracted";
            try {
                if (error instanceof Error) {
                    detail = `ErrorName: ${error.name}, Message: ${error.message}, Stack: ${error.stack}`;
                } else if (typeof error === 'object') {
                    detail = `Object dump: ${JSON.stringify(error, Object.getOwnPropertyNames(error))}`;
                } else {
                    detail = `Primitive: ${String(error)}`;
                }
            } catch (stringErr: any) {
                detail = `Error extracting detail: ${stringErr.message}`;
            }

            console.log("[/api/register] Final error string sent to client:", detail);
            res.status(500).json({ message: "Failed to register user: " + detail });
        }
    });

    // DB Debug Route
    app.get("/api/auth/debug", async (req, res) => {
        try {
            console.log("[/api/auth/debug] Running DB connectivity test...");
            const result = await db.select({ count: sql<number>`count(*)` }).from(users);
            res.json({
                status: "Database connection OK",
                userCount: result[0].count,
                env: {
                    NODE_ENV: process.env.NODE_ENV,
                    HAS_DB_URL: !!process.env.DATABASE_URL,
                    PORT: process.env.PORT,
                    CWD: process.cwd(),
                    __dirname: __dirname,
                    // Check if .env exists in common locations
                    envFileExists: {
                        cwd: fs.existsSync(path.resolve(process.cwd(), '.env')),
                        distParent: fs.existsSync(path.resolve(__dirname, '..', '.env')),
                        dirname: fs.existsSync(path.resolve(__dirname, '.env'))
                    },
                    AVAILABLE_KEYS: Object.keys(process.env).filter(k => !k.toLowerCase().includes('password') && !k.toLowerCase().includes('secret') && !k.toLowerCase().includes('key'))
                }
            });
        } catch (err: any) {
            console.error("[/api/auth/debug] DB Test failed:", err);
            res.status(500).json({
                status: "Database connection FAILED",
                error: err.message,
                stack: err.stack,
                detail: JSON.stringify(err, Object.getOwnPropertyNames(err)),
                env: {
                    NODE_ENV: process.env.NODE_ENV,
                    HAS_DB_URL: !!process.env.DATABASE_URL,
                    PORT: process.env.PORT,
                    CWD: process.cwd(),
                    // Check if .env exists in common locations
                    envFileExists: {
                        cwd: fs.existsSync(path.resolve(process.cwd(), '.env')),
                        distParent: fs.existsSync(path.resolve(__dirname, '..', '.env')),
                        dirname: fs.existsSync(path.resolve(__dirname, '.env'))
                    },
                    AVAILABLE_KEYS: Object.keys(process.env).filter(k => !k.toLowerCase().includes('password') && !k.toLowerCase().includes('secret') && !k.toLowerCase().includes('key'))
                }
            });
        }
    });

    // Login with email/password
    app.post("/api/login", async (req, res) => {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res.status(400).json({ message: "Email and password are required" });
            }

            // Find user by email
            const user = await userStorage.getUserByEmail(email);
            if (!user || !user.password) {
                return res.status(401).json({ message: "Invalid email or password" });
            }

            // Verify password
            const isValidPassword = await comparePasswords(password, user.password);
            if (!isValidPassword) {
                return res.status(401).json({ message: "Invalid email or password" });
            }

            // Log user in
            (req.session as any).user = user;

            // Return user without password
            const { password: _, ...userWithoutPassword } = user;
            res.json(userWithoutPassword);
        } catch (error) {
            console.error("Login error:", error);
            res.status(500).json({ message: "Failed to login" });
        }
    });

    // Demo login - creates/logs in a demo user (kept for backwards compatibility)
    app.get("/api/login", async (req, res) => {
        const demoUser = {
            id: "demo-user-" + Date.now(),
            email: "demo@creditrepair.com",
            firstName: "Demo",
            lastName: "User",
        };

        try {
            const user = await userStorage.upsertUser(demoUser);
            (req.session as any).user = user;
            res.redirect("/");
        } catch (error) {
            console.error("Login error:", error);
            res.redirect("/");
        }
    });

    // Get current user
    app.get("/api/auth/user", isAuthenticated, async (req, res) => {
        try {
            const userId = (req as any).user.claims.sub;
            const user = await userStorage.getUser(userId);
            if (user) {
                const { password: _, ...userWithoutPassword } = user;
                res.json(userWithoutPassword);
            } else {
                res.status(404).json({ message: "User not found" });
            }
        } catch (error) {
            console.error("Error fetching user:", error);
            res.status(500).json({ message: "Failed to fetch user" });
        }
    });

    // Logout
    app.get("/api/logout", (req, res) => {
        req.session.destroy(() => {
            res.redirect("/");
        });
    });

    // Auth callback (no-op for standalone)
    app.get("/api/callback", (req, res) => {
        res.redirect("/");
    });
}

