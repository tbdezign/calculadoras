// apparel-checkout: turns a website workwear order into a Shopify draft order and returns its checkout link.
// The price is recalculated here with pricing.js (the browser's numbers are never trusted).
// Logo files go to the private "photos" bucket (orders/…); the draft order carries a signed link to each one.
// Shopify access: Dev Dashboard app "TBDezign Apparel Checkout" (write_draft_orders, read_orders, write_products, write_publications), client credentials grant.
// Two ways out: mode "cart" returns cart lines (price variants on hidden products) for /cart/add.js; otherwise a draft-order checkout link.
// Secrets: SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET. The token lasts 24h and is renewed here.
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
const SHOP = (Deno.env.get("SHOPIFY_SHOP") || "").trim();
const CID = (Deno.env.get("SHOPIFY_CLIENT_ID") || "").trim();
const CSECRET = (Deno.env.get("SHOPIFY_CLIENT_SECRET") || "").trim();
const API_VERSION = "2026-10";

let tok = { v: "", exp: 0 };
async function token() {
  if (tok.v && Date.now() < tok.exp - 5 * 60 * 1000) return tok.v;
  const r = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: CID, client_secret: CSECRET }),
  });
  if (!r.ok) throw new Error("shopify token " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  tok = { v: j.access_token, exp: Date.now() + (+j.expires_in || 86000) * 1000 };
  return tok.v;
}
async function gql(query: string, variables?: unknown, retry = true): Promise<any> {
  const r = await fetch(`https://${SHOP}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await token() },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  // a permission added later only shows up in a NEW token: drop the cached one and try once more
  if (j.errors && retry && JSON.stringify(j.errors).includes("ACCESS_DENIED")) { tok = { v: "", exp: 0 }; return gql(query, variables, false); }
  if (j.errors) throw new Error("shopify " + JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}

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

// logo files: data URL → private storage + a signed link (1 year)
async function saveFile(folder: string, f: any, i: number) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(f.data || ""));
  if (!m) return null;
  const bytes = m[2] ? Uint8Array.from(atob(m[3]), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3]));
  if (bytes.length > 15 * 1024 * 1024) return null;
  const safe = String(f.name || "logo").replace(/[^\w.\-]+/g, "_").slice(-80);
  const path = `orders/${folder}/${i + 1}-${String(f.role || "logo").replace(/\W+/g, "")}-${safe}`;
  const up = await fetch(`${SB_URL}/storage/v1/object/photos/${path}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": m[1] || "application/octet-stream", "x-upsert": "true" }, body: bytes,
  });
  if (!up.ok) throw new Error("upload " + up.status);
  const sg = await fetch(`${SB_URL}/storage/v1/object/sign/photos/${path}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 365 }),
  });
  const s = sg.ok ? await sg.json() : {};
  return { role: f.role || "logo", name: f.name || "logo", url: `${SB_URL}/functions/v1/apparel-checkout?logo=${folder}/${i + 1}`, long: s.signedURL ? `${SB_URL}/storage/v1${s.signedURL}` : path };
}

// ── Hidden products (one per style, one variant per color with its photo) so the checkout shows pictures.
// Rebuilt only when the style's colors or photos change (signature kept in shopify_styles). Any failure → plain line items.
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  if (!r.ok) throw new Error(path.split("?")[0] + " " + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function stagePhoto(path: string, base: string) {
  const r = await fetch(`${SB_URL}/storage/v1/object/photos/${path}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  if (!r.ok) return null;
  return stageBytes(new Uint8Array(await r.arrayBuffer()), base);
}
// A color with no photo yet gets a plain shirt drawn in that color (so the cart never shows another color's picture).
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function shirtPng(hex: string, pants = false) {
  const W = 480, H = 480, S = 8;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  const rgb = m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : [200, 205, 214];
  const light = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 200;
  const edge = rgb.map(v => Math.round(v * (light ? 0.78 : 0.8)));
  const bg = [243, 244, 246];
  // the cart's shirt outline (60×60 units), collar curve flattened
  const poly = (pants ? [[19, 4], [41, 4], [43, 18], [45, 55], [32, 55], [30, 24], [28, 55], [15, 55], [17, 18]] : [[20, 6], [6, 14], [11, 25], [17, 22], [17, 54], [43, 54], [43, 22], [49, 25], [54, 14], [40, 6], [38.5, 9], [35, 11.3], [30, 12], [25, 11.3], [21.5, 9]]).map(([x, y]) => [x * S, y * S + 2 * S]);
  const inside = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
      if ((y1 <= y + 0.5 && y2 > y + 0.5) || (y2 <= y + 0.5 && y1 > y + 0.5)) xs.push(x1 + (y + 0.5 - y1) * (x2 - x1) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(W, xs[k + 1]); x++) inside[y * W + x] = 1;
  }
  const raw = new Uint8Array(H * (1 + W * 3)), T = 4;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && inside[y * W + x] === 1;
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    for (let x = 0; x < W; x++) {
      const isIn = inside[y * W + x] === 1, rim = isIn && !(at(x - T, y) && at(x + T, y) && at(x, y - T) && at(x, y + T));
      const c = !isIn ? bg : rim ? edge : rgb, o = y * (1 + W * 3) + 1 + x * 3;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, W); dv.setUint32(4, H); ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", z), chunk("IEND", new Uint8Array(0))];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let off = 0; for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}
async function stageBytes(bytes: Uint8Array, base: string) {
  const png = bytes[0] === 0x89 && bytes[1] === 0x50, webp = bytes[8] === 0x57 && bytes[9] === 0x45;
  const mime = png ? "image/png" : webp ? "image/webp" : "image/jpeg", filename = base + (png ? ".png" : webp ? ".webp" : ".jpg");
  const d = await gql(`mutation($input: [StagedUploadInput!]!) { stagedUploadsCreate(input: $input) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } } }`,
    { input: [{ filename, mimeType: mime, resource: "IMAGE", httpMethod: "POST", fileSize: String(bytes.length) }] });
  const t = d.stagedUploadsCreate.stagedTargets && d.stagedUploadsCreate.stagedTargets[0];
  if (!t) throw new Error("staged " + JSON.stringify(d.stagedUploadsCreate.userErrors).slice(0, 200));
  const form = new FormData();
  for (const p of t.parameters) form.append(p.name, p.value);
  form.append("file", new Blob([bytes], { type: mime }), filename);
  const up = await fetch(t.url, { method: "POST", body: form });
  if (!up.ok) throw new Error("staged upload " + up.status);
  return t.resourceUrl;
}
// The cart needs the product published on the Online Store (app scope write_publications).
const ONLINE_STORE = "gid://shopify/Publication/167263797436";
async function publish(id: string) {
  try {
    const d = await gql(`mutation($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`, { id, input: [{ publicationId: ONLINE_STORE }] });
    const e = d.publishablePublish.userErrors; if (e && e.length) { console.log("publish", JSON.stringify(e)); return false; }
    return true;
  } catch (e) { console.log("publish failed", String((e as Error).message || e)); return false; }
}
const patchStyle = (code: string, body: unknown) => rest(`shopify_styles?code=eq.${encodeURIComponent(code)}`, { method: "PATCH", body: JSON.stringify(body) });
const HIDDEN_SEO = [{ namespace: "seo", key: "hidden", type: "number_integer", value: "1" }];

// Options: Color + Unit. "Custom" variants (price 0) carry the photos for the draft-order checkout (priceOverride);
// "$12.40 each" variants are made on demand for the cart and reused by every order at that price.
async function ensureStyle(code: string, name: string, orderColors: string[]) {
  const [site] = await rest(`site_products?key=eq.${encodeURIComponent(code)}&select=data`);
  const [row] = await rest(`shopify_styles?code=eq.${encodeURIComponent(code)}&select=sig,variants,product_id,media,prices,published`);
  const prices: Record<string, any> = (row && row.prices) || {};
  const kept = Object.entries(prices).map(([k, v]) => ({ color: k.split("|")[0], label: k.split("|")[1], ...(v as any) }));
  const colors = [...new Set([...((site && site.data && site.data.colors) || []).filter((c: any) => c && c.on && c.name).map((c: any) => c.name), ...orderColors, ...kept.map(k => k.color)])];
  const photos = (await rest(`garment_photos?select=key,meta,updated_at`)).filter((p: any) => p.meta && p.meta.code === code && (p.meta.side || "front") === "front");
  const photoOf = (c: string) => photos.find((p: any) => String(p.meta.color || "").toLowerCase() === c.toLowerCase());
  const hexOf = (c: string) => (((site && site.data && site.data.colors) || []).find((x: any) => x && x.name === c) || {}).hex || "";
  const pants = /pant|jogger|shorts/i.test((site && site.data && site.data.type) || "");
  const sig = "v3" + (pants ? "p" : "") + JSON.stringify(colors.map(c => [c, (photoOf(c) || {}).key || "", (photoOf(c) || {}).updated_at || "", photoOf(c) ? "" : hexOf(c)]));
  if (row && row.sig === sig) {
    if (!row.published && await publish(row.product_id)) { row.published = true; await patchStyle(code, { published: true }); }
    return row;
  }
  // photos: download from storage, upload to Shopify (staged upload), then attach by the staged URL
  const staged: Record<string, string> = {};
  for (const c of colors.filter(c => photoOf(c))) {
    try { const u = await stagePhoto(photoOf(c).key + ".img", `${code}-${c}`.replace(/[^\w\-]+/g, "_")); if (u) staged[c] = u; }
    catch (e) { console.log("photo upload failed", code, c, String((e as Error).message || e)); }
  }
  for (const c of colors.filter(c => !staged[c])) {
    try { const u = await stageBytes(await shirtPng(hexOf(c), pants), `${code}-${c}-plain`.replace(/[^\w\-]+/g, "_")); if (u) staged[c] = u; }
    catch (e) { console.log("plain shirt failed", code, c, String((e as Error).message || e)); }
  }
  const fileOf = (c: string) => staged[c] ? { originalSource: staged[c], contentType: "IMAGE", alt: `${name} — ${c}` } : null;
  const files = colors.map(fileOf).filter(Boolean);
  const units = ["Custom", ...new Set(kept.map(k => k.label))];
  const base = { taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, sku: code } };
  const d = await gql(`mutation($identifier: ProductSetIdentifiers, $input: ProductSetInput!) { productSet(synchronous: true, identifier: $identifier, input: $input) {
      product { id media(first: 100) { nodes { id alt } } variants(first: 250) { nodes { id selectedOptions { name value } } } } userErrors { field message } } }`, {
    identifier: { handle: "ww-" + code.toLowerCase() },
    input: {
      handle: "ww-" + code.toLowerCase(), title: name, status: "ACTIVE", vendor: "TBDezign", productType: "Custom workwear (checkout only)",
      tags: ["workwear-checkout"], files, metafields: HIDDEN_SEO,
      productOptions: [{ name: "Color", values: colors.map(c => ({ name: c })) }, { name: "Unit", values: units.map(u => ({ name: u })) }],
      variants: [
        ...colors.map(c => { const f = fileOf(c); return { optionValues: [{ optionName: "Color", name: c }, { optionName: "Unit", name: "Custom" }], price: "0.00", ...base, ...(f ? { file: f } : {}) }; }),
        // the price variants already in customers' carts stay (same id)
        ...kept.filter(k => k.id).map(k => ({ id: k.id, optionValues: [{ optionName: "Color", name: k.color }, { optionName: "Unit", name: k.label }], price: k.price, ...base })),
      ],
    },
  });
  const ps = d.productSet;
  if (ps.userErrors && ps.userErrors.length) throw new Error("productSet " + JSON.stringify(ps.userErrors).slice(0, 300));
  const media: Record<string, string> = {};
  for (const m of ps.product.media.nodes) for (const c of colors) if (staged[c] && m.alt === `${name} — ${c}`) media[c] = m.id;
  const variants: Record<string, string> = {};
  for (const v of ps.product.variants.nodes) {
    const o = Object.fromEntries(v.selectedOptions.map((x: any) => [x.name, x.value]));
    if (o.Unit === "Custom" && staged[o.Color]) variants[o.Color] = v.id;
    else if (o.Unit !== "Custom" && prices[o.Color + "|" + o.Unit]) prices[o.Color + "|" + o.Unit].id = v.id;
  }
  // price variants show the color's photo too
  const withPic = kept.filter(k => media[k.color] && prices[k.color + "|" + k.label] && prices[k.color + "|" + k.label].id);
  if (withPic.length) await gql(`mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { field message } } }`,
    { p: ps.product.id, v: withPic.map(k => ({ id: prices[k.color + "|" + k.label].id, mediaId: media[k.color] })) }).catch(e => console.log("variant media", String(e)));
  const published = await publish(ps.product.id);
  const out = { code, sig, product_id: ps.product.id, variants, media, prices, published, updated_at: new Date().toISOString() };
  await rest(`shopify_styles?on_conflict=code`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(out) });
  return out;
}
// one variant per color + price, made the first time that price is needed
// compareAt: the regular price of a style on sale (Shopify shows it crossed out)
async function priceVariant(st: any, code: string, color: string, unit: number, label: string, opt = "Color", extra: Record<string, unknown> = {}, compareAt = 0) {
  const key = color + "|" + label;
  if (st.prices && st.prices[key] && st.prices[key].id) return st.prices[key].id;
  const optionValues = opt === "Color" ? [{ optionName: "Color", name: color }, { optionName: "Unit", name: label }] : [{ optionName: opt, name: label }];
  const make = (withPic: boolean) => gql(`mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkCreate(productId: $p, variants: $v) { productVariants { id } userErrors { field message } } }`, {
    p: st.product_id,
    v: [{ optionValues, price: money(unit), taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, sku: code, ...extra }, ...(compareAt > unit ? { compareAtPrice: money(compareAt) } : {}), ...(withPic && st.media && st.media[color] ? { mediaId: st.media[color] } : {}) }],
  });
  let r = (await make(true)).productVariantsBulkCreate;
  if (r.userErrors && r.userErrors.length && st.media && st.media[color]) { console.log("variant with photo failed, retry without", JSON.stringify(r.userErrors).slice(0, 200)); r = (await make(false)).productVariantsBulkCreate; }
  if (r.userErrors && r.userErrors.length) throw new Error("variant " + JSON.stringify(r.userErrors).slice(0, 300));
  const id = r.productVariants[0].id;
  st.prices = { ...(st.prices || {}), [key]: { id, price: money(unit), at: new Date().toISOString() } };
  await patchStyle(st.code || code, { prices: st.prices });
  return id;
}
// the one-time fee (screen setup / digitizing) as its own hidden product, no shipping
async function ensureSetup() {
  const [row] = await rest(`shopify_styles?code=eq._setup&select=code,sig,product_id,media,prices,published`);
  if (row && row.sig === "setup-v1") {
    if (!row.published && await publish(row.product_id)) { row.published = true; await patchStyle("_setup", { published: true }); }
    return row;
  }
  const d = await gql(`mutation($identifier: ProductSetIdentifiers, $input: ProductSetInput!) { productSet(synchronous: true, identifier: $identifier, input: $input) { product { id } userErrors { field message } } }`, {
    identifier: { handle: "ww-setup" },
    input: { handle: "ww-setup", title: "One-time setup", status: "ACTIVE", vendor: "TBDezign", productType: "Custom workwear (checkout only)", tags: ["workwear-checkout"], metafields: HIDDEN_SEO,
      productOptions: [{ name: "Type", values: [{ name: "One-time" }] }],
      variants: [{ optionValues: [{ optionName: "Type", name: "One-time" }], price: "0.00", taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, requiresShipping: false } }] },
  });
  const ps = d.productSet;
  if (ps.userErrors && ps.userErrors.length) throw new Error("setup " + JSON.stringify(ps.userErrors).slice(0, 300));
  const out = { code: "_setup", sig: "setup-v1", product_id: ps.product.id, variants: {}, media: {}, prices: {}, published: await publish(ps.product.id), updated_at: new Date().toISOString() };
  await rest(`shopify_styles?on_conflict=code`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(out) });
  return out;
}

// Reviews: Doran keeps each style's reviews on its checkout product (metafields doran.*); copy them for the website catalog.
async function syncReviews() {
  const d = await gql(`{ products(first: 100, query: "tag:workwear-checkout") { nodes { id
    c: metafield(namespace: "doran", key: "prReviewCount") { value } a: metafield(namespace: "doran", key: "prAvgRating") { value }
    c2: metafield(namespace: "doran", key: "prProductReviewCount") { value } a2: metafield(namespace: "doran", key: "prProductAvgRating") { value }
    n: metafield(namespace: "doran", key: "prReviewNodes") { value } } } }`);
  const rows = await rest(`shopify_styles?select=code,product_id,reviews`);
  let changed = 0;
  for (const p of d.products.nodes) {
    const row = rows.find((r: any) => r.product_id === p.id); if (!row || row.code === "_setup") continue;
    let nodes: any[] = []; try { nodes = JSON.parse((p.n && p.n.value) || "[]"); } catch { /* none */ }
    const count = +((p.c && p.c.value) || (p.c2 && p.c2.value) || 0), avg = +((p.a && p.a.value) || (p.a2 && p.a2.value) || 0);
    const pic = (m: any) => typeof m === "string" ? m : m && (m.url || m.src || m.thumbnail || m.originalUrl);
    const out = count > 0 ? { avg: Math.round(avg * 10) / 10, count, reviews: nodes.filter((v: any) => v && v.stars).slice(0, 30).map((v: any) => ({
      name: clip(v.authorName, 60), stars: +v.stars, title: clip(v.title, 120), text: clip(v.content, 1500), date: +v.createdAt || null,
      verified: !!v.isVerifiedPurchase, pics: (v.mediaFiles || []).map(pic).filter((u: any) => typeof u === "string" && /^https:/.test(u)).slice(0, 4) })) } : null;
    if (JSON.stringify(out) !== JSON.stringify(row.reviews ?? null)) { await patchStyle(row.code, { reviews: out }); changed++; }
  }
  return changed;
}

// only someone logged in to the calculators (Supabase auth) can use the staff modes
async function isStaff(req: Request) {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!auth) return false;
  const who = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${auth}` } });
  return who.ok;
}

// ── Products made in the Pricing calculator: a Shopify product with one variant per quantity (and per option label).
// New products are created as DRAFT (title, description, type, tags, mockups). With shopifyId: only the prices are updated
// (missing quantities are added), so anything edited in Shopify (description, YMQ options, photos) stays.
async function printProduct(req: Request, body: any) {
  if (!await isStaff(req)) return json({ error: "Log in to the calculator first." }, 401);
  const p = body.product || {};
  const optNames: string[] = (Array.isArray(p.options) ? p.options : []).slice(0, 3).map((o: unknown) => clip(o, 40).trim()).filter(Boolean);
  if (!optNames.length) return json({ error: "No quantities to create." }, 400);
  const seen = new Set<string>(), variants: { values: string[]; price: string }[] = [];
  for (const v of (Array.isArray(p.variants) ? p.variants : []).slice(0, 100)) {
    const values = (v.values || []).slice(0, optNames.length).map((x: unknown) => clip(x, 60).trim());
    const price = +v.price;
    if (values.length !== optNames.length || values.some((x: string) => !x) || !(price > 0 && price < 100000)) continue;
    const key = values.join("|"); if (seen.has(key)) continue; seen.add(key);
    variants.push({ values, price: money(price) });
  }
  if (!variants.length) return json({ error: "Fill in the quantities and prices first." }, 400);
  const store = SHOP.replace(/\.myshopify\.com$/, "");
  const adminUrl = (gid: string) => `https://admin.shopify.com/store/${store}/products/${String(gid).split("/").pop()}`;
  const vInput = (v: { values: string[]; price: string }) => ({ optionValues: v.values.map((name, i) => ({ optionName: optNames[i], name })), price: v.price,
    taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, requiresShipping: true } });

  // update prices of a product made before
  if (p.shopifyId && /^gid:\/\/shopify\/Product\/\d+$/.test(p.shopifyId)) {
    const d = await gql(`query($id: ID!) { product(id: $id) { id title options { name } variants(first: 250) { nodes { id price selectedOptions { name value } } } } }`, { id: p.shopifyId });
    const prod = d.product;
    if (!prod) return json({ error: "gone", detail: "This product is no longer in Shopify." }, 404);
    const have = prod.options.map((o: any) => o.name);
    if (have.join("|") !== optNames.join("|")) return json({ error: `The product in Shopify has the options "${have.join(", ")}" and the calculator has "${optNames.join(", ")}". Change it in Shopify, or create a new product.` }, 409);
    const upd: any[] = [], add: any[] = []; let same = 0;
    for (const v of variants) {
      const ex = prod.variants.nodes.find((n: any) => optNames.every((o, i) => (n.selectedOptions.find((s: any) => s.name === o) || {}).value === v.values[i]));
      if (!ex) add.push(vInput(v));
      else if (Number(ex.price) !== Number(v.price)) upd.push({ id: ex.id, price: v.price });
      else same++;
    }
    if (upd.length) { const r = await gql(`mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { field message } } }`, { p: prod.id, v: upd });
      if (r.productVariantsBulkUpdate.userErrors.length) return json({ error: r.productVariantsBulkUpdate.userErrors.map((e: any) => e.message).join("; ") }, 400); }
    if (add.length) { const r = await gql(`mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkCreate(productId: $p, variants: $v) { userErrors { field message } } }`, { p: prod.id, v: add });
      if (r.productVariantsBulkCreate.userErrors.length) return json({ error: r.productVariantsBulkCreate.userErrors.map((e: any) => e.message).join("; ") }, 400); }
    return json({ ok: true, updated: true, id: prod.id, adminUrl: adminUrl(prod.id), changed: upd.length, added: add.length, same });
  }

  // new product (draft)
  const files: any[] = [];
  for (const [i, id] of (Array.isArray(p.images) ? p.images.slice(0, 10) : []).entries()) {
    if (!/^[\w-]{4,60}$/.test(String(id))) continue;
    try { const u = await stagePhoto(`print/${id}.img`, `${clip(p.title, 40).replace(/[^\w\-]+/g, "_")}-${i + 1}`); if (u) files.push({ originalSource: u, contentType: "IMAGE", alt: clip(p.title, 120) }); }
    catch (e) { console.log("mockup upload failed", id, String((e as Error).message || e)); }
  }
  const values = optNames.map((_, i) => [...new Set(variants.map(v => v.values[i]))]);
  const d = await gql(`mutation($input: ProductSetInput!) { productSet(synchronous: true, input: $input) { product { id handle } userErrors { field message } } }`, {
    input: {
      title: clip(p.title, 200) || "New product", descriptionHtml: clip(p.descriptionHtml, 20000), status: "DRAFT", vendor: "TBDezign",
      productType: clip(p.productType, 120), tags: (Array.isArray(p.tags) ? p.tags : []).slice(0, 10).map((t: unknown) => clip(t, 60)).filter(Boolean),
      productOptions: optNames.map((name, i) => ({ name, values: values[i].map(v => ({ name: v })) })),
      variants: variants.map(vInput), ...(files.length ? { files } : {}),
    },
  });
  const ps = d.productSet;
  if (ps.userErrors && ps.userErrors.length) return json({ error: ps.userErrors.map((e: any) => e.message).join("; ") }, 400);
  return json({ ok: true, created: true, id: ps.product.id, handle: ps.product.handle, adminUrl: adminUrl(ps.product.id), images: files.length });
}

// ── Orders made in Apparel Quotes: a draft order with the quote's own prices (any method, caps, bags…).
// Only for someone logged in to the calculator (the prices come from the browser, so the caller must be us).
// ── Final proof page: reads a Shopify order (#1045) or draft order (#D12) and returns its shirts, decoration and logo files.
// Logo files come back as storage paths (orders/<folder>/<file>); the page downloads them itself (logged in).
async function proofOrder(req: Request, body: any) {
  if (!await isStaff(req)) return json({ error: "Log in to the calculator first." }, 401);
  const raw = clip(body.name, 20).replace(/[^0-9a-z]/gi, "").toUpperCase();
  if (!raw) return json({ error: "Type the order number." }, 400);
  const draft = raw.startsWith("D");
  const lineQ = `lineItems(first: 100) { nodes { title sku quantity variant { sku selectedOptions { name value } } customAttributes { key value } } }`;
  const q = (who: boolean) => draft
    ? `query($q: String!) { draftOrders(first: 1, query: $q) { nodes { name createdAt note2 customAttributes { key value } ${who ? "customer { displayName } shippingAddress { name company }" : ""} ${lineQ} } } }`
    : `query($q: String!) { orders(first: 1, query: $q) { nodes { name createdAt note customAttributes { key value } ${who ? "customer { displayName } shippingAddress { name company }" : ""} ${lineQ} } } }`;
  const vars = { q: "name:#" + raw };
  let d: any;
  try { d = await gql(q(true), vars); } catch { d = await gql(q(false), vars); }   // customer data may not be allowed: retry without it
  const o = (draft ? d.draftOrders : d.orders).nodes[0];
  if (!o) return json({ error: "Order #" + raw + " not found." }, 404);
  const attr = (list: any[], k: string) => ((list || []).find((a: any) => a && a.key === k) || {}).value || "";
  const lines = (o.lineItems.nodes || []).filter((l: any) => !attr(l.customAttributes, "_fee")).map((l: any) => {
    const sku = String((l.variant && l.variant.sku) || l.sku || "").trim();
    const color = (((l.variant && l.variant.selectedOptions) || []).find((x: any) => x.name === "Color") || {}).value || "";
    return { code: /^(SETUP|PRINT)$/i.test(sku) ? "" : sku, title: l.title, color, qty: l.quantity, sizes: attr(l.customAttributes, "Sizes"), deco: attr(l.customAttributes, "Decoration"), placement: attr(l.customAttributes, "Logo") };
  }).filter((l: any) => l.code);
  // logo files: "Logo file (front)" → short link ?logo=<folder>/<n> → the stored file
  const files: any[] = [];
  // as their own attribute ("Logo file (front)": link) or inside a text attribute / the note ("Logo file (front): link")
  const found: [string, string, string][] = [];
  const scan = (role: string, text: string) => { for (const lk of String(text || "").matchAll(/[?&]logo=(\d{4}-\d{2}-\d{2}-[0-9a-f]{8})\/(\d{1,2})/g)) if (!found.some(f => f[1] === lk[1] && f[2] === lk[2])) found.push([role, lk[1], lk[2]]); };
  for (const a of (o.customAttributes || [])) {
    const m = /^Logo file \(([^)]*)\)$/.exec(a.key || "");
    if (m) scan(m[1], a.value);
    else for (const t of String(a.value || "").matchAll(/Logo(?: file)? \(([^)]*)\):?\s*(\S*\?logo=\S+)/g)) scan(t[1], t[2]);
  }
  for (const t of String(o.note || o.note2 || "").matchAll(/Logo(?: file)? \(([^)]*)\):?\s*(\S*\?logo=\S+)/g)) scan(t[1], t[2]);
  for (const [role, folder, num] of found.slice(0, 8)) {
    try {
      const ls = await fetch(`${SB_URL}/storage/v1/object/list/photos`, { method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ prefix: `orders/${folder}/`, limit: 20 }) });
      const f = ls.ok ? (await ls.json()).find((x: any) => String(x.name).startsWith(num + "-")) : null;
      if (f) files.push({ role, name: String(f.name).replace(/^\d+-[a-z]+-/i, ""), path: `orders/${folder}/${f.name}` });
    } catch { /* skip that file */ }
  }
  const sa = o.shippingAddress || {};
  return json({
    name: o.name, draft, createdAt: o.createdAt,
    customer: (o.customer && o.customer.displayName) || sa.company || sa.name || attr(o.customAttributes, "Customer") || "",
    quote: attr(o.customAttributes, "Quote"), note: clip(o.note || o.note2 || "", 2000), lines, files,
  });
}

async function quoteDraft(req: Request, body: any) {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const who = auth ? await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${auth}` } }) : null;
  if (!who || !who.ok) return json({ error: "Log in to the calculator first." }, 401);
  const parts = Array.isArray(body.parts) ? body.parts.slice(0, 8) : [];
  const num = (v: unknown, max: number) => { const n = +(v as number); return isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null; };
  const rows = await rest(`shopify_styles?select=code,variants`);
  const baseVariant = (code: string, color: string) => {
    const r = rows.find((x: any) => String(x.code).toUpperCase() === String(code).toUpperCase()); if (!r || !r.variants) return null;
    const k = Object.keys(r.variants).find(c => c.toLowerCase() === String(color || "").trim().toLowerCase());
    return k ? r.variants[k] : null;
  };
  const SIZE: Record<string, string> = { x2: "2XL", x3: "3XL" };
  const lineItems: any[] = [];
  for (const pt of parts) {
    for (const l of (Array.isArray(pt.lines) ? pt.lines.slice(0, 150) : [])) {
      const qty = Math.round(+l.qty), unit = num(l.unit, 5000);
      if (!(qty >= 1 && qty <= 100000) || unit == null) return json({ error: "Check the quantities and prices in the quote." }, 400);
      const attrs = [["Sizes", clip(l.sizes, 200) || SIZE[l.size] || ""], ["Decoration", clip(l.deco, 200)]].filter(([, v]) => v).map(([key, value]) => ({ key, value }));
      const vid = baseVariant(l.code, l.color);
      if (vid) lineItems.push({ variantId: vid, quantity: qty, priceOverride: { amount: money(unit), currencyCode: "USD" }, customAttributes: attrs });
      else lineItems.push({ title: `${cleanName(l.name || l.code)}${l.color ? " — " + clip(l.color, 40) : ""}${SIZE[l.size] ? " (" + SIZE[l.size] + ")" : ""}`, sku: clip(l.code, 40),
        quantity: qty, requiresShipping: true, taxable: true, originalUnitPriceWithCurrency: { amount: money(unit), currencyCode: "USD" }, customAttributes: attrs });
    }
    const st = pt.setup && num(pt.setup.total, 5000);
    if (st) lineItems.push({ title: clip(pt.setup.label || "Setup", 40) + " (one-time)", quantity: 1, requiresShipping: false, taxable: true, originalUnitPriceWithCurrency: { amount: money(st), currencyCode: "USD" } });
  }
  if (!lineItems.length) return json({ error: "The quote has no quantities yet." }, 400);
  const folder = new Date().toISOString().slice(0, 10) + "-" + crypto.randomUUID().slice(0, 8);
  const files: any[] = [];
  for (const [i, f] of (Array.isArray(body.files) ? body.files.slice(0, 6) : []).entries()) { const s = await saveFile(folder, f, i); if (s) files.push(s); }
  const c = body.customer || {}, email = clip(c.email, 120).trim(), phone = clip(c.phone, 30).trim(), name = clip(c.name, 80).trim();
  const note = [name ? "Customer: " + name : "", clip(body.note, 1000), ...files.map(f => `Logo (${f.role}): ${f.name}\n${f.url}`)].filter(Boolean).join("\n");
  const attrs = [["Customer", name], ["Quote", clip(body.quoteName, 80)], ...files.map(f => [`Logo file (${f.role})`, f.url])].filter(([, v]) => v).map(([key, value]) => ({ key, value }));
  const input: any = { lineItems, note, tags: ["workwear-quote"], customAttributes: attrs,
    shippingLine: { title: "Free shipping", priceWithCurrency: { amount: "0.00", currencyCode: "USD" } } };
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) input.email = email;
  if (phone) input.phone = phone;
  let res = await gql(`mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id legacyResourceId name invoiceUrl totalPriceSet { shopMoney { amount } } } userErrors { field message } } }`, { input });
  // a phone Shopify doesn't accept shouldn't block the order: keep it in the note instead
  if (res.draftOrderCreate.userErrors.length && input.phone) { delete input.phone; input.note += "\nPhone: " + phone; res = await gql(`mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id legacyResourceId name invoiceUrl totalPriceSet { shopMoney { amount } } } userErrors { field message } } }`, { input }); }
  const r = res.draftOrderCreate;
  if (r.userErrors && r.userErrors.length) return json({ error: r.userErrors.map((e: any) => e.message).join("; ") }, 400);
  const store = SHOP.replace(/\.myshopify\.com$/, "");
  return json({ ok: true, name: r.draftOrder.name, invoiceUrl: r.draftOrder.invoiceUrl, total: r.draftOrder.totalPriceSet.shopMoney.amount,
    adminUrl: `https://admin.shopify.com/store/${store}/draft_orders/${r.draftOrder.legacyResourceId}` });
}

// ── "Send to my cart" (staff): quoted apparel + print items become cart lines on hidden products.
// The calculator gets a ref; the site page (?tbd_load=<ref>) fetches the lines once and adds them to the cart.
// One hidden product per print product name (Poster, PVC Sign…), so the cart, checkout and order show the real name.
// Variants = quantity/option label + price, reused when the same label comes back at the same price.
const PRINT_THUMB = "gid://shopify/MediaImage/47526055018627";
const printSlug = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
async function ensurePrint(title: string) {
  const slug = printSlug(title), code = "_print-" + slug, handle = "ww-print-" + slug;
  const [row] = await rest(`shopify_styles?code=eq.${encodeURIComponent(code)}&select=code,sig,product_id,media,prices,published`);
  if (row && row.sig === "print-v2") {
    if (!row.published && await publish(row.product_id)) { row.published = true; await patchStyle(code, { published: true }); }
    return row;
  }
  const d = await gql(`mutation($identifier: ProductSetIdentifiers, $input: ProductSetInput!) { productSet(synchronous: true, identifier: $identifier, input: $input) { product { id } userErrors { field message } } }`, {
    identifier: { handle },
    input: { handle, title: clip(title, 120), status: "ACTIVE", vendor: "TBDezign", productType: "Custom print (checkout only)", tags: ["workwear-checkout"], metafields: HIDDEN_SEO,
      productOptions: [{ name: "Item", values: [{ name: "Custom" }] }],
      variants: [{ optionValues: [{ optionName: "Item", name: "Custom" }], price: "0.00", taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, requiresShipping: true } }] },
  });
  const ps = d.productSet;
  if (ps.userErrors && ps.userErrors.length) throw new Error("print " + JSON.stringify(ps.userErrors).slice(0, 300));
  // default thumbnail (Files: tbdezign-print-default.png), so the cart and checkout never show a broken image
  try { const f = await gql(`mutation($f: [FileUpdateInput!]!) { fileUpdate(files: $f) { userErrors { message } } }`, { f: [{ id: PRINT_THUMB, referencesToAdd: [ps.product.id] }] });
    if (f.fileUpdate.userErrors.length) console.log("print thumb", JSON.stringify(f.fileUpdate.userErrors)); } catch (e) { console.log("print thumb failed", String((e as Error).message || e)); }
  const out = { code, sig: "print-v2", product_id: ps.product.id, variants: {}, media: {}, prices: {}, published: await publish(ps.product.id), updated_at: new Date().toISOString() };
  await rest(`shopify_styles?on_conflict=code`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(out) });
  return out;
}
async function staffCart(req: Request, body: any) {
  if (!await isStaff(req)) return json({ error: "Log in to the calculator first." }, 401);
  const num = (v: unknown, max: number) => { const n = +(v as number); return isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : null; };
  const vnum = (gid: string) => +String(gid).split("/").pop()!;
  const SIZE: Record<string, string> = { x2: "2XL", x3: "3XL" };
  const items: any[] = [], unpublished: string[] = [];
  // apparel (same parts as the draft-order quote)
  const parts = Array.isArray(body.parts) ? body.parts.slice(0, 8) : [];
  const lines = parts.flatMap((pt: any) => Array.isArray(pt.lines) ? pt.lines.slice(0, 150) : []);
  const sts: Record<string, any> = {};
  for (const code of [...new Set(lines.map((l: any) => String(l.code || "").trim()).filter(Boolean))] as string[]) {
    const ls = lines.filter((l: any) => String(l.code || "").trim() === code);
    sts[code] = await ensureStyle(code, cleanName(ls[0].name || code), [...new Set(ls.map((l: any) => clip(l.color, 40).trim()).filter(Boolean))] as string[]);
    if (!sts[code].published) unpublished.push(code);
  }
  for (const l of lines) {
    const code = String(l.code || "").trim(), qty = Math.round(+l.qty), unit = num(l.unit, 5000), color = clip(l.color, 40).trim();
    if (!code || !(qty >= 1 && qty <= 100000) || unit == null) return json({ error: "Check the quantities and prices in the quote." }, 400);
    const vid = await priceVariant(sts[code], code, color || "Custom", unit, "$" + money(unit) + " each");
    const props: Record<string, string> = {};
    const sz = clip(l.sizes, 200) || SIZE[l.size] || "", deco = clip(l.deco, 200);
    if (sz) props.Sizes = sz; if (deco) props.Decoration = deco;
    items.push({ id: vnum(vid), quantity: qty, properties: props });
  }
  for (const pt of parts) {
    const st = pt.setup && num(pt.setup.total, 5000);
    if (!st) continue;
    const setup = await ensureSetup(); if (!setup.published) unpublished.push("setup");
    const vid = await priceVariant(setup, "SETUP", "", st, clip(pt.setup.label || "Setup", 60) + " · $" + money(st), "Type", { requiresShipping: false });
    items.push({ id: vnum(vid), quantity: 1, properties: {} });
  }
  // print items from the Pricing calculator: one variant per label (the label carries the price, so it is reused only at the same price)
  const prints = Array.isArray(body.print) ? body.print.slice(0, 30) : [];
  if (prints.length) {
    for (const it of prints) {
      const price = num(it.price, 100000), title = clip(it.title, 120).trim();
      if (price == null || !title) return json({ error: "Check the price of " + (title || "the print item") + "." }, 400);
      const pr = await ensurePrint(title); if (!pr.published) unpublished.push(title);
      const label = clip(clip(it.label, 120).trim() || "Standard", 230) + " ($" + money(price) + ")";
      const vid = await priceVariant(pr, "PRINT", "", price, label, "Item");
      const props: Record<string, string> = {};
      for (const kv of (Array.isArray(it.specs) ? it.specs.slice(0, 12) : [])) if (Array.isArray(kv) && kv[0] && kv[1]) props[clip(kv[0], 40)] = clip(kv[1], 250);
      items.push({ id: vnum(vid), quantity: 1, properties: props });
    }
  }
  if (!items.length) return json({ error: "Nothing to send yet." }, 400);
  if (unpublished.length) return json({ error: "Some hidden products are not on the Online Store yet (" + unpublished.join(", ") + ")." }, 500);
  const folder = new Date().toISOString().slice(0, 10) + "-" + crypto.randomUUID().slice(0, 8);
  const files: any[] = [];
  for (const [i, f] of (Array.isArray(body.files) ? body.files.slice(0, 6) : []).entries()) { const s = await saveFile(folder, f, i); if (s) files.push(s); }
  const attributes: Record<string, string> = {};
  if (body.quoteName) attributes["Quote"] = clip(body.quoteName, 80);
  for (const f of files) attributes[`Logo file (${f.role})`] = f.url;
  const ref = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await rest(`cart_orders`, { method: "POST", body: JSON.stringify({ ref, state: { kind: "staff", items, attributes, used: false }, files: files.map(f => ({ role: f.role, name: f.name, url: f.url })), total: null }) });
  return json({ ok: true, ref, count: items.length });
}

// ── Pricing calculator → draft order on the REAL site product (so the order, the review and the link point to it).
// Each real product gets one "Custom order" variant (high price, never meant to be bought on the site); the draft order
// uses it with the quote's price (priceOverride) and the quantity/specs as line properties.
// Products with a single default variant (design services…) use that variant directly.
const CUSTOM_VALUE = "Custom order", CUSTOM_PRICE = "999.99";
async function siteProducts(req: Request, body: any) {
  if (!await isStaff(req)) return json({ error: "Log in to the calculator first." }, 401);
  const q = clip(body.q, 60).replace(/["\\]/g, " ").trim();
  const d = await gql(`query($q: String!) { products(first: 20, query: $q, sortKey: TITLE) { nodes { id title handle status tags featuredMedia { preview { image { url(transform: { maxWidth: 120 }) } } } } } }`,
    { q: (q ? `title:*${q}* ` : "") + "-tag:workwear-checkout" });
  return json({ ok: true, products: d.products.nodes.filter((p: any) => !(p.tags || []).includes("workwear-checkout"))
    .map((p: any) => ({ id: p.id, title: p.title, handle: p.handle, status: p.status, img: p.featuredMedia && p.featuredMedia.preview && p.featuredMedia.preview.image && p.featuredMedia.preview.image.url })) });
}
async function customVariant(productId: string) {
  const d = await gql(`query($id: ID!) { product(id: $id) { id title handle options { name } variants(first: 250) { nodes { id title selectedOptions { name value } } } } }`, { id: productId });
  const p = d.product;
  if (!p) throw new Error("The site product linked to this item no longer exists. Link it again.");
  const vs = p.variants.nodes;
  if (vs.length === 1 && p.options.length === 1 && vs[0].title === "Default Title") return { id: vs[0].id, product: p };
  const ex = vs.find((v: any) => v.selectedOptions[0] && v.selectedOptions[0].value === CUSTOM_VALUE);
  if (ex) return { id: ex.id, product: p };
  const r = await gql(`mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkCreate(productId: $p, variants: $v) { productVariants { id } userErrors { field message } } }`, {
    p: p.id, v: [{ optionValues: p.options.map((o: any, i: number) => ({ optionName: o.name, name: i === 0 ? CUSTOM_VALUE : "Custom" })), price: CUSTOM_PRICE,
      taxable: true, inventoryPolicy: "CONTINUE", inventoryItem: { tracked: false, requiresShipping: true } }],
  });
  const c = r.productVariantsBulkCreate;
  if (c.userErrors.length) throw new Error(p.title + ": " + c.userErrors.map((e: any) => e.message).join("; "));
  return { id: c.productVariants[0].id, product: p };
}
async function printDraft(req: Request, body: any) {
  if (!await isStaff(req)) return json({ error: "Log in to the calculator first." }, 401);
  const num = (v: unknown, max: number) => { const n = +(v as number); return isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : null; };
  const prints = Array.isArray(body.print) ? body.print.slice(0, 30) : [];
  const lineItems: any[] = [];
  for (const it of prints) {
    const price = num(it.price, 100000), title = clip(it.title, 120).trim();
    if (price == null || !title) return json({ error: "Check the price of " + (title || "the print item") + "." }, 400);
    const attrs: { key: string; value: string }[] = [];
    const label = clip(it.label, 200).trim(); if (label) attrs.push({ key: "Quantity", value: label });
    for (const kv of (Array.isArray(it.specs) ? it.specs.slice(0, 12) : [])) if (Array.isArray(kv) && kv[0] && kv[1]) attrs.push({ key: clip(kv[0], 40), value: clip(kv[1], 250) });
    const sid = String(it.siteId || "");
    if (/^gid:\/\/shopify\/Product\/\d+$/.test(sid)) {
      const cv = await customVariant(sid);
      if (title !== cv.product.title) attrs.unshift({ key: "Item", value: title });
      lineItems.push({ variantId: cv.id, quantity: 1, priceOverride: { amount: money(price), currencyCode: "USD" }, customAttributes: attrs });
    } else {
      lineItems.push({ title, quantity: 1, requiresShipping: !it.service, taxable: true, originalUnitPriceWithCurrency: { amount: money(price), currencyCode: "USD" }, customAttributes: attrs });
    }
  }
  if (!lineItems.length) return json({ error: "Nothing to send yet." }, 400);
  const input: any = { lineItems, tags: ["calculator-quote"], note: clip(body.note, 1000),
    shippingLine: { title: "Free shipping", priceWithCurrency: { amount: "0.00", currencyCode: "USD" } } };
  const res = await gql(`mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id legacyResourceId name invoiceUrl totalPriceSet { shopMoney { amount } } } userErrors { field message } } }`, { input });
  const r = res.draftOrderCreate;
  if (r.userErrors && r.userErrors.length) return json({ error: r.userErrors.map((e: any) => e.message).join("; ") }, 400);
  const store = SHOP.replace(/\.myshopify\.com$/, "");
  return json({ ok: true, name: r.draftOrder.name, invoiceUrl: r.draftOrder.invoiceUrl, total: r.draftOrder.totalPriceSet.shopMoney.amount,
    adminUrl: `https://admin.shopify.com/store/${store}/draft_orders/${r.draftOrder.legacyResourceId}` });
}

const cleanName = (n: string) => String(n || "").replace(/\s*[®™]/g, "").replace(/\s+/g, " ").trim();
const SIZE_LABEL: Record<string, string> = { std: "", x2: "2XL", x3: "3XL" };
const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const clip = (s: unknown, n = 500) => String(s ?? "").slice(0, n);

const inList = (codes: string[]) => "(" + codes.map(c => '"' + c.replace(/"/g, "") + '"').join(",") + ")";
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
    // short link to an order's logo file: ?logo=<folder>/<n> → fresh signed link (the order notes stay readable)
    const lg = new URL(req.url).searchParams.get("logo");
    if (lg) {
      const m = /^(\d{4}-\d{2}-\d{2}-[0-9a-f]{8})\/(\d{1,2})$/.exec(lg);
      if (!m) return json({ error: "not found" }, 404);
      const ls = await fetch(`${SB_URL}/storage/v1/object/list/photos`, { method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ prefix: `orders/${m[1]}/`, limit: 20 }) });
      const f = ls.ok ? (await ls.json()).find((x: any) => String(x.name).startsWith(m[2] + "-")) : null;
      if (!f) return json({ error: "not found" }, 404);
      const sg = await fetch(`${SB_URL}/storage/v1/object/sign/photos/orders/${m[1]}/${f.name}`, { method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }) });
      const s = sg.ok ? await sg.json() : null;
      if (!s || !s.signedURL) return json({ error: "not found" }, 404);
      return new Response(null, { status: 302, headers: { ...CORS, Location: `${SB_URL}/storage/v1${s.signedURL}` } });
    }
    // an order that is in a cart: the page reopens it for editing (?order=<ref>)
    const ref = new URL(req.url).searchParams.get("order");
    if (ref) {
      if (!/^[0-9a-f]{10}$/.test(ref)) return json({ error: "not found" }, 404);
      const [o] = await rest(`cart_orders?ref=eq.${ref}&select=state,files`);
      return o ? json(o) : json({ error: "not found" }, 404);
    }
    // "Send to my cart": the site fetches the staff cart lines once (?cart=<ref>, valid 1 day)
    const cref = new URL(req.url).searchParams.get("cart");
    if (cref) {
      if (!/^[0-9a-f]{16}$/.test(cref)) return json({ error: "not found" }, 404);
      const [o] = await rest(`cart_orders?ref=eq.${cref}&select=state,created_at`);
      if (!o || !o.state || o.state.kind !== "staff") return json({ error: "not found" }, 404);
      if (o.state.used) return json({ error: "These items were already added to a cart. Send them again from the calculator." }, 410);
      if (Date.now() - new Date(o.created_at).getTime() > 24 * 3600 * 1000) return json({ error: "This link expired. Send the items again from the calculator." }, 410);
      await rest(`cart_orders?ref=eq.${cref}`, { method: "PATCH", body: JSON.stringify({ state: { ...o.state, used: true } }) });
      return json({ items: o.state.items, attributes: o.state.attributes });
    }
    // keep the hidden products ready (pg_cron calls this every 10 min): rebuilds the styles whose colors/photos changed, a few per call
    if (new URL(req.url).searchParams.get("sync")) {
      const t0 = Date.now(), done: string[] = [];
      const codes: string[] = (await rest(`site_products?show=eq.true&select=key`)).map((r: any) => r.key);
      const prods = codes.length ? await rest(`apparel_products?code=in.(${codes.map(c => '"' + c.replace(/"/g, "") + '"').join(",")})&select=code,data`) : [];
      for (const code of codes) {
        if (Date.now() - t0 > 60000 || done.length >= 3) break;
        const p = prods.find((x: any) => x.code === code); if (!p) continue;
        const t = Date.now();
        try { await ensureStyle(code, cleanName(p.data && p.data.name), []); if (Date.now() - t > 1500) done.push(code); }
        catch (e) { console.log("sync", code, String((e as Error).message || e)); }
      }
      try { await ensureSetup(); } catch (e) { console.log("sync setup", String((e as Error).message || e)); }
      let reviews = 0; try { reviews = await syncReviews(); } catch (e) { console.log("sync reviews", String((e as Error).message || e)); }
      return json({ ok: true, rebuilt: done, reviews });
    }
    // health check: are the Shopify credentials working? (shows only the store name)
    try { const d = await gql("{ shop { name } }"); return json({ ok: true, shop: d.shop.name }); }
    catch (e) { return json({ ok: false, error: String((e as Error).message || e) }, 500); }
  }
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  if (body && body.mode === "product") { try { return await printProduct(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  if (body && body.mode === "tocart") { try { return await staffCart(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  if (body && body.mode === "siteproducts") { try { return await siteProducts(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  if (body && body.mode === "printdraft") { try { return await printDraft(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  if (body && body.mode === "proof") { try { return await proofOrder(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  if (body && body.mode === "quote") { try { return await quoteDraft(req, body); } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); } }
  const order = body && body.order, d = (body && body.details) || {};
  if (!order || !Array.isArray(order.items) || !order.items.length || order.items.length > 50) return json({ error: "items required" }, 400);
  if (order.method && !["silk", "dtf", "emb", "blank"].includes(order.method)) return json({ error: "unknown method" }, 400);
  try {
    // 1. price again on the server
    const total = order.items.reduce((s: number, it: any) => s + (+it?.qty?.std || 0) + (+it?.qty?.x2 || 0) + (+it?.qty?.x3 || 0), 0);
    const method = order.method || P.chooseMethod({ deco: order.deco, logoType: order.logoType, colors: order.colors, mixedShades: !!order.mixedShades, total });
    const pricedItems = await markDark(order.items);
    const q = P.quoteOrder({ ...order, items: pricedItems, method, dtfSrc: undefined }, { [method]: await products(method) });
    if (q.errors.length) return json({ error: "pricing", detail: q.errors }, 400);

    // 2. logo files
    const folder = new Date().toISOString().slice(0, 10) + "-" + crypto.randomUUID().slice(0, 8);
    const files = [];
    for (const [i, f] of (Array.isArray(body.files) ? body.files.slice(0, 6) : []).entries()) { const s = await saveFile(folder, f, i); if (s) files.push(s); }
    // editing an order from the cart: files already uploaded are kept (only our own short links are accepted)
    if (Array.isArray(body.keep)) for (const k of body.keep.slice(0, 6)) {
      if (k && typeof k.url === "string" && k.url.startsWith(`${SB_URL}/functions/v1/apparel-checkout?logo=`) && !files.some((f: any) => f.role === k.role))
        files.push({ role: clip(k.role, 40), name: clip(k.name, 120), url: k.url, long: "" });
    }

    // 3. draft order
    const sizesOf = (code: string, color: string, size: string) => {
      const it = (d.items || []).find((x: any) => x && x.code === code && x.color === color);
      if (!it || !it.sizes) return "";
      const pick = Object.entries(it.sizes).filter(([k, v]) => +(v as number) > 0 && (size === "std" ? !/^(2XL|3XL|4XL|5XL)$/.test(k) : size === "x2" ? k === "2XL" : /^(3XL|4XL|5XL)$/.test(k)));
      return pick.map(([k, v]) => k + " × " + v).join(", ");
    };
    const NAMES: Record<string, string> = { silk: "Silk Screen", dtf: "DTF print", emb: "Embroidery", blank: "Blank (no logo)" };
    // what the customer (and the supplier order) needs to see under each shirt
    const lineProps = (l: any, sz: string) => [
      ["Sizes", sz || SIZE_LABEL[l.size] || ""],
      ["Decoration", NAMES[method]],
      ["Logo", clip(d.placement, 120)],
      ...((d.colorNotes && Array.isArray(d.colorNotes[l.color])) ? d.colorNotes[l.color].slice(0, 2).filter((x: any) => Array.isArray(x) && x[0] && x[1]).map((x: any) => [clip(x[0], 30), clip(x[1], 120)]) : []),
      ...(Array.isArray(d.lineNotes) ? d.lineNotes.slice(0, 3).filter((x: any) => Array.isArray(x) && x[0] && x[1]).map((x: any) => [clip(x[0], 30), clip(x[1], 120)]) : []),
      ["Price per piece", "$" + money(l.unit) + (l.regular ? " (sale, regular $" + money(l.regular) + ")" : "")],
    ].filter(([, v]) => v).map(([key, value]) => ({ key, value }));
    // ── cart: one variant per color + price on the hidden product, the page adds them with /cart/add.js ──
    if (body.mode === "cart") try {
      const ref = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
      const sts: Record<string, any> = {};
      for (const code of [...new Set(q.lines.map((l: any) => l.code))] as string[]) {
        const ls = q.lines.filter((l: any) => l.code === code);
        sts[code] = await ensureStyle(code, cleanName(ls[0].name), [...new Set(ls.map((l: any) => l.color).filter(Boolean))] as string[]);
      }
      const setup = q.setup > 0 || q.design > 0 ? await ensureSetup() : null;
      // not on the Online Store yet (missing app permission): the page falls back to the direct checkout
      if (Object.values(sts).some((st: any) => !st.published) || (setup && !setup.published)) return json({ fallback: true, reason: "not published" });
      const num = (gid: string) => +String(gid).split("/").pop()!;
      const items: any[] = [];
      for (const l of q.lines) {
        // on sale: its own variant ("$11.00 each · was $15.00") with the regular price as compare-at
        const vid = l.regular ? await priceVariant(sts[l.code], l.code, l.color, l.unit, "$" + money(l.unit) + " each · was $" + money(l.regular), "Color", {}, l.regular)
          : await priceVariant(sts[l.code], l.code, l.color, l.unit, "$" + money(l.unit) + " each");
        const props: Record<string, string> = {};
        for (const p of lineProps(l, sizesOf(l.code, l.color, l.size))) if (p.key !== "Price per piece") props[p.key as string] = p.value as string;
        props._ww = ref;
        items.push({ id: num(vid), quantity: l.q, properties: props });
      }
      if (setup && q.design > 0) {
        const vid = await priceVariant(setup, "SETUP", "", q.design, "Custom Logo Design · $" + money(q.design), "Type", { requiresShipping: false });
        items.push({ id: num(vid), quantity: 1, properties: { _ww: ref, _fee: "1" } });
      }
      if (setup && q.setup > 0) {
        const label = (method === "emb" ? "Digitizing" : "Screen setup") + " · $" + money(q.setup);
        const vid = await priceVariant(setup, "SETUP", "", q.setup, label, "Type", { requiresShipping: false });
        items.push({ id: num(vid), quantity: 1, properties: { _ww: ref, _fee: "1" } });
      }
      const info = [
        "Method: " + NAMES[method], "Placement: " + clip(d.placement, 200), "Logo: " + clip(d.logo, 300),
        "Reorder: " + (order.reorder ? "Yes" + (order.reorderNo ? " — previous order " + clip(order.reorderNo, 40) : "") : "No"),
        ...(d.notes ? ["Notes: " + clip(d.notes, 1000)] : []),
        ...(files.length ? files.map((f: any) => `Logo file (${f.role}): ${f.url}`) : method === "blank" ? [] : ["No logo file attached — ask the customer for it."]),
      ].join("\n");
      await rest(`cart_orders`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ ref, state: body.state && typeof body.state === "object" ? body.state : null, files: files.map((f: any) => ({ role: f.role, name: f.name, url: f.url })), total: q.total$ }) });
      return json({ ok: true, ref, items, attributes: { ["Custom shirts " + ref]: info }, total: q.total$ });
    } catch (e) {
      // anything wrong on the cart side: the page falls back to the direct checkout
      console.log("cart failed", String((e as Error).message || e));
      return json({ fallback: true, reason: String((e as Error).message || e).slice(0, 200) });
    }
    // hidden products for the photos (best effort)
    const vmap: Record<string, Record<string, string>> = {};
    for (const code of [...new Set(q.lines.map((l: any) => l.code))] as string[]) {
      const ls = q.lines.filter((l: any) => l.code === code);
      try { vmap[code] = (await ensureStyle(code, cleanName(ls[0].name), [...new Set(ls.map((l: any) => l.color).filter(Boolean))] as string[])).variants; }
      catch (e) { console.log("no photo product for", code, String((e as Error).message || e)); }
    }
    const lineItems: any[] = q.lines.map((l: any) => {
      const sz = sizesOf(l.code, l.color, l.size), vid = vmap[l.code] && vmap[l.code][l.color];
      if (vid) return {
        variantId: vid, quantity: l.q,
        priceOverride: { amount: money(l.unit), currencyCode: "USD" },
        customAttributes: lineProps(l, sz),
      };
      return {
        title: `${cleanName(l.name)} — ${l.color || ""}${SIZE_LABEL[l.size] ? " (" + SIZE_LABEL[l.size] + ")" : ""} · ${NAMES[method]}`,
        sku: l.code, quantity: l.q, requiresShipping: true, taxable: true,
        originalUnitPriceWithCurrency: { amount: money(l.unit), currencyCode: "USD" },
        customAttributes: lineProps(l, sz),
      };
    });
    if (q.design > 0) lineItems.push({
      title: "Custom Logo Design (one-time)", quantity: 1, requiresShipping: false, taxable: true,
      originalUnitPriceWithCurrency: { amount: money(q.design), currencyCode: "USD" },
    });
    if (q.setup > 0) lineItems.push({
      title: (method === "emb" ? "Digitizing" : "Screen setup") + " (one-time)", quantity: 1, requiresShipping: false, taxable: true,
      originalUnitPriceWithCurrency: { amount: money(q.setup), currencyCode: "USD" },
    });
    const attrs: [string, string][] = [
      ["Method", NAMES[method]],
      ["Logo placement", clip(d.placement, 200)],
      ["Logo", clip(d.logo, 300)],
      ["Reorder", order.reorder ? "Yes" + (order.reorderNo ? " — previous order " + clip(order.reorderNo, 40) : "") : "No"],
      ["Notes", clip(d.notes, 1000)],
      ...files.map(f => [`Logo file (${f.role})`, f.url] as [string, string]),
    ];
    // short note (details are under Additional details): the logo files to download
    const note = files.length ? files.map(f => `Logo (${f.role}): ${f.name}\n${f.url}`).join("\n") : method === "blank" ? "Blank garments: no logo." : "No logo file attached — ask the customer for it.";
    const res = await gql(`mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id name invoiceUrl totalPriceSet { shopMoney { amount } } } userErrors { field message } } }`, {
      input: {
        lineItems, note, tags: ["workwear-site", NAMES[method]],
        customAttributes: attrs.filter(([, v]) => v).map(([key, value]) => ({ key, value })),
        shippingLine: { title: "Free shipping", priceWithCurrency: { amount: "0.00", currencyCode: "USD" } },
      },
    });
    const r = res.draftOrderCreate;
    if (r.userErrors && r.userErrors.length) return json({ error: "shopify", detail: r.userErrors }, 400);
    return json({ ok: true, name: r.draftOrder.name, invoiceUrl: r.draftOrder.invoiceUrl, total: q.total$ });
  } catch (e) {
    return json({ error: "checkout failed", detail: String((e as Error).message || e) }, 500);
  }
});
