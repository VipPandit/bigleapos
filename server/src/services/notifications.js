import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { AutomationLog, Client, Post, Setting, Workflow } from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";

async function getApiKeys() {
  const row = await Setting.findOne({ key: "api_keys" }).lean();
  return row ? decryptJson(row.valueEncrypted) : {};
}

export function inferSmtpHostFromEmail(email = "") {
  const domain = String(email || "").trim().toLowerCase().split("@")[1] || "";
  if (domain === "gmail.com" || domain === "googlemail.com") return "smtp.gmail.com";
  if (domain === "zoho.in") return "smtp.zoho.in";
  if (domain === "zoho.com") return "smtp.zoho.com";
  if (domain === "outlook.com" || domain === "hotmail.com" || domain === "live.com") return "smtp.office365.com";
  if (domain === "yahoo.com") return "smtp.mail.yahoo.com";
  if (domain === "bigleap.marketing") return "smtp.hostinger.com";
  return "";
}

function normalizeSmtpHostAndPort(rawHost = "", rawPort = "") {
  let host = String(rawHost || "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  let port = Number(rawPort) || 0;
  if (host.includes(":")) {
    const [h, p] = host.split(":");
    host = h.trim();
    if (!port && Number(p)) port = Number(p);
  }
  return { host, port: port || 587 };
}

function formatSmtpSendError(err) {
  const msg = String(err?.message || "SMTP email delivery failed");
  if (/535|Username and Password not accepted|Invalid login|EAUTH/i.test(msg)) {
    return "SMTP authentication failed (535). Check your SMTP Username and Password — for Gmail/Google Workspace, generate a 16-character App Password (2-Step Verification must be ON).";
  }
  if (/Connection timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ECONNRESET|Greeting never received|socket close/i.test(msg)) {
    return `SMTP Connection Timeout (${msg}). Render Free servers block outbound SMTP ports 465 & 587 — add a free Brevo API Key or Resend API Key (HTTPS port 443) in Settings -> AI & Notification API Vault so emails deliver from Render!`;
  }
  return msg;
}

function parseSenderIdentity(rawFrom = "", fallbackEmail = "") {
  const s = String(rawFrom || "").trim();
  const match = s.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, "").trim() || "Big Leap OS",
      email: match[2].trim(),
    };
  }
  if (s.includes("@")) {
    return { name: "Big Leap OS", email: s };
  }
  return {
    name: "Big Leap OS",
    email: String(fallbackEmail || "noreply@bigleap.marketing").trim(),
  };
}

export async function resolveSmtpConfig(overrides = {}) {
  const keys = await getApiKeys();
  const pick = (overrideVal, vaultVal, ...envVals) => {
    const o = typeof overrideVal === "string" ? overrideVal.trim() : "";
    if (o && !o.includes("••••")) return o;
    const v = typeof vaultVal === "string" ? vaultVal.trim() : "";
    if (v) return v;
    for (const ev of envVals) {
      const s = typeof ev === "string" ? ev.trim() : "";
      if (s) return s;
    }
    return "";
  };

  const brevoApiKey = pick(overrides.brevoApiKey, keys.brevoApiKey, process.env.BREVO_API_KEY);
  const resendApiKey = pick(overrides.resendApiKey, keys.resendApiKey, process.env.RESEND_API_KEY);

  const user = pick(
    overrides.smtpUser,
    keys.smtpUser,
    process.env.SMTP_USER,
    process.env.SMTP_USERNAME,
    process.env.SMTP_EMAIL,
    process.env.MAIL_USER
  );
  const rawHost =
    pick(overrides.smtpHost, keys.smtpHost, process.env.SMTP_HOST, process.env.MAIL_HOST) ||
    inferSmtpHostFromEmail(user);
  const rawPort = pick(overrides.smtpPort, keys.smtpPort, process.env.SMTP_PORT, process.env.MAIL_PORT) || "587";
  const { host, port } = normalizeSmtpHostAndPort(rawHost, rawPort);
  const pass = pick(
    overrides.smtpPass,
    keys.smtpPass,
    process.env.SMTP_PASS,
    process.env.SMTP_PASSWORD,
    process.env.SMTP_APP_PASSWORD,
    process.env.MAIL_PASS
  );
  const from = pick(overrides.smtpFrom, keys.smtpFrom, process.env.SMTP_FROM, process.env.MAIL_FROM) || user;

  const missing = [];
  if (!brevoApiKey && !resendApiKey) {
    if (!host) missing.push("SMTP Host");
    if (!user) missing.push("SMTP Username / Email");
    if (!pass) missing.push("SMTP App Password");
  }

  const smtpConfigured = Boolean(host && user && pass);
  const httpsProvider = brevoApiKey ? "brevo" : resendApiKey ? "resend" : "";
  const configured = Boolean(httpsProvider || smtpConfigured);

  const hasVaultSmtp = Boolean((keys.smtpHost || inferSmtpHostFromEmail(keys.smtpUser)) && keys.smtpUser && keys.smtpPass);
  const hasVaultHttps = Boolean(keys.brevoApiKey || keys.resendApiKey);
  const hasEnvSmtp = Boolean(
    (process.env.SMTP_HOST || process.env.MAIL_HOST || inferSmtpHostFromEmail(process.env.SMTP_USER || process.env.SMTP_EMAIL || "")) &&
      (process.env.SMTP_USER || process.env.SMTP_USERNAME || process.env.SMTP_EMAIL || process.env.MAIL_USER) &&
      (process.env.SMTP_PASS || process.env.SMTP_PASSWORD || process.env.SMTP_APP_PASSWORD || process.env.MAIL_PASS)
  );
  const hasEnvHttps = Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY);

  return {
    brevoApiKey,
    resendApiKey,
    httpsProvider,
    smtpConfigured,
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: from || user,
    configured,
    missing,
    source: hasVaultHttps || hasVaultSmtp ? "vault" : hasEnvHttps || hasEnvSmtp ? "env" : "none",
  };
}

export async function deliverEmail({ toEmail, subject, html = "", text = "", overrides = {} }) {
  const cfg = await resolveSmtpConfig(overrides);
  if (!cfg.configured) {
    const missingHint = cfg.missing?.length ? ` Missing: ${cfg.missing.join(", ")}.` : "";
    const err = new Error(
      `Email delivery is not configured yet.${missingHint} Open Settings -> API Vault as Super Admin and configure Brevo/Resend API Key (HTTPS) or SMTP credentials.`
    );
    err.status = 400;
    throw err;
  }

  const recipient = String(toEmail || "").trim();
  if (!recipient) {
    const err = new Error("Recipient email address is required.");
    err.status = 400;
    throw err;
  }

  const sender = parseSenderIdentity(cfg.from, cfg.user);

  if (cfg.brevoApiKey) {
    const payload = {
      sender: { name: sender.name, email: sender.email },
      to: [{ email: recipient }],
      subject,
    };
    if (html) payload.htmlContent = html;
    if (text) payload.textContent = text;
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": cfg.brevoApiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.message || `Brevo email API failed (${res.status}). Check Brevo API Key and verified sender (${sender.email}).`);
      err.status = 400;
      throw err;
    }
    return { ok: true, provider: "brevo", recipient, resolvedConfig: cfg };
  }

  if (cfg.resendApiKey) {
    const payload = {
      from: `${sender.name} <${sender.email}>`,
      to: [recipient],
      subject,
    };
    if (html) payload.html = html;
    if (text) payload.text = text;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.message || `Resend email API failed (${res.status}). Check Resend API Key and verified sender domain.`);
      err.status = 400;
      throw err;
    }
    return { ok: true, provider: "resend", recipient, resolvedConfig: cfg };
  }

  const transporter = createSmtpTransporter(cfg);
  try {
    await transporter.sendMail({
      from: cfg.from,
      to: recipient,
      subject,
      html: html || undefined,
      text: text || undefined,
    });
  } catch (mailErr) {
    const err = new Error(formatSmtpSendError(mailErr));
    err.status = 400;
    throw err;
  }
  return { ok: true, provider: "smtp", recipient, resolvedConfig: cfg };
}

export function createSmtpTransporter(smtp) {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendPasswordResetEmail({ toEmail, name, role, newPassword, loginUrl = "" }) {
  const roleLabel = role === "super_admin" ? "Super Admin" : role === "admin" ? "Admin" : "Team Member";
  const safeName = escapeHtml(name || "Team Member");
  const safeEmail = escapeHtml(toEmail);
  const safePassword = escapeHtml(newPassword);
  const safeLoginUrl = loginUrl ? escapeHtml(loginUrl) : "";

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;border-radius:12px;border:1px solid #e2e8f0;">
      <div style="margin-bottom:16px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4f46e5;">Big Leap OS</div>
        <h2 style="margin:6px 0 0;font-size:20px;color:#0f172a;">Your New Password Has Been Generated</h2>
      </div>
      <p style="font-size:14px;line-height:1.5;color:#334155;">
        Hello <strong>${safeName}</strong>,
      </p>
      <p style="font-size:14px;line-height:1.5;color:#334155;">
        We received a password reset request for your <strong>${roleLabel}</strong> account (<code>${safeEmail}</code>). Use the temporary password below to sign in:
      </p>
      <div style="margin:18px 0;padding:14px 16px;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;text-align:center;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-bottom:6px;">
          New Temporary Password
        </div>
        <div style="font-family:'Courier New',Courier,monospace;font-size:22px;font-weight:700;letter-spacing:0.08em;color:#1e293b;">
          ${safePassword}
        </div>
      </div>
      ${
        safeLoginUrl
          ? `<div style="text-align:center;margin:18px 0;">
              <a href="${safeLoginUrl}" style="display:inline-block;padding:10px 20px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;border-radius:8px;">
                Sign In to Big Leap OS
              </a>
            </div>`
          : ""
      }
      <p style="font-size:12px;line-height:1.5;color:#64748b;margin-top:16px;">
        For security, please sign in with this password and change it immediately from your <strong>Profile → Change Password</strong> menu in the top header.
      </p>
    </div>
  `;

  const text =
    `Big Leap OS — Password Reset\n\n` +
    `Hello ${name || "Team Member"},\n\n` +
    `A new temporary password has been generated for your ${roleLabel} account (${toEmail}):\n\n` +
    `New Password: ${newPassword}\n\n` +
    (loginUrl ? `Login URL: ${loginUrl}\n\n` : "") +
    `Please sign in and update your password immediately from Profile -> Change Password.`;

  await deliverEmail({
    toEmail,
    subject: "[Big Leap OS] Your New Login Password",
    html,
    text,
  });

  return { ok: true, recipient: toEmail };
}

export async function sendSmtpTestEmail({ toEmail, overrides = {} } = {}) {
  const cfg = await resolveSmtpConfig(overrides);
  const recipient = String(toEmail || cfg.user).trim();
  if (!recipient) {
    const err = new Error("Enter a recipient email (or SMTP Username / Email) to receive the test email.");
    err.status = 400;
    throw err;
  }
  return deliverEmail({
    toEmail: recipient,
    subject: "[Big Leap OS] Email Delivery Test Successful",
    text: "Your Big Leap OS email delivery works! Approval emails and Forgot Password resets will deliver to this inbox.",
    overrides,
  });
}

const TOKEN_SECRET = process.env.ENCRYPTION_KEY || "bigleap-approval-signing-secret";

export function signApprovalToken(postId) {
  return crypto.createHmac("sha256", TOKEN_SECRET).update(String(postId)).digest("hex").slice(0, 32);
}

export function verifyApprovalToken(postId, token) {
  if (!token) return false;
  const expected = signApprovalToken(postId);
  if (token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

export async function sendApprovalReminder(post, kind = "manual") {
  const client = await Client.findOne({ id: post.clientId }).lean();
  const keys = await getApiKeys();
  const channels = [];

  const messageText =
    `Big Leap – Client Approval (${kind}): "${post.topic}" for ${post.platform} ` +
    `(Scheduled ${post.scheduledDate} ${post.scheduledTime || "10:00"}). Please review in your approval portal.`;

  if (keys.whatsappToken && keys.whatsappPhoneId && client?.contactWhatsapp) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(keys.whatsappPhoneId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${keys.whatsappToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: client.contactWhatsapp.replace(/[^0-9]/g, ""),
            type: "text",
            text: { body: messageText },
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      channels.push({ channel: "whatsapp", ok: res.ok, response: data });
    } catch (err) {
      channels.push({ channel: "whatsapp", ok: false, error: err.message });
    }
  } else {
    channels.push({ channel: "whatsapp", ok: true, simulated: true, note: "WhatsApp Cloud API credentials not set; logged locally" });
  }

  const smtp = await resolveSmtpConfig();
  if (smtp.configured && client?.contactEmail) {
    try {
      const delivered = await deliverEmail({
        toEmail: client.contactEmail,
        subject: `[Big Leap] Content Approval Needed: ${post.topic}`,
        text: messageText,
      });
      channels.push({ channel: "email", provider: delivered.provider, ok: true });
    } catch (err) {
      channels.push({ channel: "email", ok: false, error: err.message });
    }
  } else {
    channels.push({ channel: "email", ok: true, simulated: true, note: "Email credentials not set; logged locally" });
  }

  await AutomationLog.create({
    workflowId: "WF-13",
    clientId: post.clientId,
    status: "info",
    message: `Approval notification (${kind}) for ${post.id}: ${JSON.stringify(channels)}`,
  });

  return { postId: post.id, channels };
}

export async function sendCalendarApprovalEmail({ client, posts, toEmail, baseUrl = "http://localhost:4000" }) {
  const recipient = toEmail || client?.contactEmail || "approvals@bigleap.local";

  const itemsWithLinks = [];
  for (const p of posts) {
    const token = signApprovalToken(p.id);
    await Post.updateOne(
      { id: p.id },
      { $set: { approvalToken: token, approvalRequestedAt: new Date().toISOString() } }
    );
    const approveUrl = `${baseUrl}/api/approvals/email-action?postId=${encodeURIComponent(p.id)}&action=approve&token=${token}`;
    const rejectUrl = `${baseUrl}/api/approvals/email-action?postId=${encodeURIComponent(p.id)}&action=reject&token=${token}`;
    itemsWithLinks.push({ post: p, approveUrl, rejectUrl });
  }

  const htmlRows = itemsWithLinks
    .map(
      ({ post, approveUrl, rejectUrl }) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">
          <strong>${post.platform}</strong><br/>
          <small style="color:#64748b">${post.scheduledDate} ${post.scheduledTime} (${post.timezone})</small><br/>
          <small style="color:#475569">Assigned to: ${post.assignee}</small>
        </td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">
          <strong>${post.topic}</strong><br/>
          <div style="color:#334155;font-size:13px;margin-top:4px;">${(post.caption || "").slice(0, 220)}</div>
        </td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">
          <a href="${approveUrl}" style="background:#10b981;color:#fff;padding:6px 12px;border-radius:6px;text-decoration:none;font-size:12px;font-weight:bold;">Approve</a>
          <a href="${rejectUrl}" style="background:#ef4444;color:#fff;padding:6px 12px;border-radius:6px;text-decoration:none;font-size:12px;font-weight:bold;margin-left:6px;">Revise</a>
        </td>
      </tr>`
    )
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:720px;margin:0 auto;color:#0f172a;">
      <h2>Big Leap OS – Content Calendar Approval (${client?.name})</h2>
      <p>Claude generated ${posts.length} post(s) with ChatGPT visuals. Click <strong>Approve</strong> to schedule future posts or immediately publish due ones.</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;font-size:12px;color:#475569;">
            <th style="padding:10px;">Channel & Schedule</th>
            <th style="padding:10px;">Content</th>
            <th style="padding:10px;">Action</th>
          </tr>
        </thead>
        <tbody>${htmlRows}</tbody>
      </table>
    </div>
  `;

  const smtp = await resolveSmtpConfig();
  let sentLive = false;
  let mailError = "";

  if (smtp.configured) {
    try {
      await deliverEmail({
        toEmail: recipient,
        subject: `[Big Leap Approval] ${client?.name} — ${posts.length} Scheduled Social Posts`,
        html,
        text: itemsWithLinks
          .map((i) => `${i.post.platform} | ${i.post.topic} (${i.post.scheduledDate} ${i.post.scheduledTime})\nApprove: ${i.approveUrl}`)
          .join("\n\n"),
      });
      sentLive = true;
    } catch (err) {
      mailError = err.message;
    }
  }

  await AutomationLog.create({
    workflowId: "WF-13",
    clientId: client?.id || "",
    status: mailError ? "error" : "info",
    message: `Approval email ${sentLive ? "sent via SMTP" : "logged (SMTP not configured)"} to ${recipient} for ${posts.length} post(s). ${mailError}`,
  });

  await Workflow.updateOne({ id: "WF-13" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });

  return {
    recipient,
    sentLive,
    mailError: mailError || undefined,
    approvalLinks: itemsWithLinks.map((i) => ({
      postId: i.post.id,
      approveUrl: i.approveUrl,
      rejectUrl: i.rejectUrl,
    })),
  };
}
