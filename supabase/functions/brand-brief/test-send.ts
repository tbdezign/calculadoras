import { customerCopy, finishLater, toStudio, type Brief } from "./email.ts";
const KEY = Deno.env.get("RESEND_API_KEY") || "";
async function send(m: { subject: string; html: string }, reply: string) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "TBDezign Print <brief@tbdezign.com>", to: ["info@tbdezign.com"], reply_to: reply, subject: "[TEST] " + m.subject, html: m.html }) });
  return r.status;
}
Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("ping") !== "2") return new Response("{}", { status: 404 });
  const b: Brief = { ref: "a3f9c2e1b0", product: "kit", lang: "en", first: "Maria", last: "Silva", email: "maria@example.com", phone: "(561) 555-0123",
    name: "Sunshine Pet Spa", tagline: "Mobile grooming", about: "Mobile dog grooming in Boca Raton for busy families.", uses: ["Uniforms / apparel", "Vehicle", "Social media"],
    words: ["Friendly", "Modern", "Playful"], colors: ["Teal", "Yellow"], font: "Sans-serif · modern", refs: "Chewy, the paw in the Petco logo", notes: "Needs it before the van wrap on Dec 15.",
    images: [{ name: "ref-1.jpg", url: "https://tbdezign.com" }, { name: "ref-2.png", url: "https://tbdezign.com" }],
    card: { "Name": "Maria Silva", "Title": "Owner", "Phone": "(561) 555-0123", "Email": "maria@sunshinepetspa.com", "Finish": "Matte", "Sides": "Front + back" } };
  const out = [await send(customerCopy(b), "info@tbdezign.com"), await send(finishLater({ ...b, lang: "es" }, "https://tbdezign.com/pages/design-services?brief=a3f9c2e1b0"), "info@tbdezign.com")];
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
});
