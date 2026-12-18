// reviews: our own reviews for the custom flows (workwear now, promo later). Doran stays on the regular products.
//   GET  ?form=<token>                     → what the customer bought, to fill the review form (only items not reviewed yet)
//   POST { token, line_item_id, rating, title, body, tags, display_name, business, photos:[dataURL] }
//                                           → 4–5 stars go live right away ("approved"); 1–3 stars wait as "pending" for Thami. Emails the studio either way.
//   GET  ?list=workwear[&handle=ww-64000]   → approved reviews, newest first (max 300) + summary (avg, count, per star, per method)
//   GET  ?summary=workwear                  → { handle: { avg, count } } for the stars on every style card
//   GET  ?find=<order no>&email=            → review link for the "Leave a review" button on the site
//   GET  ?moderate=<id>&do=approve|reject&k= → one-click links in the studio email (HMAC-signed)
//   POST { token, line_item_id, add_photos:[dataURL] } → add photos to a review already posted
// Tables: review_requests (one per delivered order, token = the private link), reviews; view reviews_public (approved only).
// Photos go to the public bucket "review-photos" (only approved reviews ever point at them on the site).
// Deployed on Supabase as a one-line import of this file pinned to a commit (same as apparel-checkout).

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const FROM = "TBDezign Print <info@tbdezign.com>";
const STUDIO = "info@tbdezign.com";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
const json = (o: unknown, status = 200, cache = "") =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json", ...(cache ? { "Cache-Control": cache } : {}) } });

const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n).trim();
const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => clip(x, 40)).filter(Boolean).slice(0, n);
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const TAGS = ["Print quality", "Color match", "Fit & comfort", "Arrived on time", "Easy to order"];
// "What stood out?" chips: "Fit & comfort" only makes sense for apparel
const tagsFor = (flow: string) => flow === "workwear" ? TAGS : TAGS.filter((t) => t !== "Fit & comfort");

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
  if (!r.ok) throw new Error("db " + r.status + " " + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}

async function savePhoto(token: string, n: number, data: unknown) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.*)$/s.exec(String(data || ""));
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > 6 * 1024 * 1024) return null;
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  const path = `${token}/${Date.now()}-${n}.${ext}`;
  const r = await fetch(`${SB_URL}/storage/v1/object/review-photos/${path}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": `image/${m[1]}`, "x-upsert": "true" }, body: bytes,
  });
  if (!r.ok) return null;
  return `${SB_URL}/storage/v1/object/public/review-photos/${path}`;
}

// one-click moderation links in the studio email, signed so only that email can use them
const FN_URL = `${SB_URL}/functions/v1/reviews`;
async function sign(id: string, action: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SB_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}:${action}`));
  return Array.from(new Uint8Array(sig)).slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const modLink = async (id: string, action: string) => `${FN_URL}?moderate=${id}&do=${action}&k=${await sign(id, action)}`;
const page = (title: string, msg: string) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;max-width:520px;margin:60px auto;padding:0 20px;color:#051024"><h2>${title}</h2><p>${msg}</p><p><a href="https://tbdezign.com/pages/workwear">tbdezign.com/pages/workwear</a></p></body>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });

async function notifyStudio(rv: Record<string, unknown>, orderName: string) {
  if (!RESEND) return;
  const stars = "★".repeat(Number(rv.rating)) + "☆".repeat(5 - Number(rv.rating));
  const h = String(rv.product_handle || "");
  // where the review shows: workwear styles on the workwear page, everything else on its product page
  const liveUrl = /^ww-(?!print|setup)/.test(h) ? "https://tbdezign.com/pages/workwear#ww-wall-h" : `https://tbdezign.com/products/${encodeURIComponent(h)}#tbd-reviews`;
  const detail = [rv.color, rv.method && (rv.method + (rv.location ? " · " + rv.location : "")), rv.qty && rv.qty + " pcs"].filter(Boolean).map(esc).join(" · ");
  const hasText = String(rv.title || "").trim() || String(rv.body || "").trim();
  const tags = Array.isArray(rv.tags) && rv.tags.length ? `<p style="margin:0 0 12px">${(rv.tags as string[]).map((t) => `<span style="display:inline-block;background:#eef1f4;border-radius:12px;padding:2px 10px;margin:0 4px 4px 0;font-size:12px">${esc(t)}</span>`).join("")}</p>` : "";
  const photos = (rv.photos as string[]) || [];
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#051024;max-width:560px">
<p style="margin:0 0 4px"><b>${rv.status === "approved" ? "New review — already live on the site" : "New review waiting for your approval"}</b> — order ${esc(orderName)}</p>
<p style="margin:0 0 14px;color:#5b6676">${esc(rv.style)}${detail ? " · " + detail : ""} · by ${esc(rv.display_name)}${rv.business ? " (" + esc(rv.business) + ")" : ""}${rv.verified ? " · ✓ Verified purchase" : ""}</p>
<div style="border:1px solid #e3e8ee;border-radius:12px;padding:14px 16px;margin:0 0 16px">
<p style="margin:0 0 8px;font-size:20px;color:#e0a41c;letter-spacing:2px">${stars}</p>
${hasText ? `${rv.title ? `<p style="margin:0 0 6px;font-size:15px"><b>${esc(rv.title)}</b></p>` : ""}${rv.body ? `<p style="margin:0 0 10px;font-size:15px;line-height:1.55">${esc(rv.body).replace(/\n/g, "<br>")}</p>` : ""}`
  : `<p style="margin:0 0 10px;color:#5b6676;font-style:italic">Star rating only — no written comment.</p>`}
${tags}
${photos.length ? `<p style="margin:0">${photos.map((u) => `<a href="${esc(u)}"><img src="${esc(u)}" width="72" height="72" alt="" style="width:72px;height:72px;object-fit:cover;border-radius:8px;margin:0 6px 6px 0;border:0"></a>`).join("")}</p>` : ""}
</div>
${rv.status === "approved" ? `<p style="margin:0 0 14px"><a href="${liveUrl}" style="display:inline-block;background:#051024;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">See it live</a></p>` : ""}
${rv.id ? (rv.status === "approved"
  ? `<p style="margin:0;font-size:13px"><a href="${await modLink(String(rv.id), "reject")}" style="color:#a12622">Take it down</a> <span style="color:#5b6676">(only for spam, profanity or a review that isn't about a real order)</span></p>`
  : `<p style="margin:0 0 8px"><a href="${await modLink(String(rv.id), "approve")}" style="display:inline-block;background:#6f9a2c;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Publish review</a>
&nbsp; <a href="${await modLink(String(rv.id), "reject")}" style="color:#a12622">Reject</a> &nbsp; <a href="${liveUrl}" style="color:#2b7fa0">Product page</a></p>
<p style="color:#5b6676;font-size:12px;margin:0">Publish every genuine review, negative ones too. Reject only spam, profanity or reviews that aren't about a real order.</p>`) : ""}</div>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [STUDIO], subject: `${rv.status === "approved" ? "New review (live)" : "Review to approve"} ${stars} — ${orderName}`, html }),
  }).catch(() => {});
}

// public name, Doran style: first letter + *** + last letter of the first name ("Murillo" → "M***o")
function maskName(n: unknown) {
  const w = String(n || "").trim().split(/\s+/)[0] || "";
  if (!w) return "Verified customer";
  if (w.includes("*")) return w;   // already masked (imported from Doran)
  const a = w[0].toUpperCase();
  return w.length <= 2 ? a + "***" : a + "***" + w[w.length - 1].toLowerCase();
}

function summarize(rows: any[]) {
  const per: Record<string, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const methods: Record<string, number> = {};
  let sum = 0;
  for (const r of rows) { per[r.rating]++; sum += r.rating; if (r.method) methods[r.method] = (methods[r.method] || 0) + 1; }
  return { count: rows.length, avg: rows.length ? Math.round((sum / rows.length) * 10) / 10 : null, per_star: per, methods };
}

// order tags on the product page, from the options the client chose (max 3):
// 1 artwork / decoration (highlighted), 3 size, 4 quantity.
// Only options with more than one choice: variant options with 1 value are dropped, and so is an option every order of that product chose the same way.
// File uploads, notes and other free text never get here (the cron leaves them out) and unknown option names are skipped.
// order tags under a review: what kind of design, the size and the quantity (material, finish, sides etc. stay out)
function optGroup(k: string) {
  if (/artwork|design|decoration|imprint|embroider/i.test(k)) return 1;
  if (/size|shape|dimension/i.test(k)) return 3;
  if (/quantity|qty|bundle|pack|^items?$/i.test(k)) return 4;
  return 0;
}
function cleanVal(g: number, v: string) {
  let s = String(v).replace(/⭐/g, "").replace(/\(.*?\)/g, "").split(/\s+[—–]\s+/)[0].replace(/\b(most popular|best value|recommended)\b/gi, "").replace(/\s+/g, " ").trim();
  if (/upload.*ready.*print/i.test(s)) s = "Print-ready file";
  if (g === 4 && /^[\d,]+$/.test(s)) s = Number(s.replace(/,/g, "")).toLocaleString("en-US") + " pcs";
  return s;
}
function orderTags(opts: any[], same: Set<string>, qty = 1) {
  const out: { t: string; g: number }[] = [];
  for (const o of Array.isArray(opts) ? opts : []) {
    const g = optGroup(String(o.k || "")), v = cleanVal(g, o.v);
    if (!g || !v || o.n === 1 || same.has(o.k)) continue;
    if (out.some((x) => x.g === g)) continue;   // one of each: design, size, quantity
    // the quantity option is per line item: "2 pcs" bought twice = 4 pcs
    if (g === 4) { const n = Number((v.match(/^[\d,]+/) || [""])[0].replace(/,/g, "")); if (n) { out.push({ t: (n * Math.max(1, qty)).toLocaleString("en-US") + " pcs", g }); continue; } }
    out.push({ t: v, g });
  }
  if (qty > 1 && !out.some((x) => x.g === 4)) out.push({ t: qty.toLocaleString("en-US") + " pcs", g: 4 });
  return out.sort((a, b) => a.g - b.g).slice(0, 3).map((x) => ({ t: x.t, hi: x.g === 1 }));
}
// options every order of this product chose the same way (needs at least 2 orders)
async function sameEverywhere(handle: string) {
  const reqs = await db(`review_requests?items=cs.${encodeURIComponent(JSON.stringify([{ product_handle: handle }]))}&select=items&limit=500`).catch(() => []);
  const seen: Record<string, Set<string>> = {}, cnt: Record<string, number> = {};
  for (const r of reqs) for (const it of r.items || []) if (it.product_handle === handle)
    for (const o of it.options || []) { (seen[o.k] ||= new Set()).add(cleanVal(optGroup(o.k), o.v)); cnt[o.k] = (cnt[o.k] || 0) + 1; }
  return new Set(Object.keys(seen).filter((k) => cnt[k] >= 2 && seen[k].size === 1));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const u = new URL(req.url);

    if (req.method === "GET" && u.searchParams.get("form")) {
      const token = u.searchParams.get("form")!;
      if (!isUuid(token)) return json({ error: "This review link isn't valid." }, 404);
      const [rq] = await db(`review_requests?token=eq.${token}&select=token,order_name,first_name,items,flow`);
      if (!rq) return json({ error: "This review link isn't valid." }, 404);
      const done = await db(`reviews?request_token=eq.${token}&select=line_item_id`);
      const doneIds = new Set(done.map((d: any) => d.line_item_id));
      const items = (rq.items || []).filter((i: any) => !doneIds.has(i.line_item_id));
      return json({ order_name: rq.order_name, first_name: rq.first_name, display_as: maskName(rq.first_name), flow: rq.flow, items, reviewed: doneIds.size, tags: tagsFor(rq.flow) });
    }

    // one-click Publish / Reject from the studio email
    if (req.method === "GET" && u.searchParams.get("moderate")) {
      const id = clip(u.searchParams.get("moderate"), 40), action = clip(u.searchParams.get("do"), 10);
      if (!isUuid(id) || !["approve", "reject"].includes(action) || u.searchParams.get("k") !== await sign(id, action)) return page("Link not valid", "This moderation link isn't valid.");
      const patch = action === "approve" ? { status: "approved", approved_at: new Date().toISOString() } : { status: "rejected" };
      const rows = await db(`reviews?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      if (!rows?.length) return page("Not found", "That review doesn't exist anymore.");
      return page(action === "approve" ? "Review published" : "Review taken down", action === "approve" ? "It's live on the site now (may take 2 minutes to show)." : "It no longer shows on the site.");
    }

    // "Leave a review" link on the site: find the review link from order number + email (only for orders that already got a request)
    if (req.method === "GET" && u.searchParams.get("find")) {
      const ord = clip(u.searchParams.get("find"), 20).replace(/[^0-9]/g, "");
      const email = clip(u.searchParams.get("email"), 120).trim().toLowerCase();
      const notFound = { error: "We couldn't find that order with this email. Review links open a few days after your order is delivered. Need help? info@tbdezign.com" };
      if (!ord || !email) return json(notFound, 404);
      const rows = await db(`review_requests?order_name=eq.${encodeURIComponent("#" + ord)}&select=token,email`);
      const hit = rows.find((r: any) => String(r.email || "").toLowerCase() === email);
      return hit ? json({ token: hit.token }) : json(notFound, 404);
    }

    if (req.method === "GET" && (u.searchParams.get("list") || u.searchParams.get("summary"))) {
      const flow = clip(u.searchParams.get("list") || u.searchParams.get("summary"), 20);
      const handle = clip(u.searchParams.get("handle"), 60);
      const filter = `flow=eq.${encodeURIComponent(flow)}` + (handle ? `&product_handle=eq.${encodeURIComponent(handle)}` : "");
      const rows = await db(`reviews_public?${filter}&select=*&order=created_at.desc&limit=1000`);
      if (u.searchParams.get("summary")) {
        const by: Record<string, any[]> = {};
        for (const r of rows) (by[r.product_handle] ||= []).push(r);
        const out: Record<string, unknown> = {};
        for (const [h, rs] of Object.entries(by)) { const s = summarize(rs); out[h] = { avg: s.avg, count: s.count }; }
        return json({ styles: out, all: (({ avg, count }) => ({ avg, count }))(summarize(rows)) }, 200, "public, max-age=300");
      }
      const same = handle && flow === "products" ? await sameEverywhere(handle) : new Set<string>();
      return json({ summary: summarize(rows), reviews: rows.slice(0, 300).map(({ options, ...r }: any) => ({ ...r, display_name: maskName(r.display_name), order_tags: orderTags(options, same, Number(r.qty) || 1) })) }, 200, "public, max-age=120");
    }

    if (req.method === "POST") {
      const b = await req.json();
      // photo added after posting ("Have a photo of your team? Add it to your review")
      if (Array.isArray(b.add_photos)) {
        const token = clip(b.token, 40), line = clip(b.line_item_id, 80);
        if (!isUuid(token)) return json({ error: "This review link isn't valid." }, 400);
        const [rv] = await db(`reviews?request_token=eq.${token}&line_item_id=eq.${encodeURIComponent(line)}&select=id,photos`);
        if (!rv) return json({ error: "Review not found." }, 404);
        const photos: string[] = rv.photos || [];
        for (const [n, p] of b.add_photos.slice(0, 4 - photos.length).entries()) { const url = await savePhoto(token, 10 + n, p); if (url) photos.push(url); }
        await db(`reviews?id=eq.${rv.id}`, { method: "PATCH", body: JSON.stringify({ photos }) });
        return json({ ok: true, photos: photos.length });
      }
      const token = clip(b.token, 40);
      if (!isUuid(token)) return json({ error: "This review link isn't valid." }, 400);
      const [rq] = await db(`review_requests?token=eq.${token}&select=*`);
      if (!rq) return json({ error: "This review link isn't valid." }, 404);
      const item = (rq.items || []).find((i: any) => i.line_item_id === clip(b.line_item_id, 80));
      if (!item) return json({ error: "Pick the item you're reviewing." }, 400);
      const exists = await db(`reviews?request_token=eq.${token}&line_item_id=eq.${encodeURIComponent(item.line_item_id)}&select=id`);
      if (exists.length) return json({ error: "You already reviewed this item — thank you!" }, 409);
      const rating = Math.round(Number(b.rating));
      if (!(rating >= 1 && rating <= 5)) return json({ error: "Choose a star rating." }, 400);
      const photos: string[] = [];
      for (const [n, p] of (Array.isArray(b.photos) ? b.photos : []).slice(0, 4).entries()) {
        const url = await savePhoto(token, n, p);
        if (url) photos.push(url);
      }
      const rv = {
        request_token: token, flow: /^ww-(?!print|setup)/.test(String(item.product_handle || "")) ? "workwear" : "products", status: rating >= 4 ? "approved" : "pending", verified: true,
        shopify_order_id: rq.shopify_order_id, line_item_id: item.line_item_id, product_handle: item.product_handle,
        style: item.style, color: item.color, method: item.method, location: item.location, qty: item.qty, options: Array.isArray(item.options) ? item.options : [],
        rating, title: clip(b.title, 120), body: clip(b.body, 3000),
        tags: list(b.tags, 5).filter((t) => TAGS.includes(t)),
        approved_at: rating >= 4 ? new Date().toISOString() : null,
        photos, display_name: clip(rq.first_name, 40) || clip(b.display_name, 60) || "Verified customer", business: clip(b.business, 80),
      };
      const [saved] = await db("reviews", { method: "POST", body: JSON.stringify(rv) });
      // the request is complete once every item has a review (stops the reminder)
      const count = (await db(`reviews?request_token=eq.${token}&select=id`)).length;
      if (count >= (rq.items || []).length) await db(`review_requests?token=eq.${token}`, { method: "PATCH", body: JSON.stringify({ completed_at: new Date().toISOString() }) });
      await notifyStudio({ ...rv, id: saved?.id }, rq.order_name || "");
      return json({ ok: true, remaining: Math.max(0, (rq.items || []).length - count) });
    }

    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
