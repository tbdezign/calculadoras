// Branded emails for the brand questionnaire (logo design / Starter Brand Kit).
// Table layout + inline styles so they look the same in Gmail, Outlook and phones.
export const LOGO = "https://cdn.shopify.com/s/files/1/0730/9158/0092/files/logo-png.png?v=1773444846"; // white wordmark, for the navy header
const NAVY = "#051024", TEAL = "#41a9cc", GREEN = "#91bc4d", MUTED = "#7a95b0";
const WA = "https://wa.me/19548714646";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const nl = (s: unknown) => esc(s).replace(/\n/g, "<br>");

function shell(inner: string, preheader: string, tag = "") {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f0f0f0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0f0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Poppins,'Helvetica Neue',Arial,sans-serif;font-weight:400;color:${NAVY}">
<tr><td style="background:${NAVY};padding:20px 28px 18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td><img src="${LOGO}" width="140" alt="TBDezign Print" style="display:block;width:140px;max-width:50%;height:auto;border:0"></td>
${tag ? `<td align="right"><span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:1px;color:${NAVY};background:${GREEN};border-radius:999px;padding:4px 10px">${esc(tag)}</span></td>` : ""}
</tr></table>
<div style="height:3px;width:80px;margin-top:12px;border-radius:2px;background:${GREEN}"></div>
</td></tr>
${inner}
<tr><td style="background:${NAVY};color:${MUTED};font-size:12px;line-height:1.6;padding:16px 28px">TBDezign Print · <a href="https://tbdezign.com" style="color:${MUTED}">tbdezign.com</a> · <a href="mailto:info@tbdezign.com" style="color:${MUTED}">info@tbdezign.com</a> · (954) 871-4646</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:999px">${esc(label)}</a>`;

export type Brief = {
  ref: string; product: "logo" | "kit"; lang: "en" | "pt" | "es";
  first?: string; last?: string; email?: string; phone?: string;
  name?: string; tagline?: string; about?: string; uses?: string[];
  words?: string[]; colors?: string[]; font?: string; refs?: string; notes?: string;
  card?: Record<string, string>; images?: { name: string; url: string }[];
};

const T = {
  en: {
    product: { logo: "Custom Logo Design", kit: "Starter Brand Kit" },
    gotSubj: (n: string) => `We got your logo brief${n ? ", " + n : ""}`,
    gotPre: "Here’s a copy of your answers.",
    gotTitle: (n: string) => `Thanks${n ? ", " + n : ""}. Your brand starts <span style="color:${GREEN};font-style:italic">right here.</span>`,
    gotBody: (p: string, kit: boolean) => `We received your brief for <b>${p}</b>. Once your order is paid, we start on your concepts: you’ll get 2–3 original ideas in 3–5 business days.${kit ? " After you approve your logo, we design your business cards to match." : ""}`,
    answers: "Your answers", change: "Want to change something? Just reply to this email or message us on WhatsApp.", wa: "WhatsApp us",
    laterSubj: "Finish your logo brief (about 3 minutes)",
    laterPre: "Pick up right where you left off.",
    laterTitle: (n: string) => `${n ? n + ", y" : "Y"}our brief is saved.`,
    laterBody: (p: string) => `You started your brief for <b>${p}</b>. Your answers are saved, so you can pick up right where you left off. It takes about 3 more minutes.`,
    laterBtn: "Finish my brief", laterNote: "The more you tell us, the closer the first concepts get to what you have in mind.",
    f: { name: "Name on the logo", about: "About the business", uses: "Where it goes", words: "Style", colors: "Colors", font: "Font", refs: "Logos you like", notes: "Notes", images: "Images", card: "Business card" },
    imgs: (n: number) => `${n} image${n === 1 ? "" : "s"} attached`,
  },
  pt: {
    product: { logo: "Criação de Logo", kit: "Starter Brand Kit" },
    gotSubj: (n: string) => `Recebemos seu briefing${n ? ", " + n : ""}`,
    gotPre: "Aqui está uma cópia das suas respostas.",
    gotTitle: (n: string) => `Valeu${n ? ", " + n : ""}! Sua marca começa <span style="color:${GREEN};font-style:italic">aqui.</span>`,
    gotBody: (p: string, kit: boolean) => `Recebemos seu briefing de <b>${p}</b>. Assim que o pagamento for confirmado, a gente começa: você recebe de 2 a 3 propostas de logo em 3 a 5 dias úteis.${kit ? " Depois que você aprovar o logo, criamos o seu cartão de visita combinando com ele." : ""}`,
    answers: "Suas respostas", change: "Quer mudar alguma coisa? É só responder este email ou chamar a gente no WhatsApp.", wa: "Chamar no WhatsApp",
    laterSubj: "Termine seu briefing (leva uns 3 minutinhos)",
    laterPre: "Continue de onde você parou.",
    laterTitle: (n: string) => `${n ? n + ", s" : "S"}eu briefing ficou salvo.`,
    laterBody: (p: string) => `Você começou o briefing de <b>${p}</b>. Suas respostas estão salvas, então é só continuar de onde parou. Falta pouco, uns 3 minutinhos.`,
    laterBtn: "Terminar meu briefing", laterNote: "Quanto mais você contar pra gente, mais as primeiras propostas chegam perto do que você imagina.",
    f: { name: "Nome no logo", about: "Sobre o negócio", uses: "Onde vai usar", words: "Estilo", colors: "Cores", font: "Fonte", refs: "Logos que você gosta", notes: "Observações", images: "Imagens", card: "Cartão de visita" },
    imgs: (n: number) => `${n} ${n === 1 ? "imagem anexada" : "imagens anexadas"}`,
  },
  es: {
    product: { logo: "Diseño de Logo", kit: "Starter Brand Kit" },
    gotSubj: (n: string) => `Recibimos tu brief${n ? ", " + n : ""}`,
    gotPre: "Aquí tienes una copia de tus respuestas.",
    gotTitle: (n: string) => `¡Gracias${n ? ", " + n : ""}! Tu marca empieza <span style="color:${GREEN};font-style:italic">aquí.</span>`,
    gotBody: (p: string, kit: boolean) => `Recibimos tu brief de <b>${p}</b>. En cuanto se confirme el pago, nos ponemos manos a la obra: recibes de 2 a 3 propuestas de logo en 3 a 5 días hábiles.${kit ? " Cuando apruebes tu logo, diseñamos tus tarjetas de presentación a juego." : ""}`,
    answers: "Tus respuestas", change: "¿Quieres cambiar algo? Solo responde este correo o escríbenos por WhatsApp.", wa: "Escríbenos por WhatsApp",
    laterSubj: "Termina tu brief (te toma unos 3 minutos)",
    laterPre: "Sigue justo donde lo dejaste.",
    laterTitle: (n: string) => `${n ? n + ", t" : "T"}u brief quedó guardado.`,
    laterBody: (p: string) => `Empezaste tu brief de <b>${p}</b>. Tus respuestas están guardadas, así que puedes seguir justo donde lo dejaste. Te faltan unos 3 minutos.`,
    laterBtn: "Terminar mi brief", laterNote: "Mientras más nos cuentes, más se acercan las primeras propuestas a lo que tienes en mente.",
    f: { name: "Nombre en el logo", about: "Sobre el negocio", uses: "Dónde lo vas a usar", words: "Estilo", colors: "Colores", font: "Tipografía", refs: "Logos que te gustan", notes: "Notas", images: "Imágenes", card: "Tarjeta de presentación" },
    imgs: (n: number) => `${n} ${n === 1 ? "imagen adjunta" : "imágenes adjuntas"}`,
  },
};

function answersHtml(b: Brief, L: typeof T.en) {
  const row = (k: string, v: unknown) => v && String(v).trim() ? `<b style="font-weight:600">${esc(k)}:</b> <span style="font-weight:400">${nl(v)}</span><br>` : "";
  const list = (a?: string[]) => (a || []).join(", ");
  const card = b.product === "kit" && b.card ? Object.values(b.card).filter(Boolean).join(" · ") : "";
  return row(L.f.name, [b.name, b.tagline].filter(Boolean).join(" · ")) + row(L.f.about, b.about) + row(L.f.uses, list(b.uses)) + row(L.f.words, list(b.words))
    + row(L.f.colors, list(b.colors)) + row(L.f.font, b.font) + row(L.f.refs, b.refs) + row(L.f.notes, b.notes)
    + (b.images?.length ? `<b>${L.f.images}:</b> ${L.imgs(b.images.length)}<br>` : "") + row(L.f.card, card);
}

// to the customer: copy of the answers
export function customerCopy(b: Brief) {
  const L = T[b.lang] || T.en, p = L.product[b.product];
  const inner = `<tr><td style="padding:28px">
<div style="font-family:Montserrat,Arial,sans-serif;font-weight:700;font-size:22px;line-height:1.3">${L.gotTitle(esc(b.first || ""))}</div>
<p style="font-size:15px;line-height:1.65;color:#374151;margin:14px 0 0">${L.gotBody(p, b.product === "kit")}</p>
<div style="margin-top:22px;border-radius:12px;background:#f7f8f9;padding:18px 20px;font-size:14px;line-height:1.7">
<div style="font-size:11px;font-weight:700;letter-spacing:1.5px;color:#4f7a1f;text-transform:uppercase;margin-bottom:8px">${L.answers}</div>${answersHtml(b, L)}</div>
<p style="font-size:14px;line-height:1.6;color:#374151;margin:20px 0 18px">${L.change}</p>${button(WA, L.wa)}
</td></tr>`;
  return { subject: L.gotSubj(b.first || ""), html: shell(inner, L.gotPre) };
}

// to the customer: "Short on time? Email me a link"
export function finishLater(b: Brief, link: string) {
  const L = T[b.lang] || T.en, p = L.product[b.product];
  const inner = `<tr><td style="padding:28px">
<div style="font-family:Montserrat,Arial,sans-serif;font-weight:700;font-size:22px;line-height:1.3">${L.laterTitle(esc(b.first || ""))}</div>
<p style="font-size:15px;line-height:1.65;color:#374151;margin:14px 0 22px">${L.laterBody(p)}</p>
${button(link, L.laterBtn)}
<p style="font-size:13.5px;line-height:1.6;color:#4b5563;margin:22px 0 0">${L.laterNote}</p>
</td></tr>`;
  return { subject: L.laterSubj, html: shell(inner, L.laterPre) };
}

// to Thami: the full brief (always in English, reply goes to the customer)
export function toStudio(b: Brief, paidNote: string) {
  const p = T.en.product[b.product], who = [b.first, b.last].filter(Boolean).join(" ");
  const img = (b.images || []).map((i) => `<a href="${esc(i.url)}" style="color:#1a7698">${esc(i.name)}</a>`).join(" · ");
  const card = b.product === "kit" && b.card ? Object.entries(b.card).filter(([, v]) => v).map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join("<br>") : "";
  const inner = `<tr><td style="padding:24px 28px;font-size:14px;line-height:1.7">
<div style="font-family:Montserrat,Arial,sans-serif;font-weight:700;font-size:19px">${esc(b.name || "(no name yet)")}</div>
<div style="color:#4b5563">${p} · brief #${esc(b.ref)} · ${esc(paidNote)} · filled in ${({ en: "English", pt: "Portuguese", es: "Spanish" })[b.lang] || "English"}</div>
<div style="margin-top:14px;padding:12px 14px;border-radius:10px;background:#f7f8f9"><b>${esc(who)}</b> · ${esc(b.email || "")}${b.phone ? " · WhatsApp " + esc(b.phone) : ""}</div>
<div style="margin-top:14px">${answersHtml(b, T.en)}</div>
${img ? `<div style="margin-top:10px"><b>Image links:</b> ${img}</div>` : ""}
${card ? `<div style="margin-top:14px;padding:12px 14px;border-radius:10px;background:#f3f9fc"><b>Business card</b><br>${card}</div>` : ""}
<div style="margin-top:18px;font-size:12.5px;color:#6b7280">Hit reply to answer ${esc(b.first || "the customer")} directly.</div>
</td></tr>`;
  return { subject: `New ${b.product === "kit" ? "Brand Kit" : "logo"} brief · ${b.name || who} (${p})`, html: shell(inner, `${who}: ${b.about || ""}`.slice(0, 120), "NEW BRIEF") };
}
