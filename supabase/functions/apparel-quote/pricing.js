/* TBDezign apparel pricing — the ONE place the price formulas live.
 * Used by: Apparel Quotes (calculator), the workwear order page on tbdezign.com, and the quote agent.
 * Change a formula or a rate here and every place that prices apparel changes with it.
 * After any change: run the price tests (same orders, same prices) before publishing.
 */
(function (root) {
  "use strict";
  const ceil10 = n => Math.ceil(n * 10) / 10;    // Silk Screen + Embroidery: round UP to $0.10
  const round10 = n => Math.round(n * 10) / 10;  // DTF Vendor 1 + Vendor 2: round to the NEAREST $0.10

  // Rates and fixed amounts. (Later these can be edited from the database without touching code.)
  const CONFIG = {
    freeShipMin: 200,
    // Client shipping (one delivery to the client), by the order's total pieces: [from qty, amount]. Split over the pieces.
    // Used by every method (Silk, DTF, Embroidery, Blank) unless a fixed amount is passed (combined orders, typed amount).
    clientShip: [[1, 15], [16, 20], [37, 25], [73, 30]],   // blanks from one supplier at this amount or more ship free
    // Supplier shipping by supplier (key = supplierKey of the product's Vendor). Suppliers not listed use the method's default ($30).
    supplierShip: { shirtspace: 15, shirtsbargain: 20 },
    silk: {
      // Vendor rate table: each row = [minQty, {colors: rate per piece per spot}]
      rateTable: [
        [24,   {1: 0.90, 2: 1.10, 3: 1.30, 4: 1.50, 5: 1.70, 6: 1.90}],
        [144,  {1: 0.80, 2: 1.00, 3: 1.20, 4: 1.40, 5: 1.60, 6: 1.80}],
        [288,  {1: 0.70, 2: 0.90, 3: 1.10, 4: 1.30, 5: 1.50, 6: 1.70}],
        [432,  {1: 0.60, 2: 0.80, 3: 1.00, 4: 1.20, 5: 1.40, 6: 1.60}],
        [720,  {1: 0.50, 2: 0.70, 3: 0.90, 4: 1.10, 5: 1.30, 6: 1.50}],
        [1008, {1: 0.45, 2: 0.60, 3: 0.80, 4: 1.00, 5: 1.20, 6: 1.40}],
        [2501, {1: 0.35, 2: 0.50, 3: 0.70, 4: 0.90, 5: 1.10, 6: 1.30}],
        [5000, {1: 0.30, 2: 0.40, 3: 0.60, 4: 0.80, 5: 1.00, 6: 1.20}],
      ],
      mins:  { 1: 24, 2: 24, 3: 36, 4: 48, 5: 60, 6: 72 },  // vendor minimum per color count
      screen: 15, shipIn: 30, shipOut: null,   // shipOut null = client shipping table (CONFIG.clientShip)
      flash: 0.20,     // vendor: one flash per spot on dark shirts (underbase), per piece
      metallic: 0.15,  // vendor: metallic ink, per piece (not per spot)
      minPieces: 10, tiers: [10, 15, 20, 25], days: [7, 12],
    },
    dtf: {
      placements: {
        lc:         { vendorCost: 3.5,  retail: 8 },
        front:      { vendorCost: 7,    retail: 15 },
        back:       { vendorCost: 7,    retail: 15 },
        front_back: { vendorCost: 14,   retail: 30 },
        lc_fb:      { vendorCost: 10.5, retail: 20 },
      },
      extra: { small: { vendorCost: 3.5, retail: 8 }, large: { vendorCost: 7, retail: 15 } },  // small = up to 4x4 in
      shipIn: 30, shipOut: null,   // null = client shipping table
      minPieces: 4, tiers: [4, 8, 16, 32], days: [7, 12],
    },
    emb: {
      // Embroidery per piece per spot, by the order's total pieces:
      // [from qty, retail up to 9,000 stitches, retail per extra 1,000, vendor up to 7,000 stitches, vendor per extra 1,000]
      table: [[1, 7.90, 1.70, 3.95, 0.85], [25, 7.40, 1.50, 3.70, 0.75], [73, 6.90, 1.40, 3.45, 0.70], [145, 6.40, 1.30, 3.20, 0.65],
              [251, 5.90, 1.20, 2.95, 0.60], [500, 5.40, 1.10, 2.70, 0.55], [1000, 3.70, 0.60, 1.85, 0.30]],
      stitchesIncluded: 9000, vendorStitchesIncluded: 7000,
      digCost: 5, digRetail: 20, suppShip: 30, clientShip: null,   // null = client shipping table
      minPieces: 6, tiers: [6, 12, 24, 48], days: [7, 10],
    },
    // DTF made in-house (own heat press, since Nov 2026). Same formula as DTF Vendor 1, own rates.
    // The website and the agent price DTF in-house (siteDtf below); the calculator can still pick Vendor 1.
    // vendorCost = our cost per piece: transfer on a 22" gang sheet (~$0.151 per inch + 10% waste) + pressing (~2 min) + supplies.
    dtfHouse: {
      // size = the biggest print for that spot, in inches (shown in the calculator and the quote)
      placements: {
        lc:         { vendorCost: 1.55, retail: 5,  size: '4×4"' },
        mfront:     { vendorCost: 2.22, retail: 5,  size: '10×10"' },
        mback:      { vendorCost: 2.22, retail: 5,  size: '10×10"' },
        m_fb:       { vendorCost: 4.45, retail: 10,  size: '10×10"' },
        front:      { vendorCost: 3.95, retail: 10, size: '15×15"' },
        back:       { vendorCost: 3.95, retail: 10, size: '15×15"' },
        front_back: { vendorCost: 7.9,  retail: 19, size: '15×15"' },
        lc_fb:      { vendorCost: 5.5,  retail: 14, size: '4×4" + 15×15"' },
        lc_mb:      { vendorCost: 3.77, retail: 10, size: '4×4" + 10×10"' },
      },
      extra: { small: { vendorCost: 1.55, retail: 5, size: '4×4"' }, medium: { vendorCost: 2.22, retail: 5, size: '10×10"' }, large: { vendorCost: 3.95, retail: 10, size: '15×15"' } },
      sheetShip: 17,      // shipping of the gang sheet order, split across the order's pieces
      sheetMinQty: 10,    // small orders share a sheet with other orders: split over at least 10 pieces
      minProfit: 30,      // every in-house order makes at least this much: small orders get the difference spread over their pieces
    },
    logoDesign: 150,    // Custom Logo Design added to a workwear order ("I don't have a logo" → "Create a logo for me"): one-time, no shipping
    siteDtf: "house",   // DTF production used by quoteOrder (website + agent): "house" = own heat press, "v1" = Vendor 1
    v2: { blindShip: 10, shipping: 16, shipThreshold: 59, tiers: [2, 4, 8, 16] },
    // Blank: the garment only, no decoration. Blank retail (cost ÷ divisor, or the fixed retail price) + supplier shipping
    // ÷ pieces + client shipping ÷ pieces. Client shipping by the order's total pieces: [from qty, amount].
    blank: {
      shipIn: 30,
      minPieces: 4, tiers: [4, 8, 16, 32], days: [3, 7],
    },
    // Pants: logo spots and their size (small = up to 4×4 in, large = bigger). Silk Screen counts each one as a spot,
    // DTF prices each by its size, Embroidery counts each as a spot.
    pantsSpots: { thigh: "small", pocket: "small", leg: "large" },
  };

  // Dark shirt = needs a flash (white underbase) for silk screen. Anything but white and light tones.
  function hexLum(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim()); if (!m) return null; const n = parseInt(m[1], 16); return (n >> 16) * .299 + ((n >> 8) & 255) * .587 + (n & 255) * .114; }
  const LIGHT_WORDS = /\b(white|natural|cream|ivory|ash|silver|sand|khaki|tan|beige|oatmeal|light|pale|baby|pink|lemon|yellow|daisy|butter|banana|safety green|safety yellow|neon yellow|sport gr[ae]y|heather gr[ae]y|athletic heather|ice|mint|sky|carolina|powder|cloud|bone|stone|vanilla|peach)\b/i;
  function isDark(hex, name) { const l = hexLum(hex); if (l != null) return l < 150; return name ? !LIGHT_WORDS.test(String(name)) : true; }

  // ── Silk Screen: blank ÷ divisor + supplier shipping, print = vendor rate × spots × 2 (vendor minimum absorbed) + client shipping
  // Rate is looked up from the vendor's tiered table by effective quantity and color count.
  function silkRate(colors, qty, cfg) {
    const table = (cfg || CONFIG).silk.rateTable;
    let rate = table[0][1][colors];  // fallback to first tier
    for (const row of table) { if (qty >= row[0]) rate = row[1][colors]; else break; }
    return rate;
  }
  // a.dark: dark shirt → one flash per spot; a.metallic: metallic ink, once per piece. Both are vendor costs (×2 like the rate, minimum absorbed).
  function silk(a, cfg) {
    const S = (cfg || CONFIG).silk;
    const tq = a.tq, shipQty = a.shipQty || tq, shipIn = a.shipIn == null ? S.shipIn : a.shipIn;
    const minQ = S.mins[a.colors], totalSpots = a.spots;
    const effectiveQty = tq < minQ ? minQ : tq;         // below minimum → vendor charges for minQ
    const rate = silkRate(a.colors, effectiveQty, cfg);
    const flash = a.dark ? (S.flash || 0) : 0, metallic = a.metallic ? (S.metallic || 0) : 0;
    const vendorPiece = (rate + flash) * totalSpots + metallic;
    const divisor = a.blankCost < 3 ? 0.50 : 0.55;
    const fixed = +a.retail > 0;   // fixed retail price for the blank (expensive styles), instead of cost ÷ divisor
    const blankRetail = ceil10((fixed ? +a.retail : a.blankCost / divisor) + shipIn / shipQty);
    const printCostVendor = tq < minQ ? (vendorPiece * minQ) / tq : vendorPiece;
    const shipOut = S.shipOut != null ? S.shipOut : clientShipFor(tq, cfg);
    const printAddon = ceil10(printCostVendor * 2 + shipOut / tq);
    const perPiece = blankRetail + printAddon;
    const unitCost = a.blankCost + shipIn / shipQty + printCostVendor + shipOut / tq;
    return { perPiece, unitCost, divisor, shipQty, shipIn, shipOut, blankRetail, printAddon, rate, flash, metallic, fixed };
  }
  // ── Blank (no decoration): blank retail + supplier shipping ÷ that supplier's pieces + client shipping ÷ pieces
  function clientShipFor(tq, cfg) { const T = (cfg || CONFIG).clientShip || CONFIG.clientShip; let a = T[0][1]; T.forEach(r => { if (tq >= r[0]) a = r[1]; }); return a; }
  const blankClientShip = clientShipFor;
  function blank(a, cfg) {
    const B = (cfg || CONFIG).blank;
    const tq = a.tq, shipQty = a.shipQty || tq, shipIn = a.shipIn == null ? B.shipIn : a.shipIn;
    const shipOut = a.clientShip == null ? blankClientShip(tq, cfg) : a.clientShip;
    const divisor = a.blankCost < 3 ? 0.50 : 0.55;
    const fixed = +a.retail > 0;
    const perPiece = ceil10((fixed ? +a.retail : a.blankCost / divisor) + shipIn / shipQty + shipOut / tq);
    const unitCost = a.blankCost + shipIn / shipQty + shipOut / tq;
    return { perPiece, unitCost, divisor, shipQty, shipIn, shipOut, fixed };
  }
  // Pants spots chosen → list of spot sizes ("small" | "large"). pp = { thigh: ""|"l"|"r", pockets: 0|1|2, pocketSide, leg: ""|"l"|"r" }
  function pantsSpotList(pp, cfg) {
    const Z = (cfg || CONFIG).pantsSpots, o = pp || {}, out = [];
    if (o.thigh) out.push(Z.thigh);
    for (let i = 0; i < Math.max(0, Math.min(2, +o.pockets || 0)); i++) out.push(Z.pocket);
    if (o.leg) out.push(Z.leg);
    return out;
  }
  function silkSetup(colors, spots, cfg) { return colors * spots * (cfg || CONFIG).silk.screen; }

  // ── DTF Vendor 1: blank ÷ divisor + supplier shipping + placement retail + extra spots + client shipping
  // (In-house: same formula with CONFIG.dtfHouse rates, see houseCfg, + the gang sheet shipping.)
  // a.pl = { vendorCost, retail }; a.extras = list of extra spot sizes ("small" | "large")
  function dtf(a, cfg) {
    const D = (cfg || CONFIG).dtf;
    const tq = a.tq, shipQty = a.shipQty || tq, shipIn = a.shipIn == null ? D.shipIn : a.shipIn;
    const extras = a.extras || [];
    const exRetail = extras.reduce((s, z) => s + D.extra[z || "small"].retail, 0);
    const exCost = extras.reduce((s, z) => s + D.extra[z || "small"].vendorCost, 0);
    const divisor = a.cost < 3 ? 0.5 : 0.55;
    const fixed = +a.retail > 0;
    const blankRetail = (fixed ? +a.retail : a.cost / divisor) + shipIn / shipQty;
    const sheet = (D.sheetShip || 0) / Math.max(tq, D.sheetMinQty || 1);
    const shipOut = D.shipOut != null ? D.shipOut : clientShipFor(tq, cfg);
    const printAddon = a.pl.retail + exRetail + shipOut / tq + sheet;
    const totalRetail = round10(blankRetail + printAddon);
    const totalCost = a.cost + a.pl.vendorCost + exCost + shipIn / shipQty + shipOut / tq + sheet;
    return { perPiece: totalRetail, unitCost: totalCost, divisor, shipQty, shipIn, shipOut, fixed };
  }

  // ── Embroidery: blank × 2 (÷ 0.55 when the blank costs $10+) + table price per spot (by order qty) + stitches over 9,000 on the main logo + shipping
  // Extra stitches are rounded UP to the next 1,000 (11,200 stitches = 3 × 1,000 extra). Unknown stitch count = up to 9,000.
  function embBlank(cost) { return cost >= 10 ? cost / 0.55 : cost * 2; }
  function embDeco(tq, stitches, cfg) {
    const E = (cfg || CONFIG).emb; let row = E.table[0];
    E.table.forEach(r => { if (tq >= r[0]) row = r; });
    const st = +stitches || 0, extraK = Math.max(0, Math.ceil((st - E.stitchesIncluded) / 1000));
    const vExtraK = Math.max(0, Math.ceil((st - E.vendorStitchesIncluded) / 1000));   // the vendor charges from 7,000
    return { base: row[1], per1k: row[2], extraK, main: Math.round((row[1] + extraK * row[2]) * 100) / 100,
      costBase: row[3], costMain: Math.round((row[3] + vExtraK * row[4]) * 100) / 100 };
  }
  function emb(a, cfg) {
    const E = (cfg || CONFIG).emb;
    const spots = 1 + (a.extra || 0), d = embDeco(a.tq, a.stitches, cfg);
    const deco = d.main + d.base * (spots - 1), decoCost = d.costMain + d.costBase * (spots - 1);
    const suppShip = a.suppShip == null ? E.suppShip : a.suppShip, clientShip = a.clientShip != null ? a.clientShip : E.clientShip != null ? E.clientShip : clientShipFor(a.tq, cfg);
    const ship = (suppShip + clientShip) / a.tq;
    const fixed = +a.retail > 0;
    const rp = ceil10((fixed ? +a.retail : embBlank(a.blank)) + deco + ship);
    const cp = a.blank + decoCost + ship;
    return { perPiece: rp, unitCost: cp, deco, fixed, clientShip };
  }

  // config for DTF made in-house: the DTF block with the in-house rates on top
  function houseCfg(cfg) { const C = cfg || CONFIG; return { ...C, dtf: { ...C.dtf, ...C.dtfHouse } }; }

  // ── DTF / Embroidery Vendor 2 (tier price from the vendor; fees split across pieces)
  function v2Tier(qty, cfg) { const T = (cfg || CONFIG).v2.tiers; for (let i = T.length - 1; i >= 0; i--) if (qty >= T[i]) return T[i]; return T[0]; }
  function v2Fees(vendorSub, protection, cfg) { const V = (cfg || CONFIG).v2; const ship = vendorSub < V.shipThreshold ? V.shipping : 0; return { ship, fees: ship + V.blindShip + (parseFloat(protection) || 0) }; }
  function v2Base(vp) { return vp >= 20 ? vp / 0.55 : vp * 2; }
  function v2Price(vp, feesPerUnit) { return round10(v2Base(vp) + feesPerUnit); }

  // ── Which method fits the order (Thamires's rule)
  // embroidered → Embroidery; printed + solid colors (≤3) + 10+ pieces → Silk Screen; anything else printed → DTF.
  // Silk Screen can't mix light and dark shirts in one order (mixedShades) → DTF.
  function chooseMethod(o, cfg) {
    const C = cfg || CONFIG;
    if (o.deco === "none") return "blank";
    if (o.deco === "emb") return "emb";
    if (o.logoType === "solid" && (o.colors || 1) <= 3 && o.total >= C.silk.minPieces && !o.mixedShades) return "silk";
    return "dtf";
  }

  // ── Whole order, as the website and the agent send it ──
  // reorder: same artwork as a previous order → no screens / digitizing charged (only charged again if the artwork changes).
  // newLogos (embroidery): how many extra spots use a different logo; each one adds digitizing. Left out = every extra spot is digitized.
  // order = { method?, deco, logoType, colors, metallic?, mixedShades?, reorder?, newLogos?, placement: lc|lcb|ff|bk|fb|other, otherSpots: ["small"|"large",…], sleeves: 0|1|2,
  //           items: [{ code, color, dark?, qty: { std, x2, x3 } }] }   dark: shirt needs a flash in silk screen (unknown = dark)
  // products = { silk: {CODE: product}, dtf: {...}, emb: {...} } (from the database)
  const SITE_PLACE = {
    lc:  { sides: 1, dtf: "lc" },
    lcb: { sides: 2, dtf: "lc_fb" },
    ff:  { sides: 1, dtf: "front" },
    bk:  { sides: 1, dtf: "back" },
    fb:  { sides: 2, dtf: "front_back" },
  };
  const DEFAULT_SUPPLIER = "ss";  // S&S Activewear: same default as the calculator when a product has no Vendor
  // "S&S", "S&S Activewear", "SS Activewear" → one supplier; "SanMar", "Sanmar " → one supplier
  function supplierKey(v) { const k = String(v || "").toLowerCase().replace(/[^a-z0-9]/g, ""); return /^ss/.test(k) ? "ss" : /^sanmar/.test(k) ? "sanmar" : k; }
  // supplier shipping for one supplier's order: its own amount (CONFIG.supplierShip) or the method's default
  function supplierShip(key, def, cfg) { const t = (cfg || CONFIG).supplierShip || {}; return key && t[key] != null ? +t[key] : def; }
  const CAP_WORDS = /\b(cap|caps|bon[eé]s?|hat|hats|snapback|trucker|visor|beanie)\b/i;
  const SIZE_FIELDS = { silk: { std: "costStd", x2: "cost2xl", x3: "cost3xl" }, emb: { std: "cStd", x2: "c2xl", x3: "c3xl" }, blank: { std: "costStd", x2: "cost2xl", x3: "cost3xl" } };
  // ── Sale: the blank is on sale at the supplier. p.sale = { std: sale XS–XL cost, until?: "YYYY-MM-DD" (last day of the sale) }.
  // The sale cost replaces the regular XS–XL cost (2XL/3XL keep their difference) while the date hasn't passed (Florida time).
  // The regular price is still worked out, so the website can show it crossed out next to the sale price.
  function todayNY() { try { return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function regStd(method, p) { return method === "dtf" ? +p.cost || 0 : SIZE_FIELDS[method] ? +p[SIZE_FIELDS[method].std] || 0 : 0; }
  function saleCost(method, p, today) {
    const s = p && p.sale; if (!s || !(+s.std > 0) || !(method === "dtf" || SIZE_FIELDS[method])) return 0;
    if (s.until && String(today || todayNY()) > String(s.until)) return 0;
    return +s.std < regStd(method, p) ? +s.std : 0;
  }
  // regular = true: the price without the sale
  function blankCost(method, p, size, regular) {
    const reg = method === "dtf" ? (p.cost || 0) + ((p.sizeUp || {})[size] || 0) : (p[SIZE_FIELDS[method][size || "std"]] || p[SIZE_FIELDS[method].std] || 0);
    const s = regular ? 0 : saleCost(method, p);
    return s ? Math.round((reg - regStd(method, p) + s) * 100) / 100 : reg;
  }
  // ── Fixed retail price (optional, for the more expensive styles): p.retail = { std, x2?, x3? } replaces the blank's
  // markup (cost ÷ divisor / × 2). Supplier + client shipping and the decoration still go on top. A supplier sale
  // doesn't change it (only the cost/profit). Empty 2XL / 3XL = the XS–XL price + the cost difference marked up as usual.
  function fixedRetail(method, p, size) {
    const r = p && p.retail; if (!r || !(+r.std > 0)) return 0;
    const z = size || "std"; if (z === "std" || (method === "dtf" && !p.sizeUp)) return +r.std;
    if (+r[z] > 0) return +r[z];
    const diff = blankCost(method, p, z, true) - blankCost(method, p, "std", true); if (!(diff > 0)) return +r.std;
    const mk = method === "emb" ? (blankCost(method, p, z, true) >= 10 ? 1 / 0.55 : 2) : 1 / (blankCost(method, p, "std", true) < 3 ? 0.5 : 0.55);
    return Math.round((+r.std + diff * mk) * 100) / 100;
  }
  function quoteOrder(order, products, cfg) {
    const C0 = cfg || CONFIG, R = !!order._regular;
    const items = (order.items || []).map(it => ({ ...it, qty: { std: +((it.qty || {}).std) || 0, x2: +((it.qty || {}).x2) || 0, x3: +((it.qty || {}).x3) || 0 } }));
    const pcs = it => it.qty.std + it.qty.x2 + it.qty.x3;
    const total = items.reduce((s, it) => s + pcs(it), 0);
    const method = order.method || chooseMethod({ deco: order.deco, logoType: order.logoType, colors: order.colors, mixedShades: order.mixedShades, total }, C0);
    // DTF: in-house rates (own heat press) unless Vendor 1 is asked for (order.dtfSrc = "v1")
    const dtfSrc = method === "dtf" ? (order.dtfSrc || C0.siteDtf || "v1") : null;
    const C = dtfSrc === "house" ? houseCfg(C0) : C0;
    // Blank uses the Silk Screen catalog (same blank costs, 2XL / 3XL included)
    const cat = (products || {})[method] || (method === "blank" ? (products || {}).silk : null) || {};
    const missing = items.filter(it => !cat[String(it.code).toUpperCase()]).map(it => it.code);
    // Caps are priced differently in the calculator (side/back spots, no sleeves): not sold through this order flow yet.
    const caps = items.filter(it => { const p = cat[String(it.code).toUpperCase()]; return p && CAP_WORDS.test((p.name || "") + " " + (p.desc || "")); }).map(it => it.code);
    const out = { method, total, minPieces: C[method].minPieces, days: C[method].days, lines: [], subtotal: 0, setup: 0, setupLabel: "", total$: 0, cost: 0, errors: [] };
    if (missing.length) out.errors.push("unknown product: " + missing.join(", "));
    if (caps.length) out.errors.push("caps are quoted by hand: " + caps.join(", "));
    if (total < C[method].minPieces) out.errors.push("below minimum: " + C[method].minPieces + " pieces");
    if (!total || out.errors.length) return out;

    const sleeves = Math.max(0, Math.min(2, +order.sleeves || 0));
    // Pants (items with pants: true) use their own spots: thigh, cargo pocket(s), side of the leg. Shirts keep the placement above.
    const pantsList = pantsSpotList(order.pantsPlace, C0);
    if (items.some(it => it.pants) && method !== "blank" && !pantsList.length) out.errors.push("pants: pick at least one spot");
    if (out.errors.length) return out;
    const other = order.placement === "other";
    const otherSpots = other ? (order.otherSpots && order.otherSpots.length ? order.otherSpots.slice(0, 4) : ["small"]) : [];
    const place = other ? null : (SITE_PLACE[order.placement] || SITE_PLACE.lc);

    // Supplier shipping is free when the blanks from one supplier reach freeShipMin.
    // Styles from different suppliers (product Vendor) ship separately: each supplier's shipping is split over its own pieces
    // and waived on its own subtotal (Silk Screen + DTF; Embroidery ships as one order).
    const itemBlanks = it => { const p = cat[String(it.code).toUpperCase()]; return ["std", "x2", "x3"].reduce((a, z) => a + blankCost(method, p, z, R) * it.qty[z], 0); };
    const known = it => supplierKey(String(it.supplier || "").trim() || (cat[String(it.code).toUpperCase()] || {}).vendor);
    const split = method !== "emb" && new Set(items.map(known).filter(Boolean)).size > 1;
    const groupOf = it => split ? (known(it) || DEFAULT_SUPPLIER) : "all";
    const groups = {};
    items.forEach(it => { const g = groups[groupOf(it)] || (groups[groupOf(it)] = { qty: 0, blanks: 0, keys: new Set() }); g.qty += pcs(it); g.blanks += itemBlanks(it); g.keys.add(known(it) || DEFAULT_SUPPLIER); });
    // each group's supplier shipping: that supplier's own amount when the whole group comes from one supplier
    const gShip = (g, def) => g.blanks >= C.freeShipMin ? 0 : supplierShip(g.keys.size === 1 ? [...g.keys][0] : "", def, C);
    if (split) out.suppliers = Object.keys(groups).length;

    let spotsForSetup = 0, shirtSpots = 0, pantSpots = 0;
    items.forEach(it => {
      const p = cat[String(it.code).toUpperCase()], g = groups[groupOf(it)];
      ["std", "x2", "x3"].forEach(size => {
        const q = it.qty[size]; if (!q) return;
        let r;
        if (method === "blank") {
          r = blank({ blankCost: blankCost("blank", p, size, R), tq: total, shipQty: g.qty, shipIn: gShip(g, C.blank.shipIn), retail: fixedRetail("blank", p, size) }, C);
        } else if (method === "silk") {
          const spots = it.pants ? pantsList.length : (other ? otherSpots.length : place.sides) + sleeves;
          if (it.pants) pantSpots = spots; else shirtSpots = spots;
          spotsForSetup = shirtSpots + pantSpots;
          r = silk({ blankCost: blankCost("silk", p, size, R), tq: total, shipQty: g.qty, shipIn: gShip(g, C.silk.shipIn), colors: Math.max(1, Math.min(3, +order.colors || 1)), spots, dark: it.dark == null ? true : !!it.dark, metallic: !!order.metallic, retail: fixedRetail("silk", p, size) }, C);
        } else if (method === "dtf") {
          let pl, extras;
          if (it.pants) { pl = C.dtf.extra[pantsList[0]]; extras = pantsList.slice(1); }
          else if (other) { pl = C.dtf.extra[otherSpots[0] || "small"]; extras = otherSpots.slice(1); }
          else { pl = C.dtf.placements[place.dtf]; extras = []; }
          if (!it.pants) for (let i = 0; i < sleeves; i++) extras.push("small");
          r = dtf({ cost: blankCost("dtf", p, size, R), pl, tq: total, shipQty: g.qty, extras, shipIn: gShip(g, C.dtf.shipIn), retail: fixedRetail("dtf", p, size) }, C);
        } else {
          const extra = it.pants ? pantsList.length - 1 : (other ? otherSpots.length - 1 : 0) + sleeves;
          // Digitizing is per different logo: the same logo in more spots is digitized once (newLogos = extra spots with a different logo).
          const spotsHere = 1 + (order.newLogos != null ? Math.max(0, Math.min(+order.newLogos || 0, extra)) : extra);
          spotsForSetup = Math.max(spotsForSetup, spotsHere);   // shirts and pants together: the bigger count
          r = emb({ blank: blankCost("emb", p, size, R), tq: total, extra, stitches: order.stitches, suppShip: gShip(g, C.emb.suppShip), retail: fixedRetail("emb", p, size) }, C);
        }
        out.lines.push({ code: p.code, name: p.name, color: it.color || "", size, q, unit: Math.round(r.perPiece * 100) / 100, amount: Math.round(r.perPiece * q * 100) / 100 });
        out.subtotal += r.perPiece * q; out.cost += r.unitCost * q;
      });
    });
    // In-house DTF: an order that makes less than the minimum profit gets the difference spread over its pieces (rounded up to $0.10).
    if (method === "dtf" && C.dtf.minProfit) {
      const prof = out.subtotal - out.cost;
      const up = prof >= C.dtf.minProfit ? 0 : Math.ceil((C.dtf.minProfit - prof) / total * 10 - 1e-9) / 10;
      if (up > 0) {
        out.subtotal = 0;
        out.lines.forEach(l => { l.unit = Math.round((l.unit + up) * 100) / 100; l.amount = Math.round(l.unit * l.q * 100) / 100; out.subtotal += l.amount; });
      }
    }
    if (dtfSrc) out.dtfSrc = dtfSrc;
    if (order.logoDesign) out.design = C0.logoDesign;
    const newSpots = order.reorder ? 0 : spotsForSetup;
    if (method === "silk") { const colors = Math.max(1, Math.min(3, +order.colors || 1)); out.setup = silkSetup(colors, newSpots, C); out.setupLabel = "Screen setup"; }
    // Digitizing is charged separately (not on the website); pass chargeDigitizing: true to include it.
    if (method === "emb" && order.chargeDigitizing) { out.setup = newSpots * C.emb.digRetail; out.cost += newSpots * C.emb.digCost; out.setupLabel = "Digitizing"; }
    if (order.reorder) out.reorder = true;
    out.subtotal = Math.round(out.subtotal * 100) / 100;
    out.total$ = Math.round((out.subtotal + out.setup + (out.design || 0)) * 100) / 100;
    out.cost = Math.round(out.cost * 100) / 100;
    if (other && method !== "blank") out.note = "Other placement: confirm the price difference with the client.";
    // Styles on sale: the same order at the regular blank cost, so each line can show its regular price crossed out.
    if (!R && items.some(it => saleCost(method, cat[String(it.code).toUpperCase()]))) {
      const r = quoteOrder({ ...order, items: order.items, method, _regular: true }, products, cfg);
      if (r.lines.length === out.lines.length) {
        out.lines.forEach((l, i) => { if (r.lines[i].unit > l.unit + 0.005) l.regular = r.lines[i].unit; });
        if (r.subtotal > out.subtotal + 0.005) out.regularSubtotal = r.subtotal;
      }
    }
    return out;
  }

  // ── One shirt catalog for Silk Screen, DTF and Embroidery ──
  // Same blank whatever the decoration: a style saved in any of the three is sold in all three.
  // Fills the methods a code is missing from (cost fields converted); a method's own row always wins. Vendor 2 stays separate.
  const BLANK_METHODS = ["silk", "dtf", "emb"], COST_KEYS = ["cost", "costStd", "cost2xl", "cost3xl", "cStd", "c2xl", "c3xl"];
  function blankCostsOf(method, p) {
    if (method === "dtf") { const c = +p.cost || 0; return { std: c, x2: c, x3: c }; }
    const f = SIZE_FIELDS[method], s = +p[f.std] || 0;
    return { std: s, x2: +p[f.x2] || s, x3: +p[f.x3] || s };
  }
  function productAs(method, p, c) {
    const n = { ...p }; COST_KEYS.forEach(k => delete n[k]);
    if (method === "dtf") n.cost = c.std; else { const f = SIZE_FIELDS[method]; n[f.std] = c.std; n[f.x2] = c.x2; n[f.x3] = c.x3; }
    return n;
  }
  function unifyCatalog(cats) {
    const out = { ...(cats || {}) };
    BLANK_METHODS.forEach(m => { out[m] = { ...((cats || {})[m] || {}) }; });
    const codes = new Set(); BLANK_METHODS.forEach(m => Object.keys(out[m]).forEach(c => codes.add(c)));
    codes.forEach(code => {
      const src = ["silk", "emb", "dtf"].find(m => out[m][code]);   // Silk / Embroidery carry the 2XL / 3XL costs
      const p = out[src][code], c = blankCostsOf(src, p);
      BLANK_METHODS.forEach(m => { if (!out[m][code]) out[m][code] = productAs(m, p, c); });
    });
    return out;
  }

  // DTF rows carry one blank cost. For the website: add how much more the 2XL / 3XL blanks cost (from the same style in
  // Silk Screen or Embroidery), so DTF charges them too, like Apparel Quotes. Not saved: only for pricing an order.
  function dtfSizeUps(cats) {
    const dtf = {};
    Object.keys((cats || {}).dtf || {}).forEach(code => {
      const m = ["silk", "emb"].find(k => ((cats || {})[k] || {})[code]), p = cats.dtf[code]; if (!m) { dtf[code] = p; return; }
      const c = blankCostsOf(m, cats[m][code]), up = v => v > 0 && c.std > 0 ? Math.max(0, Math.round((v - c.std) * 100) / 100) : 0;
      dtf[code] = { ...p, sizeUp: { x2: up(c.x2), x3: up(c.x3) } };
    });
    return dtf;
  }

  // Website catalog: "from" price per method (25 pcs, 1-color left chest) and the extra per piece for 2XL / 3XL+.
  // prods = { silk?: product, dtf?: product, emb?: product } for one style.
  function stylePrices(code, prods, cfg) {
    const line = (m, qty) => { try { const q = quoteOrder({ method: m, colors: 1, placement: "lc", items: [{ code, qty }] }, { [m]: { [String(code).toUpperCase()]: prods[m] } }, cfg); return q.lines[0] || null; } catch (e) { return null; } };
    const one = (m, qty) => { const l = line(m, qty); return l ? l.unit : null; };
    const from = {}, fromReg = {};   // fromReg: the regular "from" price of a style on sale (shown crossed out)
    let until = null;
    ["silk", "dtf", "emb"].forEach(m => { if (!prods[m]) return; const l = line(m, { std: 25 }); from[m] = l ? l.unit : null;
      if (l && l.regular) { fromReg[m] = l.regular; if (prods[m].sale && prods[m].sale.until) until = prods[m].sale.until; } });
    const base = prods.silk ? "silk" : prods.dtf ? "dtf" : "emb", b = from[base];
    const up = { x2: 0, x3: 0 };
    if (b != null && base !== "dtf") { const u2 = one(base, { x2: 25 }), u3 = one(base, { x3: 25 }); up.x2 = u2 != null ? Math.max(0, Math.round((u2 - b) * 100) / 100) : 0; up.x3 = u3 != null ? Math.max(0, Math.round((u3 - b) * 100) / 100) : 0; }
    return Object.keys(fromReg).length ? { from, fromReg, saleUntil: until, up } : { from, up };
  }

  const api = { CONFIG, blank, blankClientShip, clientShipFor, pantsSpotList, isDark, hexLum, stylePrices, embDeco, embBlank, ceil10, round10, silk, silkRate, silkSetup, dtf, houseCfg, emb, v2Tier, v2Fees, v2Base, v2Price, chooseMethod, quoteOrder, blankCost, fixedRetail, saleCost, todayNY, supplierKey, supplierShip, unifyCatalog, dtfSizeUps, productAs, blankCostsOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.TBDPricing = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
