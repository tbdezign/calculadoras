// reviews-cron: runs every hour (pg_cron) — turns delivered workwear orders into review requests and sends the emails.
//   1. sync:  Shopify orders updated in the last 30 days whose ww-* lines are all in DELIVERED fulfillments (other products in the order don't count)
//             → one review_requests row per order (send_at = delivered + 3 days). Never sends anything by itself.
//   2. send:  due requests → "How did it turn out?" email; 7 days later one reminder if they haven't reviewed. Then it stops.
// settings.reviews_email.all_products = true → every shipped product, not just workwear (turn on when Doran's emails are off).
// Sending is OFF until settings.reviews_email.enabled = true. While settings.reviews_email.test_to is set,
// every email goes to that address instead of the customer (for testing).
// Auth: header x-cron-key must match settings.reviews_email.cron_key (or a CRON_KEY secret, if set). pg_cron sends it.
// Shopify access: same Dev Dashboard app as apparel-checkout (read_orders, write_products), client credentials grant.
import { requestEmail, type Item } from "./email.ts";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const CRON_KEY = (Deno.env.get("CRON_KEY") || "").trim();
const SHOP = (Deno.env.get("SHOPIFY_SHOP") || "").trim();
const CID = (Deno.env.get("SHOPIFY_CLIENT_ID") || "").trim();
const CSECRET = (Deno.env.get("SHOPIFY_CLIENT_SECRET") || "").trim();
const API_VERSION = "2026-10";
const FROM = "TBDezign Print <info@tbdezign.com>";
const REPLY_TO = "info@tbdezign.com";
// the review popup opens over the workwear page for workwear-only orders, over the home page for everything else
const formUrl = (flow: string) => flow === "workwear" ? "https://tbdezign.com/pages/workwear?review=" : "https://tbdezign.com/?review=";
const DAY = 24 * 3600 * 1000;
const SEND_AFTER_DAYS = 3, REMIND_AFTER_DAYS = 7, MAX_AGE_DAYS = 21; // older deliveries never get a request

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
  if (!r.ok) throw new Error("db " + r.status + " " + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}

let tok = { v: "", exp: 0 };
async function token() {
  if (tok.v && Date.now() < tok.exp - 5 * 60 * 1000) return tok.v;
  const r = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: CID, client_secret: CSECRET }),
  });
  if (!r.ok) throw new Error("shopify token " + r.status);
  const j = await r.json();
  tok = { v: j.access_token, exp: Date.now() + (+j.expires_in || 86000) * 1000 };
  return tok.v;
}
async function gql(query: string, variables?: unknown) {
  const r = await fetch(`https://${SHOP}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await token() },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error("shopify " + JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}

// "DTF transfer · Full color · Front (left chest)" → DTF / Front (left chest)
function method(deco: string) {
  const d = deco.toLowerCase();
  if (d.includes("embroider")) return "Embroidery";
  if (d.includes("silk") || d.includes("screen")) return "Silk Screen";
  if (d.includes("dtf") || d.includes("transfer")) return "DTF";
  return deco.split(" · ")[0] || "";
}
function location(deco: string, logo: string) {
  if (logo) return logo;
  const part = deco.split(" · ").find((p) => /front|back|chest|sleeve/i.test(p));
  return part || "";
}

const ORDERS = `query($q:String!,$after:String){ orders(first:50, after:$after, query:$q, sortKey:UPDATED_AT, reverse:true){
  pageInfo{ hasNextPage endCursor }
  nodes{ id name email shippingAddress{ firstName } billingAddress{ firstName }
    fulfillments(first:10){ displayStatus deliveredAt fulfillmentLineItems(first:50){ nodes{ lineItem{ id } } } }
    lineItems(first:50){ nodes{ id title variantTitle quantity requiresShipping image{ url(transform:{maxWidth:200}) } variant{ selectedOptions{ name value } } product{ handle options{ name optionValues{ name } } } customAttributes{ key value } } } } } }`;

// workwear styles are the hidden "ww-<code>" products; "ww-print-*" are print products from the Pricing calculator (not workwear)
const isWW = (h: string) => h.startsWith("ww-") && h !== "ww-setup" && !h.startsWith("ww-print");
// which line items get a review: workwear styles, and — once settings.reviews_email.all_products is on (Doran switched off) —
// every shipped product, calculator print products included. Not: setup fee, digital / design services.
function reviewable(li: any, all: boolean) {
  const h = li.product?.handle || "";
  if (!h || h === "ww-setup" || h === "ww-print" || /artwork-design/.test(h)) return false;
  if (isWW(h)) return true;
  return all && li.requiresShipping !== false;
}
// calculator print products ("ww-print-custom-car-magnets") are hidden copies made only for the checkout price:
// their reviews go to the official product with the same name when the site has one (else they stay on the hidden handle)
const official: Record<string, string> = {};
async function officialHandle(title: string) {
  const t = String(title || "").trim();
  if (!t) return "";
  if (t in official) return official[t];
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/s\b/g, "").trim();
  let hit = "";
  try {
    const d: any = await gql(`query($q:String!){ products(first:20, query:$q){ nodes{ handle title productType status onlineStoreUrl } } }`, { q: `title:"${t.replace(/"/g, "")}"` });
    const p = (d.products?.nodes || []).find((n: any) => n.status === "ACTIVE" && n.onlineStoreUrl && !n.handle.startsWith("ww-") && !/checkout only/i.test(n.productType || "") && norm(n.title) === norm(t));
    hit = p ? p.handle : "";
  } catch (e) { console.log("official handle", String(e)); }
  return (official[t] = hit);
}

// one review per style: lines of the same product (e.g. one polo in 3 colors, or 2 posters) become one item.
// Workwear: colors / methods / locations joined, quantities added. Print: options kept only where every line agrees, total pieces as "Quantity".
const QTY_K = /quantity|qty|bundle|pack|^items?$/i;
function pieces(it: any) {
  const o = (it.options || []).find((x: any) => QTY_K.test(String(x.k)));
  const n = o ? Number((String(o.v).match(/[\d,]+/) || [""])[0].replace(/,/g, "")) : 0;
  return (n || 1) * (Number(it.qty) || 1);
}
function mergeSame(items: any[]) {
  const out: any[] = [], by: Record<string, any> = {};
  for (const it of items) {
    const m = by[it.product_handle];
    if (!m) { by[it.product_handle] = { ...it, _all: [it] }; out.push(by[it.product_handle]); } else m._all.push(it);
  }
  for (const m of out) {
    const all = m._all; delete m._all;
    if (all.length < 2) continue;
    m.line_item_ids = all.map((i: any) => i.line_item_id);
    const uniq = (f: (i: any) => string) => [...new Set(all.map(f).filter(Boolean))];
    if (isWW(m.product_handle)) {
      m.color = uniq((i) => i.color).join(", "); m.method = uniq((i) => i.method).join(" / "); m.location = uniq((i) => i.location).join(" / ");
      m.qty = all.reduce((s: number, i: any) => s + (Number(i.qty) || 0), 0);
    } else {
      const total = all.reduce((s: number, i: any) => s + pieces(i), 0);
      m.options = (m.options || []).filter((o: any) => !QTY_K.test(String(o.k)) && all.every((i: any) => (i.options || []).some((x: any) => x.k === o.k && x.v === o.v)));
      m.options.push({ k: "Quantity", v: total + " pcs", n: 0 });
      m.qty = 1;
    }
  }
  return out;
}

// allSince: products other than workwear only count when delivered after Doran was switched off (its customers already got Doran's email)
async function sync(all = false, allSince = 0) {
  const since = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
  let after: string | null = null, created = 0;
  for (let page = 0; page < 6; page++) {
    const d: any = await gql(ORDERS, { q: `updated_at:>=${since}`, after });
    for (const o of d.orders.nodes) {
      // delivery date per line item: only fulfillments marked DELIVERED count (an order can mix workwear with other products)
      const lineDelivered: Record<string, number> = {};
      for (const f of o.fulfillments || []) {
        if (f.displayStatus !== "DELIVERED" || !f.deliveredAt) continue;
        for (const fl of f.fulfillmentLineItems?.nodes || []) if (fl.lineItem?.id) lineDelivered[fl.lineItem.id] = Math.max(lineDelivered[fl.lineItem.id] || 0, +new Date(f.deliveredAt));
      }
      const items = o.lineItems.nodes.filter((li: any) => reviewable(li, all)).map((li: any) => {
        const a: Record<string, string> = {};
        for (const p of li.customAttributes || []) a[p.key] = p.value;
        return {
          line_item_id: li.id, product_handle: li.product.handle, style: li.title,
          color: isWW(li.product.handle) ? String(li.variantTitle || "").split(" / ")[0] : "",
          method: isWW(li.product.handle) ? method(a["Decoration"] || "") : "",
          location: isWW(li.product.handle) ? location(a["Decoration"] || "", a["Logo"] || "") : "",
          qty: li.quantity, image: li.image?.url || "",
          // what the client chose, for the order tags on the product page (n = how many choices the option has; 0 = unknown, from the options app)
          options: isWW(li.product.handle) ? [] : [
            ...(li.variant?.selectedOptions || []).filter((o: any) => o.value !== "Default Title").map((o: any) => ({
              k: o.name, v: o.value, n: (li.product.options || []).find((p: any) => p.name === o.name)?.optionValues?.length || 0 })),
            ...(li.customAttributes || []).filter((p: any) => !/file|upload|note|change|comment|instruction|message|^_/i.test(p.key) && !/https?:|@/.test(p.value) && String(p.value).length <= 60)
              .map((p: any) => ({ k: p.key, v: p.value, n: 0 })),
          ],
        };
      });
      // design bought as its own line ("Artwork Design"): show it on the print items' reviews as "Full Artwork Design"
      if (o.lineItems.nodes.some((li: any) => /artwork design/i.test(li.title || "") && (!li.product || /artwork-design/.test(li.product.handle || ""))))
        for (const it of items) if (!isWW(it.product_handle) && !(it.options || []).some((x: any) => /artwork|design/i.test(x.k))) it.options.push({ k: "Artwork Design", v: "Full Artwork Design", n: 0 });
      const kept = items.filter((it: any) => isWW(it.product_handle) || !lineDelivered[it.line_item_id] || lineDelivered[it.line_item_id] >= allSince);
      items.length = 0; items.push(...kept);
      if (!items.length) continue;
      for (const it of items) if (it.product_handle.startsWith("ww-print-")) { const h = await officialHandle(it.style); if (h) { it.print_handle = it.product_handle; it.product_handle = h; } }
      // one email per order: wait until EVERY reviewable line was delivered; the email goes 3 days after the last one
      if (items.some((it: any) => !lineDelivered[it.line_item_id])) continue;
      const deliveredAt = Math.max(...items.map((it: any) => lineDelivered[it.line_item_id]));
      if (Date.now() - deliveredAt > MAX_AGE_DAYS * DAY) continue;
      const merged = mergeSame(items);
      const row = {
        shopify_order_id: o.id, order_name: o.name, email: o.email || null, first_name: o.shippingAddress?.firstName || o.billingAddress?.firstName || null,
        flow: merged.every((it: any) => isWW(it.product_handle)) ? "workwear" : "products", items: merged, delivered_at: new Date(deliveredAt).toISOString(),
        send_at: new Date(deliveredAt + SEND_AFTER_DAYS * DAY).toISOString(),
      };
      const res = await db("review_requests?on_conflict=shopify_order_id,flow", {
        method: "POST", body: JSON.stringify(row), headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      });
      created += res.length;
    }
    if (!d.orders.pageInfo.hasNextPage) break;
    after = d.orders.pageInfo.endCursor;
  }
  return created;
}

// 3. ratings: each product's approved reviews → Shopify standard metafields reviews.rating + reviews.rating_count.
//    The theme reads them for the stars on cards / product pages, and Shopify adds them to the product's Google data.
//    Only changed products are written (last values kept in settings.reviews_ratings).
async function syncRatings() {
  const rows: any[] = await db(`reviews?select=product_handle,rating,status&product_handle=not.is.null`);
  const by: Record<string, { n: number; sum: number }> = {};
  for (const r of rows) {
    const h = r.product_handle; by[h] ||= { n: 0, sum: 0 };
    if (r.status === "approved") { by[h].n++; by[h].sum += r.rating; }
  }
  const [st] = await db(`settings?key=eq.reviews_ratings&select=value`);
  const prev: Record<string, string> = st?.value || {}, next: Record<string, string> = { ...prev };
  let written = 0;
  for (const h of new Set([...Object.keys(by), ...Object.keys(prev)])) {
    const b = by[h] || { n: 0, sum: 0 }, avg = b.n ? (Math.round((b.sum / b.n) * 10) / 10).toFixed(1) : "", sig = b.n ? `${avg}|${b.n}` : "";
    if ((prev[h] || "") === sig) continue;
    const d = await gql(`query($h:String!){ productByIdentifier(identifier:{handle:$h}){ id } }`, { h });
    const id = d.productByIdentifier?.id;
    if (!id) { delete next[h]; continue; }
    if (b.n) {
      const r = await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{ field message } } }`, { m: [
        { ownerId: id, namespace: "reviews", key: "rating", type: "rating", value: JSON.stringify({ value: avg, scale_min: "1.0", scale_max: "5.0" }) },
        { ownerId: id, namespace: "reviews", key: "rating_count", type: "number_integer", value: String(b.n) },
      ] });
      if (r.metafieldsSet.userErrors.length) throw new Error("metafields " + JSON.stringify(r.metafieldsSet.userErrors));
      next[h] = sig;
    } else {
      await gql(`mutation($m:[MetafieldIdentifierInput!]!){ metafieldsDelete(metafields:$m){ userErrors{ field message } } }`, { m: [
        { ownerId: id, namespace: "reviews", key: "rating" }, { ownerId: id, namespace: "reviews", key: "rating_count" },
      ] });
      delete next[h];
    }
    written++;
  }
  if (written) await db(`settings?on_conflict=key`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify({ key: "reviews_ratings", value: next }) });
  return written;
}

async function sendEmail(to: string, m: { subject: string; html: string }) {
  if (!RESEND) throw new Error("RESEND_API_KEY missing");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject: m.subject, html: m.html }),
  });
  if (!r.ok) throw new Error("email " + r.status + " " + (await r.text()).slice(0, 200));
}

async function send(cfg: { enabled?: boolean; test_to?: string }) {
  if (!cfg.enabled) return { sent: 0, reminders: 0, note: "sending is off (settings.reviews_email.enabled)" };
  const now = new Date().toISOString();
  let sent = 0, reminders = 0;
  const due = await db(`review_requests?sent_at=is.null&completed_at=is.null&send_at=lte.${now}&email=not.is.null&select=*&limit=25`);
  for (const rq of due) {
    await sendEmail(cfg.test_to || rq.email, requestEmail(rq.first_name || "", rq.order_name || "", rq.items as Item[], formUrl(rq.flow) + rq.token, false, rq.flow));
    await db(`review_requests?token=eq.${rq.token}`, { method: "PATCH", body: JSON.stringify({ sent_at: now, reminder_at: new Date(Date.now() + REMIND_AFTER_DAYS * DAY).toISOString() }) });
    sent++;
  }
  const remind = await db(`review_requests?reminder_sent_at=is.null&completed_at=is.null&sent_at=not.is.null&reminder_at=lte.${now}&select=*&limit=25`);
  for (const rq of remind) {
    await sendEmail(cfg.test_to || rq.email, requestEmail(rq.first_name || "", rq.order_name || "", rq.items as Item[], formUrl(rq.flow) + rq.token, true, rq.flow));
    await db(`review_requests?token=eq.${rq.token}`, { method: "PATCH", body: JSON.stringify({ reminder_sent_at: now }) });
    reminders++;
  }
  return { sent, reminders };
}

Deno.serve(async (req) => {
  try {
    const [s] = await db(`settings?key=eq.reviews_email&select=value`);
    const cfg = (s?.value || {}) as { enabled?: boolean; test_to?: string; cron_key?: string };
    const key = CRON_KEY || String(cfg.cron_key || "");
    if (!key || req.headers.get("x-cron-key") !== key) return json({ error: "unauthorized" }, 401);
    const created = await sync(!!(cfg as any).all_products, +new Date((cfg as any).all_products_since || 0) || 0);
    const out = await send(cfg);
    const ratings = await syncRatings();
    return json({ ok: true, created, ...out, ratings });
  } catch (e) {
    console.error(e);
    return json({ error: String(e).slice(0, 300) }, 500);
  }
});
