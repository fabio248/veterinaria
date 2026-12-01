/**
 * Visual snapshots of every route, for before/after review of UI refactors.
 *
 *   npx tsx scripts/visual-snapshots.mts [--out .pr-media/visual/<name>] [--only <shot>] [--port 3200] [--skip-build]
 *
 * Runs against its own database (`veterinaria_visual` on the DATABASE_URL server), which is
 * dropped, migrated and seeded on every run, so two runs see the same data and the dev
 * database is never touched. It builds and starts the app, signs in as the seeded admin,
 * creates a few arrivals and one draft consultation through the app, then captures each
 * screen at 375px mobile and desktop width, light and dark (docs/pull-requests.md).
 * Output goes under .pr-media/ (gitignored) for `gh pr create --attach`.
 */
import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";

import "dotenv/config";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Client } from "pg";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const PORT = Number(arg("port") ?? 3200);
const BASE = `http://localhost:${PORT}`;
const OUT = path.resolve(arg("out") ?? `.pr-media/visual/${execSync("git rev-parse --short HEAD").toString().trim()}`);
const SKIP_BUILD = args.includes("--skip-build");
const ONLY = arg("only"); // substring filter on shot names

const devUrl = new URL(process.env.DATABASE_URL ?? "");
const visualUrl = new URL(devUrl);
visualUrl.pathname = "/veterinaria_visual";
const adminUrl = new URL(devUrl);
adminUrl.pathname = "/postgres";
adminUrl.search = "";

const env = {
  ...process.env,
  DATABASE_URL: visualUrl.toString(),
  DATABASE_URL_UNPOOLED: visualUrl.toString(),
  BETTER_AUTH_URL: BASE,
  NEXT_TELEMETRY_DISABLED: "1",
  ENABLE_COMPONENT_CATALOG: "true",
};

const VIEWPORTS = [
  // docs/pull-requests.md: mobile at 375px and desktop, each in light and dark.
  { name: "mobile-light", viewport: { width: 375, height: 812 }, colorScheme: "light", isMobile: true, hasTouch: true },
  { name: "mobile-dark", viewport: { width: 375, height: 812 }, colorScheme: "dark", isMobile: true, hasTouch: true },
  { name: "desktop-light", viewport: { width: 1280, height: 800 }, colorScheme: "light", isMobile: false, hasTouch: false },
  { name: "desktop-dark", viewport: { width: 1280, height: 800 }, colorScheme: "dark", isMobile: false, hasTouch: false },
] as const;

async function resetDatabase() {
  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  await client.query("DROP DATABASE IF EXISTS veterinaria_visual WITH (FORCE)");
  await client.query("CREATE DATABASE veterinaria_visual");
  await client.end();
  execSync("npx prisma migrate deploy", { env, stdio: "ignore" });
  execSync("npx prisma db seed", { env, stdio: "ignore" });
}

async function startServer() {
  if (await fetch(`${BASE}/iniciar-sesion`).then(() => true, () => false)) throw new Error(`port ${PORT} is already in use`);
  if (!SKIP_BUILD) execSync("npx next build", { env, stdio: "inherit" });
  const server = spawn("npx", ["next", "start", "-p", String(PORT)], { env, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/iniciar-sesion`)).ok) return server;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("server did not start");
}

async function signIn(page: Page, password = process.env.SEED_ADMIN_PASSWORD!) {
  await page.goto(`${BASE}/iniciar-sesion`);
  await page.getByLabel("Correo electrónico").fill(process.env.SEED_ADMIN_EMAIL!);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
}

type Fixtures = { copitoId: string; entryId: string; consultationId: string; userId: string };

/** Creates the data the dynamic routes need, through the app's own API and forms. */
async function seedScenario(context: BrowserContext): Promise<Fixtures> {
  const page = await context.newPage();
  const search = async (q: string) => {
    const res = await page.request.post(`${BASE}/api/arrival/search`, { data: { q } });
    return ((await res.json()) as { patients: { id: string }[] }).patients[0].id;
  };
  const arrive = async (q: string) => {
    const res = await page.request.post(`${BASE}/api/arrivals`, {
      data: { clientRequestId: randomUUID(), patientId: await search(q), allowDuplicate: true },
    });
    return ((await res.json()) as { entry: { id: string } }).entry.id;
  };
  const entryId = await arrive("firulais");
  await arrive("nube");
  await arrive("toby");

  // An emergency in the queue, so its badge and row variant show up.
  await page.goto(`${BASE}/cola`);
  await page.getByRole("button", { name: /Turno \d+, Toby/ }).click();
  await page.getByRole("button", { name: /Marcar emergencia/ }).click();
  await page.waitForLoadState("networkidle");

  const copitoId = await search("copito");
  await page.goto(`${BASE}/consultas/paciente/${copitoId}/nueva`);
  await page.getByLabel("Motivo de consulta").fill("Vómitos desde ayer");
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await page.waitForURL(/\/consultas\/[0-9a-f-]{36}$/);
  const consultationId = page.url().split("/").pop()!;

  await page.goto(`${BASE}/administracion/usuarios`);
  const href = await page.getByRole("link", { name: /Médico Dev/ }).first().getAttribute("href");
  const userId = href!.split("/").pop()!;

  await page.close();
  return { copitoId, entryId, consultationId, userId };
}

type Shot = { name: string; url: string; loggedOut?: boolean; act?: (page: Page) => Promise<void> };

function shots(f: Fixtures): Shot[] {
  return [
    { name: "auth-login", url: "/iniciar-sesion", loggedOut: true },
    {
      name: "auth-login-error",
      url: "/iniciar-sesion",
      loggedOut: true,
      act: async (page) => {
        await page.getByLabel("Correo electrónico").fill(process.env.SEED_ADMIN_EMAIL!);
        await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta-123");
        await page.getByRole("button", { name: "Iniciar sesión" }).click();
        // Not getByRole("alert"): the Next.js route announcer also has that role.
        await page.getByText(/incorrectos|Demasiados intentos|No se pudo iniciar/).waitFor();
      },
    },
    { name: "auth-sin-acceso", url: "/sin-acceso" },
    {
      name: "shell-menu-open",
      url: "/llegada",
      act: async (page) => {
        await page.getByRole("button", { name: "Más opciones" }).first().click();
        await page.waitForTimeout(300);
      },
    },
    { name: "llegada", url: "/llegada" },
    {
      name: "llegada-results",
      url: "/llegada",
      act: async (page) => {
        await page.getByRole("searchbox").fill("copito");
        await page.getByRole("main").getByRole("link", { name: /Copito/ }).first().waitFor();
      },
    },
    {
      name: "llegada-no-results",
      url: "/llegada",
      act: async (page) => {
        await page.getByRole("searchbox").fill("zzqx");
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(800);
      },
    },
    { name: "llegada-nuevo", url: "/llegada/nuevo", act: async (page) => void (await page.getByText("Sugerido").waitFor()) },
    {
      name: "llegada-nuevo-errors",
      url: "/llegada/nuevo",
      act: async (page) => {
        await page.getByText("Sugerido").waitFor();
        await page.getByRole("button", { name: "Guardar y agregar a la cola" }).click();
        await page.waitForTimeout(500);
      },
    },
    { name: "llegada-paciente", url: `/llegada/paciente/${f.copitoId}` },
    { name: "llegada-turno", url: `/llegada/turno/${f.entryId}` },
    { name: "cola", url: "/cola" },
    {
      name: "cola-detail",
      url: "/cola",
      act: async (page) => {
        await page.getByRole("button", { name: /Turno \d+, Firulais/ }).click();
        await page.waitForTimeout(400);
      },
    },
    { name: "paciente", url: `/pacientes/${f.copitoId}` },
    { name: "consultas-historial", url: `/consultas/paciente/${f.copitoId}` },
    { name: "consultas-nueva", url: `/consultas/paciente/${f.copitoId}/nueva` },
    { name: "consultas-detalle", url: `/consultas/${f.consultationId}` },
    { name: "consultas-editar", url: `/consultas/${f.consultationId}/editar` },
    {
      name: "consultas-cerrar-dialog",
      url: `/consultas/${f.consultationId}/editar`,
      act: async (page) => {
        await page.getByRole("button", { name: "Cerrar consulta" }).click();
        await page.waitForTimeout(400);
      },
    },
    { name: "admin-usuarios", url: "/administracion/usuarios" },
    { name: "admin-usuarios-nuevo", url: "/administracion/usuarios/nuevo" },
    {
      name: "admin-usuarios-nuevo-errors",
      url: "/administracion/usuarios/nuevo",
      act: async (page) => {
        await page.getByRole("button", { name: "Crear usuario" }).click();
        await page.getByRole("alert").filter({ hasText: /\S/ }).last().waitFor();
        await page.waitForTimeout(300);
      },
    },
    { name: "admin-usuario", url: `/administracion/usuarios/${f.userId}` },
    {
      name: "admin-usuario-desactivar",
      url: `/administracion/usuarios/${f.userId}`,
      act: async (page) => {
        await page.getByRole("button", { name: "Desactivar usuario" }).click();
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(300);
      },
    },
    { name: "admin-bitacora", url: "/administracion/bitacora" },
    // Shared component catalog; ignored (fails) on commits from before it existed.
    { name: "catalogo", url: "/componentes" },
  ];
}

async function capture(browser: Browser, storageState: string, f: Fixtures) {
  for (const vp of VIEWPORTS) {
    const dir = path.join(OUT, vp.name);
    mkdirSync(dir, { recursive: true });
    for (const shot of shots(f)) {
      if (ONLY && !shot.name.includes(ONLY)) continue;
      const context = await browser.newContext({
        viewport: vp.viewport,
        colorScheme: vp.colorScheme,
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        reducedMotion: "reduce",
        locale: "es-CR",
        timezoneId: "America/Costa_Rica",
        storageState: shot.loggedOut ? undefined : storageState,
      });
      const page = await context.newPage();
      try {
        await page.goto(`${BASE}${shot.url}`, { waitUntil: "networkidle" });
        await shot.act?.(page);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: path.join(dir, `${shot.name}.png`), fullPage: true, animations: "disabled", caret: "hide" });
        console.log(`✓ ${vp.name}/${shot.name}`);
      } catch (error) {
        console.error(`✗ ${vp.name}/${shot.name}: ${(error as Error).message.split("\n")[0]}`);
      } finally {
        await context.close();
      }
    }
  }
}

async function main() {
  console.log(`Output: ${OUT}`);
  await resetDatabase();
  const server = await startServer();
  let browser: Browser | undefined;
  try {
    // The installed Chrome, so no Playwright browser download is needed.
    browser = await chromium.launch({ channel: process.env.VISUAL_BROWSER_CHANNEL ?? "chrome" });
    const context = await browser.newContext();
    await signIn(await context.newPage());
    await context.pages()[0].waitForURL(/\/llegada$/);
    const storageState = path.join(OUT, ".auth.json");
    mkdirSync(OUT, { recursive: true });
    await context.storageState({ path: storageState });
    const fixtures = await seedScenario(context);
    await context.close();
    await capture(browser, storageState, fixtures);
  } finally {
    await browser?.close();
    process.kill(-server.pid!);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
