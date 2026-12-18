import { cn } from "../utils/cn";
import { ReactNode } from "react";

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "bg-white rounded-2xl border border-slate-200/85 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_4px_12px_rgba(15,23,42,0.02)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between px-5 py-4 border-b border-slate-100/90">
      <div>
        <h3 className="text-sm font-semibold tracking-tight text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, color, trend }: {
  label: string; value: string | number; icon: any; color: string; trend?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-md hover:border-slate-300/80 transition-all">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums tracking-tight">{value}</div>
          {trend && <div className="text-xs text-emerald-600 mt-1 font-medium">{trend}</div>}
        </div>
        <div
          className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${color}15`, color }}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export function Badge({ children, color = "slate" }: { children: ReactNode; color?: string }) {
  const colors: Record<string, string> = {
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    violet: "bg-violet-50 text-violet-700 border-violet-200",
    teal: "bg-teal-50 text-teal-700 border-teal-200",
  };
  return (
    <span className={cn("inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full border", colors[color] || colors.slate)}>
      {children}
    </span>
  );
}

export function ProgressBar({ value, color = "#6366f1", height = 6 }: { value: number; color?: string; height?: number }) {
  return (
    <div className="w-full bg-slate-100 rounded-full overflow-hidden" style={{ height }}>
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${Math.min(100, value)}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function PlatformIcon({ platform, size = 16 }: { platform: string; size?: number }) {
  const map: Record<string, { bg: string; label: string }> = {
    "LinkedIn": { bg: "#0a66c2", label: "in" },
    "LinkedIn Personal": { bg: "#004182", label: "iP" },
    "Instagram": { bg: "linear-gradient(135deg,#f59e0b,#ec4899,#8b5cf6)", label: "IG" },
    "Facebook": { bg: "#1877f2", label: "f" },
    "X": { bg: "#0f172a", label: "X" },
    "YouTube": { bg: "#dc2626", label: "▶" },
    "Threads": { bg: "#171717", label: "@" },
    "Google Business": { bg: "#16a34a", label: "G" },
  };
  const style = map[platform] || { bg: "#64748b", label: "?" };
  return (
    <span
      className="inline-flex items-center justify-center rounded-md text-white font-bold text-[9px] shrink-0"
      style={{ background: style.bg, width: size + 10, height: size + 10, fontSize: size * 0.65 }}
    >
      {style.label}
    </span>
  );
}

export function Button({ children, variant = "primary", size = "md", onClick, className, icon: Icon, disabled, type = "button" }: {
  children?: ReactNode; variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md"; onClick?: () => void; className?: string; icon?: any; disabled?: boolean; type?: "button" | "submit" | "reset";
}) {
  const variants = {
    primary:
      "bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-700 hover:to-indigo-700 shadow-sm shadow-indigo-500/20",
    secondary: "bg-white text-slate-700 border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 shadow-2xs",
    ghost: "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900",
    danger: "bg-red-600 text-white hover:bg-red-700 shadow-sm shadow-red-500/20",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-500/20",
  };
  const sizes = { sm: "px-2.5 py-1.5 text-xs", md: "px-3.5 py-2 text-sm" };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-medium rounded-xl transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
}
