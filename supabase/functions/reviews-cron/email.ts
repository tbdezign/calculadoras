// Review request emails (same branded shell as the brand-brief emails).
const LOGO = "https://cdn.shopify.com/s/files/1/0730/9158/0092/files/logo-png.png?v=1773444846";
const NAVY = "#051024", GREEN = "#91bc4d", MUTED = "#7a95b0";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export type Item = { style: string; color?: string; method?: string; location?: string; qty?: number; image?: string };

function shell(inner: string, preheader: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f0f0f0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0f0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Poppins,'Helvetica Neue',Arial,sans-serif;color:${NAVY}">
<tr><td style="background:${NAVY};padding:20px 28px 18px"><img src="${LOGO}" width="140" alt="TBDezign Print" style="display:block;width:140px;height:auto;border:0">
<div style="height:3px;width:80px;margin-top:12px;border-radius:2px;background:${GREEN}"></div></td></tr>
${inner}
<tr><td style="background:${NAVY};color:${MUTED};font-size:12px;line-height:1.6;padding:16px 28px">TBDezign Print · <a href="https://tbdezign.com" style="color:${MUTED}">tbdezign.com</a> · <a href="mailto:info@tbdezign.com" style="color:${MUTED}">info@tbdezign.com</a> · (954) 871-4646</td></tr>
</table></td></tr></table></body></html>`;
}

function itemRows(items: Item[]) {
  return items.map((i) => `<tr><td style="padding:10px 0;border-top:1px solid #eef1f4">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${i.image ? `<td style="padding-right:14px"><img src="${esc(i.image)}" width="64" height="64" alt="" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:10px;background:#eef1f4"></td>` : ""}
<td style="font-size:14px;line-height:1.5"><b>${esc(i.style)}</b><br><span style="color:#4a5566">${[i.color, i.method && (i.method + (i.location ? " · " + i.location : "")), i.qty && i.qty + " pcs"].filter(Boolean).map(esc).join(" · ")}</span></td>
</tr></table></td></tr>`).join("");
}

const stars = (url: string) => [1, 2, 3, 4, 5].map((n) =>
  `<a href="${url}&r=${n}" style="text-decoration:none;font-size:34px;line-height:1;color:#e0a41c;padding:0 3px">★</a>`).join("");

export function requestEmail(first: string, orderName: string, items: Item[], url: string, reminder = false, flow = "workwear") {
  const ww = flow === "workwear";
  const hi = first ? `Hi ${esc(first)},` : "Hi there,";
  const lead = reminder
    ? "Just a quick reminder — we'd love to hear how your order turned out. It only takes a minute."
    : "Your order arrived a few days ago. How did it turn out? Your review helps other small businesses choose — and it helps us keep getting better.";
  const inner = `<tr><td style="padding:28px 28px 8px">
<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:2px;color:#2b7fa0">ORDER ${esc(orderName)}</p>
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;color:${NAVY}">How did it turn out?</h1>
<p style="margin:0 0 6px;font-size:15px;line-height:1.6">${hi}</p>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6">${lead}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows(items)}</table>
</td></tr>
<tr><td style="padding:10px 28px 0"><div style="background:#f4f6f8;border-radius:12px;padding:14px 16px;font-size:14px;line-height:1.6;color:${NAVY}">
<b>A few things that help other businesses:</b><br>${ww ? "What was it for? How was the fit and print quality? Would you reorder?" : "What was it for? How did the print quality and colors come out? Would you reorder?"}<br>
<span style="color:#3f5a14;font-weight:600">${ww ? "Add a photo of your team in their new uniforms!" : "Add a photo of your finished order!"}</span></div></td></tr>
<tr><td align="center" style="padding:18px 28px 6px"><p style="margin:0 0 6px;font-size:14px;color:#4a5566">Tap a star to start</p>${stars(url)}</td></tr>
<tr><td align="center" style="padding:16px 28px 30px"><a href="${url}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:999px">Write a review</a>
<p style="margin:14px 0 0;font-size:12px;color:#7a8594">Your review will show a <b>Verified purchase</b> badge.</p></td></tr>`;
  return {
    subject: reminder ? `Quick reminder: how did order ${orderName} turn out?` : `How did your order ${orderName} turn out?`,
    html: shell(inner, reminder ? "One minute to tell us how it went." : "Tell us how it went — it takes about a minute."),
  };
}
