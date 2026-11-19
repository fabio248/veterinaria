// Prisma CLI config (migrate, generate, seed). Runs outside the Next.js app, so it
// reads process.env directly instead of going through EnvConfigService.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // react-server condition lets `server-only` modules load outside Next.js.
    seed: "tsx --conditions=react-server prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct (unpooled) connection on Neon; locally both URLs are the same.
    url: process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"],
  },
});
