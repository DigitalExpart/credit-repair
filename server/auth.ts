import session from "express-session";
import type { Express, Request, Response, NextFunction } from "express";
import connectPg from "connect-pg-simple";
import crypto from "crypto";
import { promisify } from "util";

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
            const hashedPassword = await hashPassword(userData.password);
            console.log("Attempting to create user in DB:", userData.email);
            console.log("User data to insert (redacted password):", { ...userData, password: "[REDACTED]" });

            const [user] = await db
                .insert(users)
                .values({
                    ...userData,
                    password: hashedPassword,
                })
                .returning();

            if (!user) {
                throw new Error("DB insert returned no user");
            }

            console.log("User created successfully:", user.id);
            return user;
        } catch (dbError: any) {
            console.error("Database error during createUser:", dbError);
            // Re-throw with more context
            throw new Error(`DB Error: ${dbError.message || JSON.stringify(dbError)}`);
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
            console.error("Registration error full capture:", error);
            const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
            console.log("Detailing error to client:", errorMessage);
            res.status(500).json({ message: "Failed to register user: " + (errorMessage || "No error message provided") });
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

