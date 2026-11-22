// Renders public/og.png (1200 x 630) for Open Graph and Twitter cards with Playwright.
// Foundry style: white canvas, faint grid, teal accent, Geist. Run: pnpm og:image
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const font = (pkg, file) =>
  readFileSync(
    fileURLToPath(
      new URL(`../node_modules/@fontsource-variable/${pkg}/files/${file}`, import.meta.url),
    ),
  ).toString("base64");
const geist = font("geist", "geist-latin-wght-normal.woff2");
const mono = font("geist-mono", "geist-mono-latin-wght-normal.woff2");

const rows = [
  ["Supplier GSTIN check character", "pass"],
  ["Intra-state: CGST equals SGST", "fail"],
  ["Tax totals equal the line items", "fail"],
  ["Grand total matches the e-invoice QR", "pass"],
];

const html = `<!doctype html><html><head><style>
@font-face { font-family: Geist; src: url(data:font/woff2;base64,${geist}) format("woff2"); font-weight: 100 900; }
@font-face { font-family: GeistMono; src: url(data:font/woff2;base64,${mono}) format("woff2"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; font-family: Geist; color: #0d0d0f; background: #fff; position: relative; overflow: hidden; }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(10,10,12,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(10,10,12,.06) 1px, transparent 1px); background-size: 56px 56px; -webkit-mask-image: radial-gradient(ellipse 80% 70% at 30% 0%, #000 30%, transparent 75%); }
.wrap { position: absolute; inset: 72px 72px; display: grid; grid-template-columns: 1fr 440px; gap: 56px; }
.logo { display: flex; align-items: center; gap: 12px; font-weight: 600; font-size: 26px; letter-spacing: -0.02em; }
.mark { width: 20px; height: 20px; background: #0d0d0f; clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 100%, 50% 50%, 0 50%); }
.badge { display: inline-flex; align-items: center; gap: 8px; margin-top: 44px; padding: 6px 12px; border-radius: 4px; background: #dff4f1; color: #0b5f58; font-size: 18px; font-weight: 500; }
.dot { width: 7px; height: 7px; border-radius: 99px; background: #0f766e; }
h1 { margin-top: 22px; font-size: 64px; line-height: 1.02; font-weight: 500; letter-spacing: -0.045em; }
p { margin-top: 22px; font-size: 24px; line-height: 1.45; color: #4d4d54; }
.card { align-self: center; border: 1px solid #cfcfd4; border-radius: 12px; background: #fff; box-shadow: 0 30px 80px -20px rgba(10,10,12,.25), 0 8px 24px -8px rgba(10,10,12,.12); overflow: hidden; }
.bar { height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-bottom: 1px solid #e4e4e7; background: #fafafa; }
.bar i { width: 10px; height: 10px; border-radius: 99px; background: #cfcfd4; }
.label { font-family: GeistMono; font-size: 14px; letter-spacing: .08em; text-transform: uppercase; color: #6b6b73; padding: 18px 20px 8px; }
.row { display: flex; align-items: center; gap: 12px; padding: 12px 20px; border-top: 1px solid #e4e4e7; font-size: 19px; }
.pass { color: #097350; } .fail { color: #c62828; }
.ic { width: 22px; height: 22px; flex: none; }
.foot { display: flex; justify-content: space-between; padding: 14px 20px; border-top: 1px solid #e4e4e7; background: #fafafa; font-size: 17px; color: #4d4d54; }
.pill { padding: 3px 10px; border-radius: 99px; background: rgba(154,82,10,.1); color: #9a520a; font-weight: 500; }
</style></head><body><div class="grid"></div><div class="wrap">
<div><div class="logo"><span class="mark"></span>InvoiceLens</div>
<span class="badge"><span class="dot"></span>Interactive demo, simulated data</span>
<h1>GST invoices in. Checked, schema-locked JSON out.</h1>
<p>Reads PDFs, scans and phone photos, checks every number against GST rules, and sends only the doubtful ones to a person.</p></div>
<div class="card"><div class="bar"><i></i><i></i><i></i></div><div class="label">Checks · synthetic invoice</div>
${rows
  .map(
    ([t, s]) =>
      `<div class="row"><svg class="ic ${s}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${
        s === "pass"
          ? '<path d="M4 10.5l3.6 3.6L16 5.8"/>'
          : '<circle cx="10" cy="10" r="7.5"/><path d="M10 6.5v4M10 13.5v.01"/>'
      }</svg>${t}</div>`,
  )
  .join("")}
<div class="foot"><span>2 problems: sent to review</span><span class="pill">Needs review</span></div></div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL("../public/og.png", import.meta.url)) });
await browser.close();
console.log("wrote public/og.png");
