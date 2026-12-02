/**
 * Annotated screenshots for the in-app help page (/ayuda).
 *
 *   npx tsx scripts/help-screenshots.mts [--base http://localhost:3000] [--out .pr-media/help]
 *
 * Drives a running app whose database holds only the demo seed (never real data): it
 * signs in as the seeded admin, registers a few arrivals and one consultation through the
 * UI, and saves one PNG per step with numbered rings around the controls the guide talks
 * about. Run it against a freshly seeded database, then upload the folder with
 * `scripts/help-upload.mts`.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import "dotenv/config";
import { chromium, type Locator, type Page } from "@playwright/test";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const BASE = arg("base") ?? "http://localhost:3000";
const OUT = path.resolve(arg("out") ?? ".pr-media/help");
mkdirSync(OUT, { recursive: true });

type Mark = { target: Locator; n?: number; pad?: number };

/**
 * Draws a ring (and a numbered badge) over each target; the overlay lives only in this page.
 * A target inside a popover or modal dialog gets its ring inside that element: nothing in
 * the page can paint above the browser's top layer.
 */
async function mark(marks: Mark[]) {
  for (const { target, n, pad = 6 } of marks) {
    await target.first().evaluate(
      (el, { n, pad }) => {
        const box = el.getBoundingClientRect();
        const host = el.closest<HTMLElement>("[popover], dialog") ?? document.body;
        const inTopLayer = host !== document.body;
        const origin = inTopLayer ? host.getBoundingClientRect() : { x: 0, y: 0 };
        const ring = document.createElement("div");
        ring.dataset.helpMark = "";
        Object.assign(ring.style, {
          position: inTopLayer ? "absolute" : "fixed",
          left: `${box.x - origin.x - (inTopLayer ? host.clientLeft : 0) + (inTopLayer ? host.scrollLeft : 0) - pad}px`,
          top: `${box.y - origin.y - (inTopLayer ? host.clientTop : 0) + (inTopLayer ? host.scrollTop : 0) - pad}px`,
          width: `${box.width + pad * 2}px`,
          height: `${box.height + pad * 2}px`,
          border: "3px solid #d6247a",
          borderRadius: "12px",
          boxShadow: "0 0 0 4px rgba(214, 36, 122, 0.22)",
          pointerEvents: "none",
          zIndex: "2147483647",
          boxSizing: "border-box",
        });
        if (n !== undefined) {
          const badge = document.createElement("span");
          badge.textContent = String(n);
          Object.assign(badge.style, {
            position: "absolute",
            left: pad < 0 || inTopLayer ? "4px" : "-14px",
            top: pad < 0 || inTopLayer ? "4px" : "-14px",
            width: "28px",
            height: "28px",
            borderRadius: "50%",
            background: "#d6247a",
            color: "#fff",
            font: "700 15px/28px system-ui, sans-serif",
            textAlign: "center",
            boxShadow: "0 0 0 2px #fff",
          });
          ring.append(badge);
        }
        host.append(ring);
      },
      { n, pad },
    );
  }
}

async function shot(page: Page, name: string, marks: Mark[] = [], options: { maxHeight?: number; fit?: boolean } = {}) {
  // Next's dev indicator is not part of the app.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
  await page.waitForTimeout(350);
  // Grow the viewport to the page's height (within reason) so nothing needs scrolling.
  const original = page.viewportSize()!;
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  const fit = options.fit ?? true;
  const height = fit ? Math.min(Math.max(full, original.height), options.maxHeight ?? 1500) : original.height;
  if (height !== original.height) await page.setViewportSize({ width: original.width, height });
  if (fit) await page.evaluate(() => window.scrollTo(0, 0));
  else if (marks[0]) await marks[0].target.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await mark(marks);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await page.evaluate(() => document.querySelectorAll("[data-help-mark]").forEach((el) => el.remove()));
  if (height !== original.height) await page.setViewportSize(original);
  console.log("✓", name);
}

async function signIn(page: Page) {
  await page.getByLabel("Correo electrónico").fill(process.env.SEED_ADMIN_EMAIL!);
  await page.getByLabel("Contraseña", { exact: true }).fill(process.env.SEED_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await page.waitForURL(/\/llegada/);
}

/** Search by file number and open «Agregar a la cola» for that patient. */
async function openAttach(page: Page, query: string) {
  await page.goto(`${BASE}/llegada`);
  await page.getByPlaceholder(/Mascota, propietario/).fill(query);
  await page.locator("a[href^='/llegada/paciente/']").first().click();
  await page.waitForURL(/\/llegada\/paciente\//);
}

async function attach(page: Page, query: string, options: { reason?: string; emergency?: boolean; note?: string } = {}) {
  await openAttach(page, query);
  if (options.reason) await page.getByText(options.reason, { exact: true }).click();
  if (options.emergency) await page.getByRole("switch", { name: /Emergencia/ }).dispatchEvent("click");
  if (options.note) await page.getByLabel(/Nota/).fill(options.note);
  await page.getByRole("button", { name: /^Agregar/ }).click();
  await page.waitForURL(/\/llegada\/turno\//);
}

const browser = await chromium.launch();
const desktop = await browser.newContext({
  viewport: { width: 1280, height: 820 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  locale: "es-SV",
  timezoneId: "America/El_Salvador",
});
const page = await desktop.newPage();
page.setDefaultTimeout(20_000);

// 1. Sign in
await page.goto(`${BASE}/iniciar-sesion`);
await page.getByLabel("Correo electrónico").fill("tu.correo@example.com");
await shot(page, "01-iniciar-sesion", [
  { target: page.getByLabel("Correo electrónico"), n: 1 },
  { target: page.getByLabel("Contraseña", { exact: true }), n: 2 },
  { target: page.getByRole("button", { name: "Iniciar sesión" }), n: 3 },
]);
await signIn(page);

// 2. Arrival of a patient that already exists
await page.getByPlaceholder(/Mascota, propietario/).fill("Canela");
await page.getByText(/5 resultados/).waitFor();
await shot(page, "03-buscar-paciente", [
  { target: page.getByPlaceholder(/Mascota, propietario/), n: 1 },
  { target: page.locator("a[href^='/llegada/paciente/']").first(), n: 2 },
  { target: page.getByRole("link", { name: /Registrar nuevo paciente/ }).last(), n: 3 },
]);

await openAttach(page, "2026-3");
await page.getByText("Consulta", { exact: true }).click();
await page.getByLabel(/Nota/).fill("Vomita desde ayer");
await shot(page, "04-agregar-a-la-cola", [
  { target: page.getByRole("group", { name: /Quién l[oa] trae hoy/ }).or(page.getByText(/Quién l[oa] trae hoy/)).first(), n: 1 },
  { target: page.locator("label", { has: page.getByRole("switch", { name: /Emergencia/ }) }), n: 2 },
  { target: page.getByRole("group", { name: /Motivo/ }), n: 3 },
  { target: page.getByRole("button", { name: "Agregar a la cola" }), n: 4 },
]);
await page.getByRole("button", { name: "Agregar a la cola" }).click();
await page.waitForURL(/\/llegada\/turno\//);
await shot(page, "05-turno-asignado", [
  { target: page.getByText(/Dile a la persona/), n: 1 },
  { target: page.getByRole("link", { name: "Registrar otra llegada" }), n: 2 },
  { target: page.getByRole("button", { name: "Deshacer" }), n: 3 },
]);

// More arrivals, so the queue and the dashboard have something to show.
await attach(page, "2026-1", { reason: "Vacunas" });
await attach(page, "2026-14", { reason: "Consulta", emergency: true, note: "Atropellada, sangra de una pata" });
await attach(page, "2026-8", { reason: "Control" });
await attach(page, "2026-4", { reason: "Antiparasitario" });

// 3. New patient (three steps)
await page.goto(`${BASE}/llegada/nuevo`);
await page.getByText("Sugerido").waitFor();
await page.getByLabel("Nombre", { exact: true }).fill("Pelusa");
await page.getByText("Felino", { exact: true }).click();
await page.getByText("Hembra", { exact: true }).click();
await shot(page, "06-nuevo-paciente-mascota", [
  { target: page.getByLabel(/Nº de expediente/), n: 1 },
  { target: page.getByLabel("Nombre", { exact: true }), n: 2 },
  { target: page.getByRole("button", { name: /^Siguiente/ }), n: 3 },
]);
await page.getByRole("button", { name: /^Siguiente/ }).click();
await page.getByLabel("Teléfono celular").fill("7555-0142");
await page.getByLabel("Nombres").fill("Gabriela");
await page.getByLabel("Apellidos").fill("Portillo Menjívar");
await shot(page, "07-nuevo-paciente-propietario", [
  { target: page.getByLabel("Teléfono celular"), n: 1 },
  { target: page.getByLabel("Nombres"), n: 2 },
  { target: page.getByRole("button", { name: /^Siguiente/ }), n: 3 },
]);
await page.getByRole("button", { name: /^Siguiente/ }).click();
await page.getByText("Vacunas", { exact: true }).click();
await page.waitForTimeout(700);
await shot(page, "08-nuevo-paciente-hoy", [
  { target: page.locator("label", { has: page.getByRole("switch", { name: /Emergencia/ }) }), n: 1 },
  { target: page.getByRole("group", { name: /Motivo/ }), n: 2 },
  { target: page.getByRole("button", { name: "Guardar y agregar a la cola" }), n: 3 },
]);
await page.getByRole("button", { name: "Guardar y agregar a la cola" }).click();
await page.waitForURL(/\/llegada\/turno\//);

// Dashboard with today's arrivals
await page.goto(`${BASE}/llegada`);
await page.getByText("Llegadas de hoy").waitFor();
await shot(page, "02-llegada-resumen", [
  { target: page.getByPlaceholder(/Mascota, propietario/), n: 1 },
  { target: page.getByRole("link", { name: /Registrar nuevo paciente/ }).first(), n: 2 },
  { target: page.getByText("Hoy en la clínica").locator("xpath=ancestor::*[self::section or self::div][2]"), n: 3 },
]);

// 4. Queue
await page.goto(`${BASE}/cola`);
await page.getByRole("button", { name: /Llamar siguiente/ }).waitFor();
await shot(page, "09-cola", [
  { target: page.getByRole("button", { name: /Llamar siguiente/ }), n: 1 },
  { target: page.getByRole("group", { name: "Estado de la cola" }), n: 2 },
  { target: page.getByRole("button", { name: /Turno 1, Canela/ }), n: 3 },
]);
await page.getByRole("button", { name: /Turno 1, Canela/ }).click();
await page.getByRole("button", { name: "Iniciar atención" }).waitFor();
await shot(page, "10-cola-detalle", [
  { target: page.getByRole("button", { name: "Iniciar atención" }), n: 1, pad: 3 },
  { target: page.getByRole("button", { name: "Llamar", exact: true }), n: 2, pad: 3 },
  { target: page.getByRole("button", { name: /Pasar al frente/ }), n: 3, pad: 3 },
  { target: page.getByRole("button", { name: /Marcar emergencia/ }), n: 4, pad: 3 },
  { target: page.getByRole("button", { name: "Cancelar turno" }), n: 5, pad: 3 },
]);

// 5. Patient record and consultation
await page.getByRole("button", { name: "Iniciar atención" }).click();
await page.waitForURL(/\/pacientes\//);
await page.getByRole("link", { name: "Ver historial clínico" }).waitFor();
await shot(page, "11-expediente", [
  { target: page.getByRole("link", { name: "Nueva consulta" }), n: 1 },
  { target: page.getByRole("button", { name: "Marcar como atendido" }), n: 2 },
  { target: page.getByRole("button", { name: "Devolver a la cola" }), n: 3 },
]);
const recordUrl = page.url();
await page.getByRole("link", { name: "Ver historial clínico" }).click();
await page.getByRole("link", { name: "Nueva consulta" }).waitFor();
await shot(page, "12-historial-clinico", [{ target: page.getByRole("link", { name: "Nueva consulta" }), n: 1 }]);
await page.getByRole("link", { name: "Nueva consulta" }).click();
// The motivo chosen on arrival («Consulta») comes pre-filled.
await page.getByRole("checkbox", { name: "Consulta", exact: true, checked: true }).waitFor();
await page.getByLabel(/Motivo de consulta/).fill("Vómito desde ayer, no quiere comer");
await page.getByLabel(/S — Anamnesis/).fill("Comió restos de pollo el domingo. Tres episodios de vómito, sin diarrea.");
await page.getByLabel(/A — Diagnóstico/).fill("Gastroenteritis aguda (presuntivo)");
await page.getByLabel(/P — Plan/).fill("Dieta blanda 3 días, antiemético, control en 48 h.");
const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/El_Salvador" });
await page.getByLabel(/Próximo control o próxima dosis/).fill(inTwoDays);
await page.getByLabel(/^Peso/).fill("12,4");
await page.getByLabel(/^Temperatura/).fill("38,9");
await page.getByText("Rosadas", { exact: true }).click();
await page.getByText("5 – 6 %", { exact: true }).click();
await shot(
  page,
  "13-consulta-formulario",
  [
    { target: page.getByRole("region", { name: "Motivo de la visita" }), n: 1 },
    { target: page.getByLabel(/Motivo de consulta/), n: 2 },
    { target: page.getByRole("region", { name: "Signos vitales" }), n: 3 },
    { target: page.locator("summary", { hasText: "Vacunas aplicadas" }), n: 4 },
  ],
  { maxHeight: 2400 },
);
await shot(
  page,
  "14-consulta-guardar",
  [
    { target: page.getByRole("button", { name: "Guardar borrador" }), n: 1 },
    { target: page.getByRole("button", { name: "Cerrar consulta" }), n: 2 },
  ],
  { fit: false },
);
await page.getByRole("button", { name: "Guardar borrador" }).click();
await page.waitForURL(/\/consultas\/[0-9a-f-]{36}$/);
await page.getByRole("link", { name: "Editar borrador" }).waitFor();
await shot(
  page,
  "15-consulta-borrador",
  [
    { target: page.getByRole("link", { name: "Editar borrador" }), n: 1 },
    { target: page.getByText("Motivo de la visita", { exact: true }).locator(".."), n: 2 },
  ],
  { maxHeight: 2400 },
);
await page.getByRole("link", { name: "Editar borrador" }).click();
await page.getByRole("button", { name: "Cerrar consulta" }).waitFor();
await page.getByRole("button", { name: "Cerrar consulta" }).click();
await page.getByRole("button", { name: "Sí, cerrar consulta" }).waitFor();
await shot(page, "16-cerrar-consulta", [{ target: page.getByRole("button", { name: "Sí, cerrar consulta" }), n: 1 }], { fit: false });
await page.getByRole("button", { name: "Sí, cerrar consulta" }).click();
await page.getByText(/Consulta cerrada: solo lectura/).first().waitFor();
await page.goto(recordUrl);
await page.getByRole("button", { name: "Marcar como atendido" }).click();
await page.waitForURL(/\/cola/);

// 6. Account menu
await page.goto(`${BASE}/llegada`);
await page.getByRole("button", { name: /^Cuenta de/ }).last().click();
await page.getByRole("link", { name: "Cambiar contraseña" }).waitFor();
await shot(page, "17-menu-cuenta", [
  { target: page.getByRole("group", { name: "Tema de color" }), n: 1 },
  { target: page.getByRole("link", { name: "Cambiar contraseña" }), n: 2 },
  { target: page.getByRole("button", { name: "Cerrar sesión" }), n: 3 },
], { fit: false });

// 7. Administration
await page.goto(`${BASE}/administracion/usuarios`);
await page.getByRole("link", { name: /Nuevo usuario/ }).waitFor();
await shot(page, "18-usuarios", [
  { target: page.getByRole("link", { name: /Nuevo usuario/ }), n: 1 },
  { target: page.getByPlaceholder("Nombre o correo"), n: 2 },
]);
await page.getByRole("link", { name: /Nuevo usuario/ }).click();
await page.getByLabel("Nombre completo").fill("Andrea Sofía Ramos");
await page.getByLabel("Correo electrónico").fill("andrea.ramos@example.com");
await page.getByLabel("Rol").selectOption({ label: "Médico veterinario" });
await shot(page, "19-nuevo-usuario", [
  { target: page.getByLabel("Rol"), n: 1 },
  { target: page.getByRole("button", { name: "Crear usuario" }), n: 2 },
]);
await page.goto(`${BASE}/administracion/usuarios`);
await page.getByRole("link", { name: process.env.SEED_VET_NAME! }).click();
await page.getByRole("button", { name: "Desactivar usuario" }).waitFor();
await shot(page, "20-editar-usuario", [
  { target: page.getByRole("button", { name: "Guardar cambios" }), n: 1 },
  { target: page.getByRole("button", { name: /Enviar enlace para restablecer|Reenviar invitación/ }), n: 2 },
  { target: page.getByRole("button", { name: "Desactivar usuario" }), n: 3 },
]);
await page.goto(`${BASE}/administracion/bitacora`);
await page.getByRole("button", { name: "Filtrar" }).waitFor();
await shot(page, "21-bitacora", [
  { target: page.getByRole("button", { name: "Filtrar" }), n: 1 },
  { target: page.locator("summary").first(), n: 2 },
]);

// 8. Phone layout
const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: "light",
  locale: "es-SV",
  timezoneId: "America/El_Salvador",
  storageState: await desktop.storageState(),
});
const mobile = await phone.newPage();
mobile.setDefaultTimeout(20_000);
await mobile.goto(`${BASE}/cola`);
await mobile.getByRole("button", { name: /Llamar siguiente/ }).waitFor();
await shot(mobile, "22-telefono-cola", [
  { target: mobile.getByRole("navigation").last(), n: 1, pad: -3 },
  { target: mobile.getByRole("button", { name: /Llamar siguiente/ }), n: 2 },
]);
await mobile.getByRole("button", { name: "Más" }).click();
await mobile.getByRole("link", { name: "Cambiar contraseña" }).waitFor();
await shot(mobile, "23-telefono-mas", []);

await browser.close();
