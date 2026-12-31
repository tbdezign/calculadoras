// apparel-quote: prices a workwear order with the SAME pricing.js the calculators use.
// Public (the website calls it). Returns retail prices only — never costs, vendors or memos.
// pricing.js is loaded straight from the calculators' repo, pinned to a commit: the function and the calculators run the same file.
// When pricing.js changes: push, then change the commit below and redeploy.
import "./pricing.js";  // the website's copy of pricing.js (next to this file): keep it the same as the root pricing.js.
const P = (globalThis as any).TBDPricing;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// One shirt catalog: a style saved in Silk, DTF or Embroidery is priced in all three (pricing.js unifyCatalog).
async function products(method: string) {
  const r = await fetch(`${SB_URL}/rest/v1/apparel_products?method=in.(silk,dtf,emb)&select=method,code,data`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  if (!r.ok) throw new Error("products " + r.status);
  const cats: Record<string, Record<string, unknown>> = { silk: {}, dtf: {}, emb: {} };
  for (const row of await r.json()) if (cats[row.method]) cats[row.method][row.code] = row.data;
  const u = P.unifyCatalog(cats);
  if (method === "dtf") return P.dtfSizeUps(u);   // 2XL / 3XL cost more in DTF too
  return u[method === "blank" ? "silk" : method] || {};   // blank garments: same costs as Silk Screen
}

async function rest(path: string) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  if (!r.ok) throw new Error(path.split("?")[0] + " " + r.status);
  return r.json();
}
const inList = (codes: string[]) => "(" + codes.map(c => '"' + c.replace(/"/g, "") + '"').join(",") + ")";
const cleanName = (n: string) => String(n || "").replace(/\s*[®™]/g, "").replace(/\s+/g, " ").trim();

// GET: the website catalog. Only styles marked "Show on site" in the calculator, only colors marked "On site".
// Prices are the "from" price (25 pcs, 1-color left chest, Silk Screen) — no costs.
async function catalog() {
  const site = await rest("site_products?show=eq.true&select=key,data");
  const codes = site.map((r: any) => r.key);
  if (!codes.length) return { styles: [] };
  const [prods, photos, revRows] = await Promise.all([
    rest(`apparel_products?code=in.${inList(codes)}&method=in.(silk,dtf,emb,v2)&select=method,code,data`),
    rest(`garment_photos?select=key,meta`),
    rest(`shopify_styles?code=in.${inList(codes)}&select=code,reviews`).catch(() => []),
  ]);
  // reviews collected by Doran on each style's checkout product (copied by apparel-checkout every 10 min)
  const rev: Record<string, any> = {};
  for (const r of revRows || []) if (r.reviews && r.reviews.count > 0) rev[r.code] = r.reviews;
  const by: Record<string, Record<string, any>> = {};
  for (const r of prods) (by[r.code] ||= {})[r.method] = r.data;
  // one shirt catalog: fill Silk / DTF / Embroidery from whichever the style was saved in (Vendor 2 kept apart)
  for (const code of Object.keys(by)) {
    const m = by[code]; if (!(m.silk || m.dtf || m.emb)) continue;
    const u = P.unifyCatalog({ silk: m.silk ? { [code]: m.silk } : {}, dtf: m.dtf ? { [code]: m.dtf } : {}, emb: m.emb ? { [code]: m.emb } : {} });
    m.silk = u.silk[code]; m.dtf = u.dtf[code]; m.emb = u.emb[code];
  }
  const pics = photos.filter((p: any) => p.meta && codes.includes(p.meta.code));
  let signed: Record<string, string> = {};
  const charts = site.map((r: any) => r.data && r.data.sizeChart).filter(Boolean);
  if (pics.length || charts.length) {
    const r = await fetch(`${SB_URL}/storage/v1/object/sign/photos`, {
      method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 60 * 60 * 24, paths: pics.map((p: any) => p.key + ".img").concat(charts) }),
    });
    if (r.ok) for (const x of await r.json()) if (x.signedURL) signed[x.path] = `${SB_URL}/storage/v1${x.signedURL}`;
  }
  const styles = site.map((s: any) => {
    const m = by[s.key] || {};
    const base = m.silk || m.dtf || m.emb;
    if (!base) return null;   // Vendor 2 only: not on the site
    const meth = m.silk ? "silk" : m.dtf ? "dtf" : "emb";
    let sp: any = { from: {}, up: { x2: 0, x3: 0 } };
    try { sp = P.stylePrices(s.key, m); } catch { /* leave empty */ }
    const from = sp.from[meth] ?? null;
    const d = s.data || {};
    return {
      code: s.key, name: cleanName(base.name), type: d.type || "", fit: d.fit || "", material: d.material || "",
      // specs: the most complete English description among the method rows
      description: ["silk", "dtf", "emb", "v2"].map(k => String((m[k] && m[k].desc_en) || "").trim()).sort((a, b) => b.length - a.length)[0] || "",
      methods: ["silk", "dtf", "emb"].filter(k => m[k]),
      // the main color (picked in the calculator) goes first: its photo is the card's thumbnail and the default color
      colors: (d.colors || []).filter((c: any) => c && c.on && c.name).map((c: any) => ({ name: c.name, hex: c.hex, ...(c.hex2 ? { hex2: c.hex2 } : {}) }))
        .sort((a: any, b: any) => (b.name === d.mainColor ? 1 : 0) - (a.name === d.mainColor ? 1 : 0)),
      photos: pics.filter((p: any) => p.meta.code === s.key && signed[p.key + ".img"])
        .map((p: any) => ({ color: p.meta.color, side: p.meta.side, url: signed[p.key + ".img"], place: p.meta.place || {} })),
      sizeChart: d.sizeChart && signed[d.sizeChart] ? signed[d.sizeChart] : null,
      sizeTable: d.sizeTable || null,
      bestFor: ["emb", "silk", "dtf"].includes(d.bestFor) ? d.bestFor : null,
      from, fromBy: sp.from, up: sp.up,
      // on sale at the supplier: the regular "from" price (shown crossed out) and the last day of the sale
      ...(sp.fromReg && sp.fromReg[meth] != null ? { sale: true, fromRegular: sp.fromReg[meth], fromRegBy: sp.fromReg, saleUntil: sp.saleUntil || null } : {}),
      rating: rev[s.key] || null,
    };
  }).filter(Boolean);
  const all = Object.values(rev) as any[], n = all.reduce((a, r) => a + r.count, 0);
  const reviews = n ? { count: n, avg: Math.round(all.reduce((a, r) => a + r.avg * r.count, 0) / n * 10) / 10 } : null;
  return { styles, reviews, minimums: { silk: P.CONFIG.silk.minPieces, dtf: P.CONFIG.dtf.minPieces, emb: P.CONFIG.emb.minPieces, blank: P.CONFIG.blank.minPieces },
    days: { silk: P.CONFIG.silk.days, dtf: P.CONFIG.dtf.days, emb: P.CONFIG.emb.days, blank: P.CONFIG.blank.days } };
}

// Silk screen: dark shirts get a flash. Decided here from the color saved for the style (the browser's value is not trusted).
// Pants (type in the website catalog) use their own logo spots: also decided here.
async function markDark(items: any[]) {
  const codes = [...new Set(items.map((it: any) => String(it.code || "").toUpperCase()).filter(Boolean))];
  let rows: any[] = [];
  try { rows = codes.length ? await rest(`site_products?key=in.${inList(codes)}&select=key,data`) : []; } catch { rows = []; }
  const by: Record<string, any[]> = {}, pants: Record<string, boolean> = {};
  for (const r of rows) { const k = String(r.key).toUpperCase(); by[k] = (r.data && r.data.colors) || []; pants[k] = /pant|jogger|shorts/i.test((r.data && r.data.type) || ""); }
  return items.map((it: any) => {
    const c = (by[String(it.code || "").toUpperCase()] || []).find((x: any) => x && x.name === it.color);
    return { ...it, dark: P.isDark(c && c.hex, it.color), pants: !!pants[String(it.code || "").toUpperCase()] };
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    try {
      const body = await catalog();
      return new Response(JSON.stringify(body), { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } });
    } catch (e) { return json({ error: "catalog failed", detail: String((e as Error).message || e) }, 500); }
  }
  if (req.method !== "POST") return json({ error: "use GET or POST" }, 405);
  let order: any;
  try { order = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  if (!order || !Array.isArray(order.items) || order.items.length > 50) return json({ error: "items required (max 50)" }, 400);
  // The website never picks Vendor 2; the method comes from the rule unless it is one of the 3 site methods.
  if (order.method && !["silk", "dtf", "emb", "blank"].includes(order.method)) return json({ error: "unknown method" }, 400);
  try {
    const total = order.items.reduce((s: number, it: any) => s + (+it?.qty?.std || 0) + (+it?.qty?.x2 || 0) + (+it?.qty?.x3 || 0), 0);
    const method = order.method || P.chooseMethod({ deco: order.deco, logoType: order.logoType, colors: order.colors, mixedShades: !!order.mixedShades, total });
    const pricedItems = await markDark(order.items);
    const q = P.quoteOrder({ ...order, items: pricedItems, method, dtfSrc: undefined }, { [method]: await products(method) });
    // Public answer: no cost, no vendor data.
    const { cost, ...pub } = q;
    pub.lines = q.lines.map((l: any) => ({ code: l.code, name: l.name, color: l.color, size: l.size, q: l.q, unit: l.unit, amount: l.amount, ...(l.regular ? { regular: l.regular } : {}) }));
    return json(pub);
  } catch (e) {
    return json({ error: "pricing failed", detail: String((e as Error).message || e) }, 500);
  }
});
