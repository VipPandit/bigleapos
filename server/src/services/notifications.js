import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { AutomationLog, Client, Post, Setting, Workflow } from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";

async function getApiKeys() {
  const row = await Setting.findOne({ key: "api_keys" }).lean();
  return row ? decryptJson(row.valueEncrypted) : {};
}

export async function resolveSmtpConfig() {
  const keys = await getApiKeys();
  const host = String(keys.smtpHost || process.env.SMTP_HOST || "").trim();
  const port = Number(keys.smtpPort || process.env.SMTP_PORT || 587) || 587;
  const user = String(keys.smtpUser || process.env.SMTP_USER || "").trim();
  const pass = String(keys.smtpPass || process.env.SMTP_PASS || "").trim();
  const from = String(keys.smtpFrom || process.env.SMTP_FROM || user).trim();
  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: from || user,
    configured: Boolean(host && user && pass),
  };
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
  const smtp = await resolveSmtpConfig();
  if (!smtp.configured) {
    const err = new Error(
      "Email delivery (SMTP) is not configured yet. Ask your Super Admin to configure SMTP Host, Username & App Password in Settings -> API Vault (or set SMTP_HOST, SMTP_USER, SMTP_PASS environment variables)."
    );
    err.status = 400;
    throw err;
  }

  const transporter = createSmtpTransporter(smtp);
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

  await transporter.sendMail({
    from: smtp.from,
    to: toEmail,
    subject: "[Big Leap OS] Your New Login Password",
    html,
    text,
  });

  return { ok: true, recipient: toEmail };
}

export async function sendSmtpTestEmail({ toEmail }) {
  const smtp = await resolveSmtpConfig();
  if (!smtp.configured) {
    const err = new Error("SMTP Host, Username/Email, and App Password are required before testing.");
    err.status = 400;
    throw err;
  }
  const recipient = String(toEmail || smtp.user).trim();
  const transporter = createSmtpTransporter(smtp);
  await transporter.sendMail({
    from: smtp.from,
    to: recipient,
    subject: "[Big Leap OS] SMTP Email Test Successful",
    text: "Your Big Leap OS SMTP configuration works! Approval emails and Forgot Password resets will deliver to this inbox.",
  });
  return { ok: true, recipient };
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
      const transporter = createSmtpTransporter(smtp);
      await transporter.sendMail({
        from: smtp.from,
        to: client.contactEmail,
        subject: `[Big Leap] Content Approval Needed: ${post.topic}`,
        text: messageText,
      });
      channels.push({ channel: "email", ok: true });
    } catch (err) {
      channels.push({ channel: "email", ok: false, error: err.message });
    }
  } else {
    channels.push({ channel: "email", ok: true, simulated: true, note: "SMTP credentials not set; logged locally" });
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
      const transporter = createSmtpTransporter(smtp);
      await transporter.sendMail({
        from: smtp.from,
        to: recipient,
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
