import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Check, Eye, EyeOff, KeyRound, Shield, User, X } from "lucide-react";

export function AccountProfileModal({
  open,
  user,
  initialTab = "profile",
  onClose,
  onUpdated,
}: {
  open: boolean;
  user: any;
  initialTab?: "profile" | "password";
  onClose: () => void;
  onUpdated?: (nextUser: any) => void;
}) {
  const [tab, setTab] = useState<"profile" | "password">(initialTab);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConf, setShowConf] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setName(user?.name || "");
    setEmail(user?.email || "");
    setJobTitle(user?.jobTitle || "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setNotice(null);
  }, [open, initialTab, user]);

  if (!open) return null;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      setNotice({ type: "err", text: "Username / Display Name kam se kam 2 characters ka hona chahiye." });
      return;
    }
    setSavingProfile(true);
    setNotice(null);
    try {
      const res = await api.updateMyProfile({
        name: name.trim(),
        email: email.trim(),
        jobTitle: jobTitle.trim(),
      });
      if (res?.user) {
        onUpdated?.(res.user);
        window.dispatchEvent(new CustomEvent("bigleap:user-updated", { detail: res.user }));
      }
      setNotice({ type: "ok", text: "Username aur profile successfully update ho gaya!" });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Profile update nahi ho saka." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword) {
      setNotice({ type: "err", text: "Apna current password enter karein." });
      return;
    }
    if (newPassword.trim().length < 4) {
      setNotice({ type: "err", text: "Naya password kam se kam 4 characters ka hona chahiye." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ type: "err", text: "New Password aur Confirm Password match nahi kar rahe." });
      return;
    }
    setSavingPassword(true);
    setNotice(null);
    try {
      await api.changeMyPassword({
        currentPassword,
        newPassword: newPassword.trim(),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice({ type: "ok", text: "Password change ho gaya! Agli login mein naya password use karein." });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Password change nahi ho saka." });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
              {user?.role === "super_admin" || user?.role === "admin" ? (
                <Shield className="h-4 w-4" />
              ) : (
                <User className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">My Account Settings</div>
              <div className="text-[11px] text-slate-300 truncate">{user?.email}</div>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white p-1">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3 border-b border-slate-200 flex gap-2 bg-slate-50">
          <button
            type="button"
            onClick={() => {
              setTab("profile");
              setNotice(null);
            }}
            className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 transition-colors ${
              tab === "profile"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Username & Profile
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("password");
              setNotice(null);
            }}
            className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 transition-colors ${
              tab === "password"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>
        </div>

        <div className="p-5 space-y-4">
          {notice && (
            <div
              className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 border ${
                notice.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {notice.type === "ok" && <Check className="h-4 w-4 shrink-0" />}
              <span>{notice.text}</span>
            </div>
          )}

          {tab === "profile" ? (
            <form onSubmit={handleSaveProfile} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Username / Display Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Login Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@agency.com"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Job Title / Designation</label>
                <input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Digital Marketing Executive"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingProfile ? "Saving..." : "Save Username & Profile"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSavePassword} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Current Password *</label>
                <div className="relative mt-1">
                  <input
                    type={showCur ? "text" : "password"}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCur((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showCur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">New Password *</label>
                <div className="relative mt-1">
                  <input
                    type={showNew ? "text" : "password"}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 4 characters"
                    className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Confirm New Password *</label>
                <div className="relative mt-1">
                  <input
                    type={showConf ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConf((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showConf ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingPassword ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
