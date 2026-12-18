import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { platforms } from "../data/mockData";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import {
  Key,
  Shield,
  Database,
  Save,
  Building2,
  Check,
  Cloud,
  Plus,
  Pencil,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";

function formatStorageBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function Settings() {
  const [agency, setAgency] = useState<any>({
    agencyName: "Big Leap Digital",
    agencyOwner: "Vipul Sharma",
    timezone: "Asia/Kolkata",
    currency: "INR",
    aiMode: "hybrid",
    openaiModel: "gpt-4o-mini",
    claudeModel: "claude-3-5-sonnet-latest",
  });
  const [keys, setKeys] = useState<any>({});
  const [flags, setFlags] = useState<any>({});
  const [smtpStatus, setSmtpStatus] = useState<any>(null);
  const [usage, setUsage] = useState<any>(null);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [cloudStatus, setCloudStatus] = useState<any>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [migratingCloud, setMigratingCloud] = useState(false);
  const [savingKeys, setSavingKeys] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [cleanGridFsAfter, setCleanGridFsAfter] = useState(true);
  const [migrationSummary, setMigrationSummary] = useState<any>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<any | null>(null);
  const [memberForm, setMemberForm] = useState({ name: "", role: "Social Media Executive", email: "" });

  async function refreshCloudStatus() {
    setCloudLoading(true);
    try {
      const st = await api.getCloudinaryStatus();
      setCloudStatus(st);
    } catch {
      // ignore if endpoint unavailable
    } finally {
      setCloudLoading(false);
    }
  }

  async function loadSettings() {
    const [res, teamRes, usageRes, cloudRes] = await Promise.all([
      api.getSettings(),
      api.getTeam(),
      api.getAiUsage().catch(() => null),
      api.getCloudinaryStatus().catch(() => null),
    ]);
    if (res.agencyConfig) setAgency((prev: any) => ({ ...prev, ...res.agencyConfig }));
    if (res.apiKeysMasked) setKeys(res.apiKeysMasked);
    if (res.configuredFlags) setFlags(res.configuredFlags);
    if (res.smtpStatus) setSmtpStatus(res.smtpStatus);
    if (usageRes) setUsage(usageRes);
    if (cloudRes) setCloudStatus(cloudRes);
    setTeamMembers(teamRes.teamMembers || []);
  }

  useEffect(() => {
    loadSettings().catch(() => {});
  }, []);

  useWorkspaceSync(["settings", "users"], () => {
    api.getTeam().then((r) => setTeamMembers(r.teamMembers || [])).catch(() => {});
    api.getAiUsage().then((u) => setUsage(u)).catch(() => {});
    void refreshCloudStatus();
  });

  useEffect(() => {
    if (!cloudStatus?.migration?.inProgress) return;
    const id = window.setInterval(() => {
      refreshCloudStatus();
    }, 3000);
    return () => window.clearInterval(id);
  }, [cloudStatus?.migration?.inProgress]);

  async function handleSaveAgency() {
    await api.saveAgencySettings(agency);
    setSavedMsg("Agency configuration saved.");
  }

  async function handleSaveKeys(e: React.FormEvent) {
    e.preventDefault();
    setSavingKeys(true);
    setVaultFeedback(null);
    try {
      const payload = {
        ...keys,
        smtpPort: String(keys.smtpPort || "587").trim(),
      };
      const res = await api.saveApiKeys(payload);
      const smtpReady = Boolean(res?.smtpStatus?.configured);
      const missingList = Array.isArray(res?.smtpStatus?.missing) ? res.smtpStatus.missing : [];
      const smtpNote = smtpReady
        ? " SMTP email delivery is Ready!"
        : missingList.length > 0 && (payload.smtpHost || payload.smtpUser || payload.smtpPass)
        ? ` Note: SMTP still missing ${missingList.join(", ")}.`
        : "";
      const msg = res?.migrationStarted
        ? `API keys & Cloudinary saved!${smtpNote} Existing MongoDB media is moving to Cloudinary automatically.`
        : `Encrypted API keys saved to backend vault.${smtpNote}`;
      setSavedMsg(msg);
      setVaultFeedback({ ok: missingList.length === 0 || !(payload.smtpHost || payload.smtpUser || payload.smtpPass), text: msg });
      await loadSettings();
      if (res?.migrationStarted) {
        window.setTimeout(() => {
          refreshCloudStatus().catch(() => {});
        }, 3000);
      }
    } catch (err: any) {
      const errMsg = err?.message || "Failed to save API keys.";
      setVaultFeedback({ ok: false, text: errMsg });
      setSavedMsg(errMsg);
    } finally {
      setSavingKeys(false);
    }
  }

  async function handleTestSmtp() {
    setTestingSmtp(true);
    setVaultFeedback(null);
    try {
      const res = await api.testSmtpEmail({
        toEmail: keys.smtpUser || undefined,
        brevoApiKey: keys.brevoApiKey || "",
        resendApiKey: keys.resendApiKey || "",
        smtpHost: keys.smtpHost || "",
        smtpPort: String(keys.smtpPort || "587"),
        smtpUser: keys.smtpUser || "",
        smtpPass: keys.smtpPass || "",
        smtpFrom: keys.smtpFrom || "",
      });
      const via = res.provider ? ` via ${res.provider.toUpperCase()}` : "";
      const msg = `Test email sent to ${res.recipient}${via}! Email delivery verified & saved for Forgot Password resets.`;
      setVaultFeedback({ ok: true, text: msg });
      setSavedMsg(msg);
      await loadSettings();
    } catch (err: any) {
      const errMsg = err?.message || "SMTP test failed. Check your SMTP Host, Port, Username, and App Password.";
      setVaultFeedback({ ok: false, text: errMsg });
      setSavedMsg(errMsg);
    } finally {
      setTestingSmtp(false);
    }
  }

  async function handleMigrateToCloudinary() {
    setMigratingCloud(true);
    setMigrationSummary(null);
    try {
      const res = await api.migrateToCloudinary(cleanGridFsAfter);
      if (res.summary) setMigrationSummary(res.summary);
      if (res.usage || res.gridfs || res.mongoStats || res.migration) {
        setCloudStatus((prev: any) => ({
          ...(prev || {}),
          usage: res.usage ?? prev?.usage,
          gridfs: res.gridfs ?? prev?.gridfs,
          mongoStats: res.mongoStats ?? prev?.mongoStats,
          migration: res.migration ?? prev?.migration,
        }));
      }
      setSavedMsg(
        res.inProgress || res.migration?.inProgress
          ? "Background migration started — progress auto-updates every 3 seconds (zero timeout, zero data loss)."
          : "Cloudinary migration completed cleanly without deleting active project data."
      );
    } catch (err: any) {
      setSavedMsg(err?.message || "Cloudinary migration failed.");
    } finally {
      setMigratingCloud(false);
    }
  }

  function openAddMember() {
    setEditingMember(null);
    setMemberForm({ name: "", role: "Social Media Executive", email: "" });
    setMemberModalOpen(true);
  }

  function openEditMember(m: any) {
    setEditingMember(m);
    setMemberForm({ name: m.name, role: m.role, email: m.email || "" });
    setMemberModalOpen(true);
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    if (editingMember) {
      await api.updateTeamMember(editingMember.id, memberForm);
      setSavedMsg(`Updated team member "${memberForm.name}".`);
    } else {
      await api.createTeamMember(memberForm);
      setSavedMsg(`Added team member "${memberForm.name}".`);
    }
    setMemberModalOpen(false);
    await loadSettings();
  }

  async function handleDeleteMember(id: number) {
    if (!window.confirm("Remove this team member?")) return;
    await api.deleteTeamMember(id);
    setSavedMsg("Team member removed.");
    await loadSettings();
  }

  return (
    <div className="p-8 space-y-6">
      {savedMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span className="flex items-center gap-2"><Check className="h-4 w-4" />{savedMsg}</span>
          <button onClick={() => setSavedMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <Card>
        <CardHeader
          title="Agency Settings"
          subtitle="Big Leap Social Media Agency"
          action={<Button size="sm" icon={Save} onClick={handleSaveAgency}>Save Changes</Button>}
        />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Agency Name</label>
            <input
              value={agency.agencyName || ""}
              onChange={(e) => setAgency({ ...agency, agencyName: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Agency Owner</label>
            <input
              value={agency.agencyOwner || ""}
              onChange={(e) => setAgency({ ...agency, agencyOwner: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Timezone</label>
            <select
              value={agency.timezone || "Asia/Kolkata"}
              onChange={(e) => setAgency({ ...agency, timezone: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Default currency</label>
            <select
              value={agency.currency || "INR"}
              onChange={(e) => setAgency({ ...agency, currency: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              <option value="INR">INR – Indian Rupee</option>
              <option value="USD">USD – US Dollar</option>
              <option value="EUR">EUR – Euro</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">AI Text Orchestration Mode</label>
            <select
              value={agency.aiMode || "hybrid"}
              onChange={(e) => setAgency({ ...agency, aiMode: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              <option value="hybrid">Hybrid (OpenAI research/strategy + Claude copy/review)</option>
              <option value="openai_only">OpenAI Only (every text workflow)</option>
              <option value="claude_only">Claude Only (every text workflow)</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">OpenAI Model</label>
              <input
                value={agency.openaiModel || "gpt-4o-mini"}
                onChange={(e) => setAgency({ ...agency, openaiModel: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Claude Model</label>
              <input
                value={agency.claudeModel || "claude-3-5-sonnet-latest"}
                onChange={(e) => setAgency({ ...agency, claudeModel: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </Card>

      {usage && (
        <Card>
          <CardHeader
            title="AI Provider Telemetry & Client Budgets"
            subtitle={`Active routing mode: ${usage.orchestration?.aiMode || "hybrid"} • ${usage.totalRuns || 0} logged jobs`}
          />
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <div className="font-bold text-slate-700 uppercase">By Provider</div>
              {(usage.byProvider || []).map((p: any) => (
                <div key={p.provider} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="font-semibold text-slate-900">{p.provider}</span>
                  <span>{p.runs} runs • {p.avgLatencyMs}ms avg • ₹{p.totalCostInr}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="font-bold text-slate-700 uppercase">Per-Client Spend vs Budget</div>
              {(usage.byClient || []).slice(0, 6).map((c: any) => (
                <div key={c.clientId} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="font-semibold text-slate-900">{c.clientName}</span>
                  <span>{c.runs} runs • ₹{c.spendInr} / ₹{c.budgetInr} ({c.budgetPct}%)</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="AI & Notification API Vault"
          subtitle="Encrypted with AES-256-GCM on Node.js backend (Social platform tokens are configured per client on the Publishing page)"
          action={<Badge color="green">{Object.values(flags).filter(Boolean).length} configured</Badge>}
        />
        <form onSubmit={handleSaveKeys} className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>OpenAI API Key (Copywriting & Images)</span>
              <Badge color={flags.openai ? "green" : "slate"}>{flags.openai ? "Set" : "Not set"}</Badge>
            </label>
            <input
              type="password"
              value={keys.openaiApiKey || ""}
              onChange={(e) => setKeys({ ...keys, openaiApiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>Anthropic Claude API Key (Calendar & QC)</span>
              <Badge color={flags.claude ? "green" : "slate"}>{flags.claude ? "Set" : "Not set"}</Badge>
            </label>
            <input
              type="password"
              value={keys.anthropicApiKey || ""}
              onChange={(e) => setKeys({ ...keys, anthropicApiKey: e.target.value })}
              placeholder="sk-ant-..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>xAI Grok API Key (Research & Auto-Approval)</span>
              <Badge color={flags.grok ? "green" : "slate"}>{flags.grok ? "Set" : "Not set"}</Badge>
            </label>
            <input
              type="password"
              value={keys.xaiGrokApiKey || ""}
              onChange={(e) => setKeys({ ...keys, xaiGrokApiKey: e.target.value })}
              placeholder="xai-..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>WhatsApp Business Cloud Token</span>
              <Badge color={flags.whatsapp ? "green" : "slate"}>{flags.whatsapp ? "Set" : "Optional"}</Badge>
            </label>
            <input
              type="password"
              value={keys.whatsappToken || ""}
              onChange={(e) => setKeys({ ...keys, whatsappToken: e.target.value })}
              placeholder="EAAG..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">WhatsApp Phone Number ID</label>
            <input
              value={keys.whatsappPhoneId || ""}
              onChange={(e) => setKeys({ ...keys, whatsappPhoneId: e.target.value })}
              placeholder="1092837465..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2 pt-3 mt-1 border-t border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Email Delivery (Approvals & Forgot Password Reset)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setKeys((prev: any) => ({
                      ...prev,
                      smtpHost: "smtp.hostinger.com",
                      smtpPort: "465",
                    }))
                  }
                  className="px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold"
                >
                  Use Hostinger Preset (smtp.hostinger.com : 465)
                </button>
                <Badge color={flags.smtp ? "green" : smtpStatus?.missing?.length && (keys.smtpUser || keys.smtpHost || keys.smtpPass) ? "amber" : "slate"}>
                  {flags.smtp
                    ? smtpStatus?.httpsProvider
                      ? `Ready via ${String(smtpStatus.httpsProvider).toUpperCase()} (${smtpStatus?.source === "env" ? "Env" : "Vault"})`
                      : `Ready (${smtpStatus?.source === "env" ? "Env" : "Vault"})`
                    : smtpStatus?.missing?.length && (keys.smtpUser || keys.smtpHost || keys.smtpPass)
                    ? `Missing: ${smtpStatus.missing.join(", ")}`
                    : "Not Set"}
                </Badge>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              <strong>Render Free Note:</strong> Render Free web services block outbound SMTP ports <code>465</code> & <code>587</code> (Connection timeout). For instant free email delivery over HTTPS (port <code>443</code>), paste a free <strong>Brevo API Key</strong> (300/day, verify any sender email in 1 click) or <strong>Resend API Key</strong> below.
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>Brevo API Key (Recommended for Render Free • HTTPS 443)</span>
              <Badge color={flags.brevo ? "green" : "slate"}>{flags.brevo ? "Set" : "Optional"}</Badge>
            </label>
            <input
              type="password"
              value={keys.brevoApiKey || ""}
              onChange={(e) => setKeys({ ...keys, brevoApiKey: e.target.value })}
              placeholder="xkeysib-..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>Resend API Key (Alternative • HTTPS 443)</span>
              <Badge color={flags.resend ? "green" : "slate"}>{flags.resend ? "Set" : "Optional"}</Badge>
            </label>
            <input
              type="password"
              value={keys.resendApiKey || ""}
              onChange={(e) => setKeys({ ...keys, resendApiKey: e.target.value })}
              placeholder="re_..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP Host</label>
            <input
              value={keys.smtpHost || ""}
              onChange={(e) => setKeys({ ...keys, smtpHost: e.target.value })}
              placeholder="smtp.hostinger.com or smtp.gmail.com"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP Port</label>
            <input
              value={keys.smtpPort || "587"}
              onChange={(e) => setKeys({ ...keys, smtpPort: e.target.value })}
              placeholder="465 (SSL) or 587 (TLS)"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP Username / Email</label>
            <input
              value={keys.smtpUser || ""}
              onChange={(e) => setKeys({ ...keys, smtpUser: e.target.value })}
              placeholder="you@yourdomain.com"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP App Password</label>
            <input
              type="password"
              value={keys.smtpPass || ""}
              onChange={(e) => setKeys({ ...keys, smtpPass: e.target.value })}
              placeholder="SMTP password or app password"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP From Address</label>
            <input
              value={keys.smtpFrom || ""}
              onChange={(e) => setKeys({ ...keys, smtpFrom: e.target.value })}
              placeholder="Big Leap <approvals@yourdomain.com>"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2 pt-3 mt-1 border-t border-slate-200">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide flex items-center justify-between mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Cloud className="h-4 w-4 text-sky-600" />
                Cloudinary Cloud Storage (Images, Videos & Chat Media)
              </span>
              <Badge color={flags.cloudinary ? "green" : "slate"}>
                {flags.cloudinary ? "Connected" : "Not configured"}
              </Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Cloud Name</label>
                <input
                  value={keys.cloudinaryCloudName || ""}
                  onChange={(e) => setKeys({ ...keys, cloudinaryCloudName: e.target.value })}
                  placeholder="e.g. pa37nwp9"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Cloudinary API Key</label>
                <input
                  value={keys.cloudinaryApiKey || ""}
                  onChange={(e) => setKeys({ ...keys, cloudinaryApiKey: e.target.value })}
                  placeholder="8376..."
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Cloudinary API Secret</label>
                <input
                  type="password"
                  value={keys.cloudinaryApiSecret || ""}
                  onChange={(e) => setKeys({ ...keys, cloudinaryApiSecret: e.target.value })}
                  placeholder="Secret..."
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
                />
              </div>
            </div>
          </div>
          {vaultFeedback && (
            <div
              className={`md:col-span-2 p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                vaultFeedback.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              <span>{vaultFeedback.text}</span>
              <button type="button" onClick={() => setVaultFeedback(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleTestSmtp}
              disabled={testingSmtp || savingKeys}
              className="px-4 py-2 rounded-lg text-sm font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {testingSmtp ? "Testing & Saving SMTP..." : "Send Test Email (Verify SMTP)"}
            </button>
            <button
              type="submit"
              disabled={savingKeys || testingSmtp}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Key className="h-4 w-4" />
              {savingKeys ? "Saving..." : "Save Encrypted API Keys"}
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Cloudinary Storage & Auto-Offload Watchdog"
          subtitle="New chat images, videos, logos & AI media auto-upload to Cloudinary; if MongoDB Atlas reaches 80%, files & old logs auto-offload to Cloudinary"
          action={
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={refreshCloudStatus} disabled={cloudLoading}>
              {cloudLoading ? "Checking..." : "Refresh Storage"}
            </Button>
          }
        />
        <div className="p-5 space-y-4 text-xs">
          {cloudStatus?.mongoStats?.ok && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-violet-600" />
                  <span className="text-[11px] font-bold uppercase text-slate-700">
                    MongoDB Atlas Storage (512 MB Free Limit • Auto-Offload at ≥ 80%)
                  </span>
                </div>
                <span className="font-bold text-slate-900">
                  {formatStorageBytes(cloudStatus.mongoStats.effectiveUsedBytes || cloudStatus.mongoStats.totalUsedBytes)} / 512 MB (
                  {cloudStatus.mongoStats.usedPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    cloudStatus.mongoStats.usedPct > 75
                      ? "bg-rose-500"
                      : cloudStatus.mongoStats.usedPct > 45
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(2, cloudStatus.mongoStats.usedPct || 0))}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-600">
                <span>
                  Text & App Collections: <b className="text-slate-900">{formatStorageBytes(cloudStatus.mongoStats.textAndAppBytes)}</b>
                </span>
                <span>
                  MongoDB GridFS Media/Files:{" "}
                  <b className={cloudStatus.mongoStats.mediaGridFsBytes > 5 * 1024 * 1024 ? "text-rose-600" : "text-emerald-700"}>
                    {formatStorageBytes(cloudStatus.mongoStats.mediaGridFsBytes)}
                  </b>
                </span>
              </div>
              {Array.isArray(cloudStatus.mongoStats.topCollections) && cloudStatus.mongoStats.topCollections.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {cloudStatus.mongoStats.topCollections.slice(0, 6).map((col: any) => (
                    <span
                      key={col.name}
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono ${
                        col.isGridFsMedia
                          ? "bg-amber-50 border-amber-200 text-amber-800"
                          : "bg-white border-slate-200 text-slate-600"
                      }`}
                    >
                      {col.name}: {formatStorageBytes(col.dataBytes)} ({col.count})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase text-slate-500">Cloudinary Quota</div>
              {cloudStatus?.usage?.ok ? (
                <div className="mt-1.5 space-y-1">
                  <div className="text-sm font-bold text-slate-900">
                    {cloudStatus.usage.creditsUsed} / {cloudStatus.usage.creditsLimit} Credits ({cloudStatus.usage.creditsUsedPct}%)
                  </div>
                  <div className="text-slate-600">
                    Cloud: <span className="font-mono font-semibold">{cloudStatus.cloudName}</span> • Storage:{" "}
                    {formatStorageBytes(cloudStatus.usage.storageBytes)}
                  </div>
                </div>
              ) : (
                <div className="mt-1.5 text-slate-500">
                  {cloudStatus?.configured
                    ? cloudStatus?.usage?.error || "Connected (refresh to view quota)"
                    : "Save your Cloudinary Cloud Name, API Key, and API Secret above."}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase text-slate-500">MongoDB GridFS Media Queue</div>
              <div className="mt-1.5 space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  {cloudStatus?.gridfs?.totalFiles ?? 0} files ({formatStorageBytes(cloudStatus?.gridfs?.totalBytes || 0)})
                </div>
                <div className="text-slate-600">
                  Chat: {cloudStatus?.gridfs?.buckets?.chat_files?.count ?? 0} • Media:{" "}
                  {cloudStatus?.gridfs?.buckets?.media_files?.count ?? 0} • Client:{" "}
                  {cloudStatus?.gridfs?.buckets?.client_files?.count ?? 0}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col justify-between gap-2">
              <label className="inline-flex items-start gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={cleanGridFsAfter}
                  onChange={(e) => setCleanGridFsAfter(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Clean up duplicate MongoDB media chunks only after verifying Cloudinary uploads (Zero Data Loss)</span>
              </label>
              <Button
                size="sm"
                icon={UploadCloud}
                onClick={handleMigrateToCloudinary}
                disabled={migratingCloud || Boolean(cloudStatus?.migration?.inProgress) || !cloudStatus?.configured}
              >
                {migratingCloud || cloudStatus?.migration?.inProgress
                  ? "Migrating in Background..."
                  : "Move Old MongoDB Media → Cloudinary"}
              </Button>
            </div>
          </div>

          {cloudStatus?.migration?.inProgress && cloudStatus?.migration?.liveProgress && (
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900">
              Background Migration Live — Chat:{" "}
              <b>{cloudStatus.migration.liveProgress.migratedChatFiles}</b>, Post Media:{" "}
              <b>{cloudStatus.migration.liveProgress.migratedPostMedia}</b>, Client Files:{" "}
              <b>{cloudStatus.migration.liveProgress.migratedClientFiles}</b>, Freed MongoDB GridFS:{" "}
              <b>{cloudStatus.migration.liveProgress.freedGridFsEntries}</b>
            </div>
          )}

          {migrationSummary && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
              <div>
                Migrated — Chat Files: <b>{migrationSummary.migratedChatFiles}</b>, Post Media:{" "}
                <b>{migrationSummary.migratedPostMedia}</b>, History Versions:{" "}
                <b>{migrationSummary.migratedContentVersions ?? 0}</b>, Client Files:{" "}
                <b>{migrationSummary.migratedClientFiles}</b>, Freed MongoDB GridFS:{" "}
                <b>{migrationSummary.freedGridFsEntries}</b>, Failed: <b>{migrationSummary.failed}</b>
              </div>
              {Array.isArray(migrationSummary.errors) && migrationSummary.errors.length > 0 && (
                <div className="text-[11px] text-rose-700 font-mono bg-rose-50 border border-rose-200 rounded p-2">
                  {migrationSummary.errors.slice(0, 5).map((e: string, idx: number) => (
                    <div key={idx}>{e}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Direct Publishing Platforms" subtitle="All 8 ContentOS destinations via official REST APIs" />
          <div className="p-5 space-y-2">
            {platforms.map((p) => (
              <div key={p.name} className="flex items-center justify-between p-3 rounded-lg border border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-md flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: p.color }}>
                    {p.name === "LinkedIn" ? "in" : p.name === "LinkedIn Personal" ? "iP" : p.name === "Instagram" ? "IG" : p.name === "Facebook" ? "f" : p.name === "Threads" ? "@" : p.name === "X" ? "X" : p.name === "YouTube" ? "▶" : "G"}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                    <div className="text-[11px] text-slate-500">{p.description}</div>
                  </div>
                </div>
                <Badge color="green">API Ready</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Team Members"
            subtitle="Add, edit or remove team members"
            action={<Button size="sm" icon={Plus} onClick={openAddMember}>Add Member</Button>}
          />
          <div className="p-5 space-y-3">
            {teamMembers.map((m) => (
              <div key={m.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50">
                <div className="h-10 w-10 rounded-full bg-gradient-to-br from-violet-400 to-indigo-500 flex items-center justify-center text-white text-xs font-bold">
                  {m.avatar}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{m.name}</div>
                  <div className="text-[11px] text-slate-500">{m.role}{m.email ? ` • ${m.email}` : ""}</div>
                </div>
                <button onClick={() => openEditMember(m)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => handleDeleteMember(m.id)} className="p-1.5 rounded text-red-500 hover:bg-red-50">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Data & Security" action={<Shield className="h-4 w-4 text-violet-500" />} />
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg border border-slate-200">
            <Shield className="h-5 w-5 text-violet-500 mb-2" />
            <div className="text-sm font-semibold text-slate-900">Encrypted credentials</div>
            <div className="text-xs text-slate-500 mt-1">API keys stored with AES-256-GCM in SQLite vault, never exposed in frontend code.</div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200">
            <Database className="h-5 w-5 text-violet-500 mb-2" />
            <div className="text-sm font-semibold text-slate-900">Per-client isolation</div>
            <div className="text-xs text-slate-500 mt-1">Each client's AI brain and social tokens are isolated by client_id.</div>
          </div>
          <div className="p-4 rounded-lg border border-slate-200">
            <Building2 className="h-5 w-5 text-violet-500 mb-2" />
            <div className="text-sm font-semibold text-slate-900">Audit logs</div>
            <div className="text-xs text-slate-500 mt-1">Every publishing attempt, retry, and approval decision is recorded in publishing_logs.</div>
          </div>
        </div>
      </Card>

      {memberModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingMember ? "Edit Team Member" : "Add Team Member"}
              </h3>
              <button onClick={() => setMemberModalOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveMember} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Full Name</label>
                <input
                  required
                  value={memberForm.name}
                  onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Role</label>
                <input
                  required
                  value={memberForm.role}
                  onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setMemberModalOpen(false)}>Cancel</Button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold">
                  Save Member
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
