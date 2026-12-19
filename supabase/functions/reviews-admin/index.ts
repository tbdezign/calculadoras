// reviews-admin: used by reviews.html (business tools). Only for logged-in admins (app_admins).
//   POST { order: "1113" } → creates (or returns) the private review link for that order, even when it was delivered
//   long ago. The row is created with no send_at, so reviews-cron never emails it: the link is for sending by WhatsApp.
// Same Shopify app / secrets as reviews-cron (SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET).
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SHOP = (Deno.env.get("SHOPIFY_SHOP") || "").trim();
const CID = (Deno.env.get("SHOPIFY_CLIENT_ID") || "").trim();
const CSECRET = (Deno.env.get("SHOPIFY_CLIENT_SECRET") || "").trim();
const API_VERSION = "2026-10";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST,OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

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

// same item rules as reviews-cron
function method(deco: string) {
  const d = deco.toLowerCase();
  if (d.includes("embroider")) return "Embroidery";
  if (d.includes("silk") || d.includes("screen")) return "Silk Screen";
  if (d.includes("dtf") || d.includes("transfer")) return "DTF";
  return deco.split(" · ")[0] || "";
}
function location(deco: string, logo: string) {
  if (logo) return logo;
  return deco.split(" · ").find((p) => /front|back|chest|sleeve/i.test(p)) || "";
}
const isWW = (h: string) => h.startsWith("ww-") && h !== "ww-setup" && !h.startsWith("ww-print");
function reviewable(li: any) {
  const h = li.product?.handle || "";
  if (!h || h === "ww-setup" || h === "ww-print" || /artwork-design/.test(h)) return false;
  return isWW(h) || li.requiresShipping !== false;
}
async function officialHandle(title: string) {
  const t = String(title || "").trim();
  if (!t) return "";
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/s\b/g, "").trim();
  const d: any = await gql(`query($q:String!){ products(first:20, query:$q){ nodes{ handle title productType status onlineStoreUrl } } }`, { q: `title:"${t.replace(/"/g, "")}"` });
  const p = (d.products?.nodes || []).find((n: any) => n.status === "ACTIVE" && n.onlineStoreUrl && !n.handle.startsWith("ww-") && !/checkout only/i.test(n.productType || "") && norm(n.title) === norm(t));
  return p ? p.handle : "";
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

const ORDER = `query($q:String!){ orders(first:1, query:$q){ nodes{ id name email shippingAddress{ firstName } billingAddress{ firstName }
  fulfillments(first:10){ displayStatus deliveredAt }
  lineItems(first:50){ nodes{ id title variantTitle quantity requiresShipping image{ url(transform:{maxWidth:200}) } variant{ selectedOptions{ name value } } product{ handle options{ name optionValues{ name } } } customAttributes{ key value } } } } } }`;

async function isAdmin(req: Request) {
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer /.test(auth)) return false;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: SB_ANON || SB_KEY } });
  if (!r.ok) return false;
  const u = await r.json();
  const email = String(u?.email || "").toLowerCase();
  if (!email) return false;
  const rows = await db(`app_admins?select=email`);
  return rows.some((a: any) => String(a.email || "").toLowerCase() === email);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method !== "POST") return json({ error: "not found" }, 404);
    if (!(await isAdmin(req))) return json({ error: "Entre com sua conta de admin." }, 401);
    const b = await req.json().catch(() => ({}));
    const num = String(b.order || "").replace(/[^0-9]/g, "").slice(0, 12);
    if (!num) return json({ error: "Digite o número do pedido." }, 400);

    const d: any = await gql(ORDER, { q: `name:#${num}` });
    const o = d.orders?.nodes?.[0];
    if (!o || o.name !== "#" + num) return json({ error: `Pedido #${num} não encontrado no Shopify.` }, 404);

    const items: any[] = o.lineItems.nodes.filter(reviewable).map((li: any) => {
      const a: Record<string, string> = {};
      for (const p of li.customAttributes || []) a[p.key] = p.value;
      const ww = isWW(li.product.handle);
      return {
        line_item_id: li.id, product_handle: li.product.handle, style: li.title,
        color: ww ? String(li.variantTitle || "").split(" / ")[0] : "",
        method: ww ? method(a["Decoration"] || "") : "",
        location: ww ? location(a["Decoration"] || "", a["Logo"] || "") : "",
        qty: li.quantity, image: li.image?.url || "",
        options: ww ? [] : [
          ...(li.variant?.selectedOptions || []).filter((x: any) => x.value !== "Default Title").map((x: any) => ({
            k: x.name, v: x.value, n: (li.product.options || []).find((p: any) => p.name === x.name)?.optionValues?.length || 0 })),
          ...(li.customAttributes || []).filter((p: any) => !/file|upload|note|change|comment|instruction|message|^_/i.test(p.key) && !/https?:|@/.test(p.value) && String(p.value).length <= 60)
            .map((p: any) => ({ k: p.key, v: p.value, n: 0 })),
        ],
      };
    });
    // design bought as its own line ("Artwork Design"): show it on the print items' reviews as "Full Artwork Design"
    if (o.lineItems.nodes.some((li: any) => /artwork design/i.test(li.title || "") && (!li.product || /artwork-design/.test(li.product.handle || ""))))
      for (const it of items) if (!isWW(it.product_handle) && !(it.options || []).some((x: any) => /artwork|design/i.test(x.k))) it.options.push({ k: "Artwork Design", v: "Full Artwork Design", n: 0 });
    if (!items.length) return json({ error: `O pedido #${num} não tem itens para avaliar (só serviços/taxas).` }, 400);
    for (const it of items) if (it.product_handle.startsWith("ww-print-")) { const h = await officialHandle(it.style); if (h) { it.print_handle = it.product_handle; it.product_handle = h; } }

    const merged = mergeSame(items);
    const flow = merged.every((it) => isWW(it.product_handle)) ? "workwear" : "products";
    const existing = await db(`review_requests?shopify_order_id=eq.${encodeURIComponent(o.id)}&flow=eq.${flow}&select=token,order_name,first_name,flow`);
    if (existing.length) return json({ ...existing[0], existed: true });

    const delivered = (o.fulfillments || []).filter((f: any) => f.displayStatus === "DELIVERED" && f.deliveredAt).map((f: any) => +new Date(f.deliveredAt));
    const row = {
      shopify_order_id: o.id, order_name: o.name, email: o.email || null, first_name: o.shippingAddress?.firstName || o.billingAddress?.firstName || null,
      flow, items: merged, delivered_at: delivered.length ? new Date(Math.max(...delivered)).toISOString() : null, send_at: null, source: "manual",
    };
    const [saved] = await db("review_requests", { method: "POST", body: JSON.stringify(row) });
    return json({ token: saved.token, order_name: saved.order_name, first_name: saved.first_name, flow: saved.flow, existed: false });
  } catch (e) {
    console.error(e);
    return json({ error: "Algo deu errado: " + String(e).slice(0, 200) }, 500);
  }
});
