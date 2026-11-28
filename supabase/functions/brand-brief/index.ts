// Brand questionnaire for Custom Logo Design / Starter Brand Kit (tbdezign.com popup).
//   POST { ref?, product, lang, data, images:[{name,data}], final?, later?, page? }
//        saves the brief; final → email the customer a copy + email the studio; later → email the customer a link to finish
//   GET  ?ref=xxxx       → the saved answers, to pick up where they left off
//   GET  ?img=ref/n      → one of the uploaded images (redirect to a signed link)
// Deployed on Supabase as a one-line import of this file pinned to a commit (same as apparel-checkout).
import { customerCopy, finishLater, toStudio, type Brief } from "./email.ts";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const FROM = "TBDezign Print <brief@tbdezign.com>";
const STUDIO = "info@tbdezign.com";
const SELF = `${SB_URL}/functions/v1/brand-brief`;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n).trim();
const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => clip(x, 60)).filter(Boolean).slice(0, n);
const okEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const newRef = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 10);

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
  if (!r.ok) throw new Error("db " + r.status + " " + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}
async function send(to: string, m: { subject: string; html: string }, replyTo: string) {
  if (!RESEND) throw new Error("RESEND_API_KEY missing");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: replyTo, subject: m.subject, html: m.html }),
  });
  if (!r.ok) throw new Error("email " + r.status + " " + (await r.text()).slice(0, 200));
}
// images → private storage (bucket "photos", folder briefs/<ref>/)
async function saveImage(ref: string, n: number, f: { name?: string; data?: string }) {
  const m = /^data:(image\/[\w.+-]+|application\/pdf);base64,(.*)$/s.exec(String(f.data || ""));
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > 10 * 1024 * 1024) return null;
  const name = clip(f.name || "image", 80).replace(/[^\w.\-]+/g, "_") || "image";
  const path = `briefs/${ref}/${n}-${name}`;
  const up = await fetch(`${SB_URL}/storage/v1/object/photos/${path}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": m[1], "x-upsert": "true" }, body: bytes,
  });
  if (!up.ok) throw new Error("upload " + up.status);
  return { n, name, path };
}
// the answers we keep (everything else the browser sends is ignored)
function clean(d: any) {
  const card: Record<string, string> = {};
  if (d && d.card && typeof d.card === "object") for (const k of ["Name", "Title", "Phone", "Email", "Website", "Social", "Address", "Finish", "Sides"]) { const v = clip(d.card[k], 160); if (v) card[k] = v; }
  return {
    first: clip(d?.first, 60), last: clip(d?.last, 60), email: clip(d?.email, 120).toLowerCase(), phone: clip(d?.phone, 40),
    name: clip(d?.name, 80), tagline: clip(d?.tagline, 120), about: clip(d?.about, 1500), uses: list(d?.uses, 12),
    words: list(d?.words, 5), colors: list(d?.colors, 12), font: clip(d?.font, 60), refs: clip(d?.refs, 1500), notes: clip(d?.notes, 1500), card,
  };
}
const briefOf = (row: any): Brief => ({
  ref: row.ref, product: row.product, lang: row.lang, ...row.data,
  images: (row.images || []).map((i: any) => ({ name: i.name, url: `${SELF}?img=${row.ref}/${i.n}` })),
});
// only our own pages get a "finish later" link
function finishLink(page: string, ref: string) {
  let u: URL;
  try { u = new URL(page); } catch { u = new URL("https://tbdezign.com/pages/design-services"); }
  if (!/(^|\.)tbdezign\.com$/.test(u.hostname)) u = new URL("https://tbdezign.com/pages/design-services");
  u.hash = ""; u.searchParams.set("brief", ref);
  return u.toString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const img = url.searchParams.get("img");
      if (img) {
        const [ref, n] = img.split("/");
        const rows = await db(`brand_briefs?ref=eq.${encodeURIComponent(ref)}&select=images`);
        const it = rows?.[0]?.images?.find((i: any) => String(i.n) === n);
        if (!it) return json({ ok: false }, 404);
        const sg = await fetch(`${SB_URL}/storage/v1/object/sign/photos/${it.path}`, { method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }) });
        const s = await sg.json();
        return Response.redirect(`${SB_URL}/storage/v1${s.signedURL}`, 302);
      }
      const ref = url.searchParams.get("ref") || "";
      if (!/^[0-9a-f]{10}$/.test(ref)) return json({ ok: false }, 404);
      const rows = await db(`brand_briefs?ref=eq.${ref}&select=ref,product,lang,status,data,images`);
      if (!rows?.length) return json({ ok: false }, 404);
      const r = rows[0];
      return json({ ok: true, ref: r.ref, product: r.product, lang: r.lang, status: r.status, data: r.data, images: (r.images || []).map((i: any) => ({ n: i.n, name: i.name })) });
    }
    if (req.method !== "POST") return json({ ok: false }, 405);

    const b = await req.json().catch(() => ({}));
    const product = b.product === "kit" ? "kit" : "logo";
    const lang = ["en", "pt", "es"].includes(b.lang) ? b.lang : "en";
    const data = clean(b.data || {});
    if (!okEmail(data.email)) return json({ ok: false, error: "email" }, 400);
    if ((b.final || b.later) && !data.first) return json({ ok: false, error: "name" }, 400);
    if (b.final && (!data.name || !data.about)) return json({ ok: false, error: "required" }, 400);

    // existing brief (picked up from the link) or a new one
    let row: any = null;
    if (/^[0-9a-f]{10}$/.test(String(b.ref || ""))) row = (await db(`brand_briefs?ref=eq.${b.ref}&select=*`))?.[0] || null;
    const ref = row ? row.ref : newRef();
    const images = row ? [...(row.images || [])] : [];
    const keep = Array.isArray(b.keepImages) ? b.keepImages.map(String) : null;   // images the customer kept (removed ones drop off)
    let kept = keep ? images.filter((i: any) => keep.includes(String(i.n))) : images;
    let next = images.reduce((m: number, i: any) => Math.max(m, i.n), 0);
    for (const f of (Array.isArray(b.images) ? b.images : []).slice(0, 6)) {
      if (kept.length >= 6) break;
      const saved = await saveImage(ref, ++next, f);
      if (saved) kept.push(saved);
    }
    const sent = row?.emails_sent || 0;
    if (sent >= 12) return json({ ok: false, error: "limit" }, 429);   // no email loops
    const wasSubmitted = row?.status === "submitted";
    const status = b.final || wasSubmitted ? "submitted" : "draft";
    const now = new Date().toISOString();
    const fields = { product, lang, status, email: data.email, data, images: kept, updated_at: now, source: clip(b.page, 200), ...(b.final && !wasSubmitted ? { submitted_at: now } : {}) };
    const saved = row
      ? (await db(`brand_briefs?ref=eq.${ref}`, { method: "PATCH", body: JSON.stringify(fields) }))[0]
      : (await db("brand_briefs", { method: "POST", body: JSON.stringify({ ref, ...fields }) }))[0];

    const brief = briefOf(saved);
    let mails = 0;
    if (b.final) {
      await send(STUDIO, toStudio(brief, wasSubmitted ? "UPDATED brief · not paid yet" : "not paid yet"), data.email); mails++;
      await send(data.email, customerCopy(brief), STUDIO); mails++;
    } else if (b.later) {
      await send(data.email, finishLater(brief, finishLink(String(b.page || ""), ref)), STUDIO); mails++;
    }
    if (mails) await db(`brand_briefs?ref=eq.${ref}`, { method: "PATCH", body: JSON.stringify({ emails_sent: sent + mails }) });
    return json({ ok: true, ref, status });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: "server" }, 500);
  }
});
