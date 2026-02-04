console.log('--- CRITICAL: Process starting ---');
console.log('Node Version:', process.version);
console.log('Platform:', process.platform);

import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";

const app = express();
const httpServer = createServer(app);

// Root health check - NO DEPENDENCIES
app.get("/healthz", (req, res) => {
  res.status(200).send("OK - Server is alive and responding");
});

// Diagnostic route
app.get("/env-check", (req, res) => {
  res.json({
    node: process.version,
    env: process.env.NODE_ENV,
    port: process.env.PORT,
    has_db: !!process.env.DATABASE_URL,
    has_stripe: !!process.env.STRIPE_SECRET_KEY,
  });
});

console.log('--- Startup Diagnostics ---');
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('PORT:', process.env.PORT);
console.log('--- End Diagnostics ---');

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

async function initStripe() {
  console.log('Stripe initialization skipped for cold start stability');
  return;
}

(async () => {
  try {
    console.log('Starting async boot sequence...');

    app.post(
      '/api/stripe/webhook',
      express.raw({ type: 'application/json' }),
      async (req, res) => {
        res.status(200).json({ received: true });
      }
    );

    app.use(
      express.json({
        verify: (req, _res, buf) => {
          req.rawBody = buf;
        },
      }),
    );

    app.use(express.urlencoded({ extended: false }));

    app.use((req, res, next) => {
      const start = Date.now();
      const path = req.path;
      let capturedJsonResponse: Record<string, any> | undefined = undefined;

      const originalResJson = res.json;
      res.json = function (bodyJson, ...args) {
        capturedJsonResponse = bodyJson;
        return originalResJson.apply(res, [bodyJson, ...args]);
      };

      res.on("finish", () => {
        const duration = Date.now() - start;
        if (path.startsWith("/api")) {
          log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
        }
      });

      next();
    });

    console.log('Registering routes...');
    await registerRoutes(httpServer, app).catch(err => {
      console.error('FAILED TO REGISTER ROUTES:', err);
    });

    app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
      const status = err.status || err.statusCode || 500;
      const message = err.message || "Internal Server Error";
      console.error('GLOBAL ERROR:', err);
      res.status(status).json({ message });
    });

    if (process.env.NODE_ENV === "production") {
      console.log('Mode: PRODUCTION');
      serveStatic(app);
    } else {
      console.log('Mode: DEVELOPMENT');
      const { setupVite } = await import("./vite");
      await setupVite(httpServer, app);
    }

    const port = parseInt(process.env.PORT || "5000", 10);
    console.log(`Port ${port} requested...`);

    httpServer.on('error', (e: any) => {
      if (e.code === 'EADDRINUSE') {
        console.error(`CRITICAL: Port ${port} already in use!`);
      } else {
        console.error('SERVER ERROR:', e);
      }
    });

    httpServer.listen({ port, host: "0.0.0.0" }, () => {
      console.log(`🚀 SUCCESS: Server listening on port ${port}`);
    });

  } catch (bootError) {
    console.error('CRITICAL BOOT ERROR:', bootError);
  }
})();


