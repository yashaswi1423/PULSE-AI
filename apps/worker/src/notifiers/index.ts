import nodemailer from "nodemailer";
import {
  countryToFlag,
  formatInTimezone,
  type StoryDocument,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";

export async function sendTelegramMessage(text: string): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return false;
  }
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text: text.slice(0, 4000),
      parse_mode: "HTML",
      disable_web_page_preview: false,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    logger.error({ status: res.status, body }, "Telegram sendMessage failed");
    return false;
  }
  return true;
}

export async function sendEmailMessage(subject: string, html: string, text: string): Promise<boolean> {
  if (!env.SMTP_HOST || !env.EMAIL_TO) {
    return false;
  }
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER
      ? {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        }
      : undefined,
  });

  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: env.EMAIL_TO,
    subject,
    text,
    html,
  });
  return true;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function dispatchBreakingAlert(story: StoryDocument): Promise<void> {
  const flag = countryToFlag(story.country);
  const istTime = formatInTimezone(story.publishedAt, env.DIGEST_TIMEZONE);
  const officialLine = story.officialLinks.officialUrl
    ? `\nOfficial: ${story.officialLinks.officialUrl}`
    : story.officialLinks.githubUrl
      ? `\nGitHub: ${story.officialLinks.githubUrl}`
      : "";

  const telegramHtml = [
    `🚨 <b>BREAKING [${story.section.toUpperCase()}]</b> ${flag} (Score ${story.relevanceScore}/10)`,
    `<b>${escapeHtml(story.title)}</b>`,
    `${escapeHtml(story.summary)}`,
    `Source: ${escapeHtml(story.sourceName)} • ${escapeHtml(istTime)}`,
    `<a href="${story.url}">Read Source</a>${
      story.officialLinks.officialUrl
        ? ` | <a href="${story.officialLinks.officialUrl}">Official Site</a>`
        : ""
    }`,
  ].join("\n\n");

  const emailSubject = `🚨 Breaking [${story.section.toUpperCase()}]: ${story.title}`;
  const emailText = `${story.title}\n\n${story.summary}\n\nSource: ${story.sourceName} (${story.url})${officialLine}\nPublished: ${istTime}`;
  const emailHtml = `
    <div style="font-family:system-ui,sans-serif;background:#090d16;color:#f1f5f9;padding:24px;border-radius:12px;">
      <p style="color:#f59e0b;font-weight:700;margin:0 0 8px;">🚨 BREAKING • ${escapeHtml(story.section.toUpperCase())} • ${flag} • Score ${story.relevanceScore}/10</p>
      <h2 style="margin:0 0 12px;color:#ffffff;">${escapeHtml(story.title)}</h2>
      <p style="color:#cbd5e1;line-height:1.5;">${escapeHtml(story.summary)}</p>
      <p style="font-size:13px;color:#94a3b8;">Source: ${escapeHtml(story.sourceName)} • ${escapeHtml(istTime)} IST</p>
      <p style="margin-top:16px;">
        <a href="${story.url}" style="color:#38bdf8;margin-right:16px;">Read Source →</a>
        ${story.officialLinks.officialUrl ? `<a href="${story.officialLinks.officialUrl}" style="color:#a78bfa;">Official Site →</a>` : ""}
      </p>
    </div>
  `;

  await Promise.allSettled([
    sendTelegramMessage(telegramHtml),
    sendEmailMessage(emailSubject, emailHtml, emailText),
  ]);
}
