import crypto from "node:crypto";
import { Router } from "express";
import { AuditLog, Session, TeamMember, User } from "../models/index.js";
import { hashPassword, verifyPassword, generateSessionToken } from "../utils/auth.js";
import { formatUser, requireAuth, requireAdmin } from "../middleware/auth.js";
import { disconnectUserPresence } from "../services/realtime.js";
import { sendPasswordResetEmail } from "../services/notifications.js";

const RESET_COOLDOWN_MS = 60 * 1000;
const resetCooldownByEmail = new Map();

function generateReadablePassword(length = 10) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*";
  const all = upper + lower + digits + symbols;
  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export const authRouter = Router();
export const usersRouter = Router();

async function createSessionForUser(userDoc) {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  await Session.create({ token, userId: String(userDoc._id), expiresAt });
  return token;
}

authRouter.post("/admin/login", async (req, res, next) => {
  try {
    const { email = "", password = "" } = req.body || {};
    const user = await User.findOne({ email: email.trim().toLowerCase() });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: "Account is disabled. Contact Super Admin." });
    }
    if (user.role !== "super_admin" && user.role !== "admin") {
      return res.status(403).json({
        error: "This login page is for Super Admin / Admin only. Please sign in at the User Login page.",
      });
    }

    const token = await createSessionForUser(user);
    res.json({ ok: true, token, user: formatUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/user/login", async (req, res, next) => {
  try {
    const { email = "", password = "" } = req.body || {};
    const user = await User.findOne({ email: email.trim().toLowerCase() });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: "Your account is disabled. Contact Admin." });
    }
    if (user.role !== "user") {
      return res.status(403).json({
        error: "Admin / Super Admin accounts must sign in through the Admin Login page (/admin/login).",
      });
    }

    const token = await createSessionForUser(user);
    res.json({ ok: true, token, user: formatUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ ok: true, user: req.user });
});

authRouter.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const target = await User.findById(req.user.id);
    if (!target || !target.isActive) {
      return res.status(404).json({ error: "User account not found" });
    }

    const oldEmail = String(target.email || "").trim().toLowerCase();
    const oldName = String(target.name || "").trim();
    const { name, email, jobTitle } = req.body || {};

    if (name !== undefined) {
      const cleanName = String(name || "").trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ error: "Username / Display Name must be at least 2 characters" });
      }
      target.name = cleanName.slice(0, 80);
    }

    if (email !== undefined) {
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes("@")) {
        return res.status(400).json({ error: "Please enter a valid login email" });
      }
      if (cleanEmail !== oldEmail) {
        const dup = await User.findOne({ email: cleanEmail, _id: { $ne: target._id } }).lean();
        if (dup) {
          return res.status(409).json({ error: "This email is already used by another account" });
        }
        target.email = cleanEmail;
      }
    }

    if (jobTitle !== undefined) {
      const cleanJob = String(jobTitle || "").trim();
      if (cleanJob) target.jobTitle = cleanJob.slice(0, 80);
    }

    await target.save();

    await TeamMember.updateMany(
      { $or: [{ email: oldEmail }, { name: oldName }] },
      {
        $set: {
          name: target.name,
          email: target.email,
          role: target.jobTitle || "Team Member",
        },
      }
    ).catch(() => {});

    res.json({ ok: true, user: formatUser(target) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const { currentPassword = "", newPassword = "" } = req.body || {};
    const target = await User.findById(req.user.id);
    if (!target || !target.isActive) {
      return res.status(404).json({ error: "User account not found" });
    }

    if (!verifyPassword(String(currentPassword), target.passwordHash)) {
      return res.status(400).json({ error: "Current password is incorrect" });
    }
    const cleanNew = String(newPassword || "").trim();
    if (cleanNew.length < 4) {
      return res.status(400).json({ error: "New password must be at least 4 characters" });
    }

    target.passwordHash = hashPassword(cleanNew);
    await target.save();

    // Keep current session valid, revoke older sessions elsewhere
    await Session.deleteMany({
      userId: String(target._id),
      token: { $ne: req.authToken },
    }).catch(() => {});

    res.json({ ok: true, message: "Password updated successfully" });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/forgot-password", async (req, res, next) => {
  try {
    const { email = "", portal = "" } = req.body || {};
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return res.status(400).json({ error: "Please enter a valid registered email address." });
    }

    const lastSentAt = resetCooldownByEmail.get(cleanEmail) || 0;
    const elapsedMs = Date.now() - lastSentAt;
    if (elapsedMs < RESET_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESET_COOLDOWN_MS - elapsedMs) / 1000);
      return res.status(429).json({
        error: `Please wait ${waitSec}s before requesting another password reset email.`,
      });
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ error: "No account is registered with this email address." });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: "This account is disabled. Please contact your Super Admin." });
    }

    if (portal === "admin" && user.role === "user") {
      return res.status(403).json({
        error: "This is a Team User account. Please reset your password from the User Login page (/login).",
      });
    }
    if (portal === "user" && user.role !== "user") {
      return res.status(403).json({
        error: "Admin / Super Admin accounts must reset their password from the Admin Login page (/admin/login).",
      });
    }

    const newPassword = generateReadablePassword(10);
    const origin =
      String(process.env.PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL || req.get("origin") || "")
        .trim()
        .replace(/\/+$/, "");
    const loginPath = user.role === "user" ? "/login" : "/admin/login";
    const loginUrl = origin ? `${origin}${loginPath}` : "";

    // Send email BEFORE saving password hash so failed SMTP never locks out existing password.
    await sendPasswordResetEmail({
      toEmail: user.email,
      name: user.name,
      role: user.role,
      newPassword,
      loginUrl,
    });

    user.passwordHash = hashPassword(newPassword);
    await user.save();
    await Session.deleteMany({ userId: String(user._id) }).catch(() => {});
    resetCooldownByEmail.set(cleanEmail, Date.now());

    await AuditLog.create({
      userId: String(user._id),
      userName: user.name,
      action: "password_reset_emailed",
      entityType: "user",
      entityId: String(user._id),
      details: `Sent new temporary login password to ${user.email}`,
    }).catch(() => {});

    res.json({
      ok: true,
      message: `A new temporary password has been sent to ${user.email}. Check your inbox (and spam folder) and sign in below.`,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await Session.deleteOne({ token: req.authToken });
    disconnectUserPresence(req.user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

usersRouter.use(requireAuth, requireAdmin);

usersRouter.get("/", async (_req, res, next) => {
  try {
    const rows = await User.find().sort({ createdAt: 1 }).lean();
    const order = { super_admin: 0, admin: 1, user: 2 };
    rows.sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
    res.json({ users: rows.map(formatUser) });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/", async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      role = "user",
      jobTitle = "Social Media Executive",
      assignedClients = [],
    } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (role === "super_admin") {
      return res.status(403).json({ error: "Cannot create another super_admin" });
    }
    if (role === "admin" && req.user.role !== "super_admin") {
      return res.status(403).json({ error: "Only Super Admin can create Admin accounts" });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: cleanEmail }).lean();
    if (existing) {
      return res.status(409).json({ error: "A user with this email already exists" });
    }

    const created = await User.create({
      name: name.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(password),
      role: role === "admin" ? "admin" : "user",
      jobTitle,
      assignedClients: Array.isArray(assignedClients) ? assignedClients : [],
      isActive: true,
    });

    const avatar = name.trim().split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2) || "U";
    await TeamMember.create({
      name: name.trim(),
      role: jobTitle,
      avatar,
      clients: Array.isArray(assignedClients) ? assignedClients : [],
      tasksCount: 0,
      email: cleanEmail,
    });

    res.status(201).json({ user: formatUser(created) });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch("/:id", async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: "User not found" });

    if (target.role === "super_admin" && req.user.id !== String(target._id)) {
      return res.status(403).json({ error: "Only Super Admin can modify their own account" });
    }

    const {
      name = target.name,
      email = target.email,
      password,
      role = target.role,
      jobTitle = target.jobTitle,
      assignedClients,
      isActive = Boolean(target.isActive),
    } = req.body || {};

    const nextRole =
      target.role === "super_admin"
        ? "super_admin"
        : role === "admin" && req.user.role === "super_admin"
        ? "admin"
        : role === "user"
        ? "user"
        : target.role;

    const oldEmail = String(target.email || "").trim().toLowerCase();
    const oldName = String(target.name || "").trim();
    const cleanEmail = String(email || target.email).trim().toLowerCase();
    if (cleanEmail !== oldEmail) {
      const dup = await User.findOne({ email: cleanEmail, _id: { $ne: target._id } }).lean();
      if (dup) {
        return res.status(409).json({ error: "A user with this email already exists" });
      }
    }

    target.name = name.trim();
    target.email = cleanEmail;
    if (password && String(password).trim().length >= 4) {
      target.passwordHash = hashPassword(String(password).trim());
    }
    target.role = nextRole;
    target.jobTitle = jobTitle;
    if (Array.isArray(assignedClients)) target.assignedClients = assignedClients;
    target.isActive = Boolean(isActive);
    await target.save();

    await TeamMember.updateMany(
      { $or: [{ email: oldEmail }, { name: oldName }] },
      { $set: { name: target.name, email: target.email, role: target.jobTitle || "Team Member" } }
    ).catch(() => {});

    if (!target.isActive) {
      await Session.deleteMany({ userId: String(target._id) });
    }

    res.json({ user: formatUser(target) });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete("/:id", async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: "User not found" });
    if (target.role === "super_admin") {
      return res.status(403).json({ error: "Super Admin account cannot be deleted" });
    }
    if (String(target._id) === req.user.id) {
      return res.status(400).json({ error: "Cannot delete your own logged-in account" });
    }
    await User.deleteOne({ _id: target._id });
    await Session.deleteMany({ userId: String(target._id) });
    res.json({ deleted: true, id: String(target._id) });
  } catch (err) {
    next(err);
  }
});
