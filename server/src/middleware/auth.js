import { Session, User } from "../models/index.js";

const lastSeenTouchCache = new Map();

function touchUserActivity(userId) {
  const uid = String(userId || "");
  if (!uid) return;
  const now = Date.now();
  const prev = lastSeenTouchCache.get(uid) || 0;
  if (now - prev < 45000) return;
  lastSeenTouchCache.set(uid, now);
  User.updateOne({ _id: uid }, { $set: { lastSeenAt: new Date(now).toISOString() } }).catch(() => {});
}

export function isAdminUser(user) {
  return Boolean(user && (user.role === "super_admin" || user.role === "admin"));
}

export function canManageStrategy(user) {
  return Boolean(user && (isAdminUser(user) || user.role === "account_manager"));
}

export function canApproveContent(user) {
  return Boolean(
    user && ["super_admin", "admin", "account_manager", "approver", "client"].includes(user.role)
  );
}

export function canAccessClient(user, clientId) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  return Array.isArray(user.assignedClients) && user.assignedClients.includes(clientId);
}

export function formatUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    role: doc.role,
    jobTitle: doc.jobTitle,
    assignedClients: doc.assignedClients || [],
    isActive: Boolean(doc.isActive),
    createdAt: doc.createdAt,
  };
}

export function extractToken(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query?.token === "string" && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return "";
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const session = await Session.findOne({ token, expiresAt: { $gt: new Date() } }).lean();
    if (!session) {
      return res.status(401).json({ error: "Invalid or expired session" });
    }

    const user = await User.findById(session.userId).lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Account inactive or missing" });
    }

    req.user = formatUser(user);
    req.authToken = token;
    touchUserActivity(user._id);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: "Admin / Super Admin access required" });
  }
  next();
}
