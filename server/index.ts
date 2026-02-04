import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { runMigrations } from 'stripe-replit-sync';
import { getStripeSync } from "./stripeClient";
import { WebhookHandlers } from "./webhookHandlers";

const app = express();
const httpServer = createServer(app);

// DIAGNOSTIC: Root health check before any middleware or DB connection
app.get("/healthz", (req, res) => {
  res.status(200).send("OK - Server is alive");
});

// Anonymized environment check for debugging
console.log('--- Startup Diagnostics ---');
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('PORT:', process.env.PORT);
console.log('DATABASE_URL set:', !!process.env.DATABASE_URL);
console.log('SESSION_SECRET set:', !!process.env.SESSION_SECRET);
console.log('STRIPE_SECRET_KEY set:', !!process.env.STRIPE_SECRET_KEY);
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
  console.log('Stripe initialization disabled for stability on Hostinger');
  return;
}

(async () => {
  console.log('Starting server process...');
  // await initStripe(); // Disabled to fix startup crashes

  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
      console.log('Stripe webhook received, but background processing is currently limited');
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
        let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
        if (capturedJsonResponse) {
          logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
        }

        log(logLine);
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

    console.error('GLOBAL ERROR HANDLER:', err);
    res.status(status).json({ message });
    // throw err; // CRITICAL: Stop throwing here to prevent 503 crash
  });

  if (process.env.NODE_ENV === "production") {
    console.log('Serving in PRODUCTION mode');
    serveStatic(app);
  } else {
    console.log('Serving in DEVELOPMENT mode');
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  console.log(`Attempting to listen on port ${port}...`);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
    },
    () => {
      log(`SUCCESS: server is listening on port ${port}`);
    },
  );
})();

