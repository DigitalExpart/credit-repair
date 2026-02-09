console.log('--- CRITICAL REBOOT: Process starting ---');
console.log('Node Version:', process.version);
console.log('CWD:', process.cwd());

// Load environment variables from .env file
import 'dotenv/config';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Aggressive .env loading
const pathsToTry = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '..', '.env'), // If in dist/
  path.resolve(__dirname, '.env')
];

for (const p of pathsToTry) {
  if (fs.existsSync(p)) {
    console.log(`Loading .env from: ${p}`);
    dotenv.config({ path: p });
  }
}

console.log('DATABASE_URL loaded:', !!process.env.DATABASE_URL);

import express from "express";
import { createServer } from "http";

const app = express();
const httpServer = createServer(app);

// ABSOLUTELY NO DEPENDENCIES ON PROJECT FILES AT TOP LEVEL
app.get("/healthz", (req, res) => {
  res.status(200).send("OK - Pure Express is responding. If you see this, the core process is alive.");
});

(async () => {
  try {
    console.log('Booting with dynamic imports...');

    // Dynamically load project dependencies to prevent top-level crashes
    const { registerRoutes } = await import("./routes");
    const { serveStatic } = await import("./static");

    app.use(express.json());
    app.use(express.urlencoded({ extended: false }));

    console.log('Registering routes...');
    await registerRoutes(httpServer, app).catch(err => {
      console.error('DYNAMIC IMPORT ERROR (routes):', err);
    });

    if (process.env.NODE_ENV === "production") {
      console.log('Mode: PRODUCTION');
      serveStatic(app);
    }

    const port = parseInt(process.env.PORT || "3000", 10);
    console.log(`Port ${port} requested by environment...`);

    httpServer.listen({ port, host: "0.0.0.0" }, () => {
      console.log(`🚀 SUCCESS: Server listening on port ${port}`);
      console.log(`Health check: http://0.0.0.0:${port}/healthz`);
    });

  } catch (bootError) {
    console.error('CRITICAL BOOT ERROR (async block):', bootError);
  }
})();



