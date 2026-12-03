import type { Channel, Customer, Restaurant } from "@prisma/client";
import { Resend } from "resend";
import twilio from "twilio";
import { db } from "./db";
import { DEFAULT_TEMPLATES } from "./constants";
import { appUrl, firstName, renderTemplate } from "./utils";

export type SendResult = { channel: Channel; status: "SENT" | "FAILED"; providerId?: string; error?: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function emailHtml(r: Restaurant, body: string, unsub: string) {
  const linked = esc(body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>");
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:24px">
  <h2 style="color:${esc(r.brandColor)};margin:0 0 16px">${esc(r.name)}</h2>
  <div style="font-size:16px;line-height:1.5">${linked}</div>
  <hr style="margin:24px 0;border:none;border-top:1px solid #eee">
  <p style="font-size:12px;color:#888">You receive this because you opted in at ${esc(r.name)}. <a href="${unsub}">Unsubscribe</a></p></div>`;
}

async function transport(channel: Channel, to: string, subject: string, text: string, html: string, unsub: string) {
  if (channel === "EMAIL") {
    if (!process.env.RESEND_API_KEY) { console.log(`[DEV email → ${to}] ${subject}\n${text}\n`); return "console"; }
    const res = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.EMAIL_FROM!, to, subject, html, text,
      headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    if (res.error) throw new Error(res.error.message);
    return res.data?.id;
  }
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_FROM) {
    console.log(`[DEV sms → ${to}] ${text}\n`); return "console";
  }
  const wa = process.env.TWILIO_CHANNEL === "whatsapp";
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const m = await client.messages.create({
    from: wa ? `whatsapp:${process.env.TWILIO_FROM}` : process.env.TWILIO_FROM,
    to: wa ? `whatsapp:${to}` : to, body: text,
  });
  return m.sid;
}

export function baseVars(r: Restaurant, c: Customer): Record<string, string> {
  return {
    first_name: firstName(c.fullName), restaurant_name: r.name,
    ordering_link: r.orderingUrl ?? appUrl(), review_link: r.googleReviewUrl ?? "",
    profile_link: `${appUrl()}/me/${c.profileToken}`,
    referral_link: "", unsubscribe_link: `${appUrl()}/unsubscribe/${c.unsubscribeToken}`,
  };
}

/**
 * Sends a message on every channel the customer has CURRENTLY consented to (consent re-checked at send time).
 * Returns [] when nothing may be sent.
 */
export async function sendTemplated(opts: {
  restaurant: Restaurant; customer: Customer; key?: string; vars?: Record<string, string>;
  body?: string; subject?: string; channels?: Channel[];
}): Promise<SendResult[]> {
  const { restaurant: r } = opts;
  const c = await db.customer.findUnique({ where: { id: opts.customer.id } }); // fresh consent state
  if (!c || c.deletedAt) return [];
  const allowed: Channel[] = [];
  if (c.emailConsent && c.email) allowed.push("EMAIL");
  if (c.smsConsent && c.phone) allowed.push("SMS");
  const channels = allowed.filter((ch) => !opts.channels || opts.channels.includes(ch));
  const vars = { ...baseVars(r, c), ...opts.vars };
  const results: SendResult[] = [];
  for (const channel of channels) {
    try {
      let subject = opts.subject, body = opts.body;
      if (!body) {
        const custom = await db.messageTemplate.findUnique({ where: { restaurantId_key_channel: { restaurantId: r.id, key: opts.key!, channel } } });
        const def = DEFAULT_TEMPLATES[opts.key!];
        body = custom?.body ?? def.body; subject = custom?.subject ?? def.subject;
      }
      const unsub = vars.unsubscribe_link;
      let text = renderTemplate(body, vars);
      const subj = renderTemplate(subject ?? `Message from ${r.name}`, vars);
      const html = channel === "EMAIL" ? emailHtml(r, text, unsub) : "";
      if (channel === "SMS") text += `\nOpt out: ${unsub}`;
      const id = await transport(channel, channel === "EMAIL" ? c.email : c.phone!, subj, text, html, unsub);
      results.push({ channel, status: "SENT", providerId: id });
    } catch (e) {
      results.push({ channel, status: "FAILED", error: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}
