import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { AutomationLog, Client, Post, Setting, Workflow } from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";

async function getApiKeys() {
  const row = await Setting.findOne({ key: "api_keys" }).lean();
  return row ? decryptJson(row.valueEncrypted) : {};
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

  if (keys.smtpHost && keys.smtpUser && keys.smtpPass && client?.contactEmail) {
    try {
      const transporter = nodemailer.createTransport({
        host: keys.smtpHost,
        port: Number(keys.smtpPort || 587),
        secure: Number(keys.smtpPort) === 465,
        auth: { user: keys.smtpUser, pass: keys.smtpPass },
      });
      await transporter.sendMail({
        from: keys.smtpFrom || keys.smtpUser,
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
  const keys = await getApiKeys();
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

  let sentLive = false;
  let mailError = "";

  if (keys.smtpHost && keys.smtpUser && keys.smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: keys.smtpHost,
        port: Number(keys.smtpPort || 587),
        secure: Number(keys.smtpPort) === 465,
        auth: { user: keys.smtpUser, pass: keys.smtpPass },
      });
      await transporter.sendMail({
        from: keys.smtpFrom || keys.smtpUser,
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
