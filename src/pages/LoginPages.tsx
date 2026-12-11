import { useState } from "react";
import { api, setAuthToken } from "../lib/api";
import { Shield, Users, Zap, ArrowRight, Lock, Mail } from "lucide-react";

type LoginPortalProps = {
  mode: "admin" | "user";
  onSwitchMode: (mode: "admin" | "user") => void;
  onSuccess: (user: any) => void;
};

export function LoginPortal({ mode, onSwitchMode, onSuccess }: LoginPortalProps) {
  const isAdmin = mode === "admin";
  const [email, setEmail] = useState(isAdmin ? "superadmin@bigleap.in" : "priya@bigleap.in");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchPortal(next: "admin" | "user") {
    setError(null);
    setPassword("");
    setEmail(next === "admin" ? "superadmin@bigleap.in" : "priya@bigleap.in");
    onSwitchMode(next);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = isAdmin
        ? await api.adminLogin(email, password)
        : await api.userLogin(email, password);
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err: any) {
      setError(err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  if (isAdmin) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-violet-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-slate-900/90 border border-violet-500/30 rounded-2xl shadow-2xl p-8 text-white space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg">
                <Shield className="h-6 w-6 text-white" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-violet-300">Big Leap OS</div>
                <h1 className="text-xl font-bold text-white">Super Admin / Admin Login</h1>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Restricted executive portal (`/admin/login`). Manage all clients, create team users, assign projects, and configure direct social APIs.
          </p>

          {error && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-red-200 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-300">Admin Email</label>
              <div className="relative mt-1">
                <Mail className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="superadmin@bigleap.in"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white focus:border-violet-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300">Password</label>
              <div className="relative mt-1">
                <Lock className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white focus:border-violet-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 font-semibold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <span>{loading ? "Signing in..." : "Sign In as Super Admin / Admin"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="p-3 rounded-lg bg-slate-800/70 border border-slate-700 text-[11px] text-slate-300 space-y-1">
            <div className="font-semibold text-violet-300">Default Super Admin Credentials</div>
            <div>Email: <code className="text-white">superadmin@bigleap.in</code></div>
            <div>Password: <code className="text-white">Admin@123</code></div>
          </div>

          <div className="pt-2 border-t border-slate-800 text-center">
            <button
              type="button"
              onClick={() => switchPortal("user")}
              className="text-xs text-violet-300 hover:text-white underline-offset-4 hover:underline"
            >
              Team Member? Go to User Login Page (/login) →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50 to-violet-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-md">
            <Users className="h-6 w-6 text-white" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
              <Zap className="h-3 w-3" /> Big Leap OS
            </div>
            <h1 className="text-xl font-bold text-slate-900">Team User Login</h1>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Team Workspace (`/login`). Sign in with credentials created by your Admin to view your assigned projects and tasks.
        </p>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-700">User Email</label>
            <div className="relative mt-1">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@bigleap.in"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Password</label>
            <div className="relative mt-1">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-sm"
          >
            <span>{loading ? "Signing in..." : "Sign In to My Projects"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
          <div className="font-semibold text-slate-800">Sample User Accounts</div>
          <div>• Priya (CRM Masters, Enkay): <code>priya@bigleap.in</code> / <code>User@123</code></div>
          <div>• Arjun (MTOUGH, Client 04): <code>arjun@bigleap.in</code> / <code>User@123</code></div>
        </div>

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => switchPortal("admin")}
            className="text-xs text-indigo-600 hover:text-indigo-800 underline-offset-4 hover:underline"
          >
            Super Admin / Admin? Sign in at Admin Portal (/admin/login) →
          </button>
        </div>
      </div>
    </div>
  );
}
