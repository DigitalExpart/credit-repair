import session from "express-session";
import type { Express, Request, Response, NextFunction } from "express";
import connectPg from "connect-pg-simple";

// Storage for user management
import { db } from "./db";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";

// User storage functions
class DatabaseStorage {
    async getUser(id: string) {
        const [user] = await db.select().from(users).where(eq(users.id, id));
        return user;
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
    // Demo login - creates/logs in a demo user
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
            res.json(user);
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
