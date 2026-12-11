import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { platforms } from "../data/mockData";
import { api } from "../lib/api";
import { Key, Shield, Database, Save, Building2, Check, Plus, Pencil, Trash2, X } from "lucide-react";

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
  const [usage, setUsage] = useState<any>(null);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<any | null>(null);
  const [memberForm, setMemberForm] = useState({ name: "", role: "Social Media Executive", email: "" });

  async function loadSettings() {
    const [res, teamRes, usageRes] = await Promise.all([api.getSettings(), api.getTeam(), api.getAiUsage().catch(() => null)]);
    if (res.agencyConfig) setAgency((prev: any) => ({ ...prev, ...res.agencyConfig }));
    if (res.apiKeysMasked) setKeys(res.apiKeysMasked);
    if (res.configuredFlags) setFlags(res.configuredFlags);
    if (usageRes) setUsage(usageRes);
    setTeamMembers(teamRes.teamMembers || []);
  }

  useEffect(() => {
    loadSettings().catch(() => {});
  }, []);

  async function handleSaveAgency() {
    await api.saveAgencySettings(agency);
    setSavedMsg("Agency configuration saved.");
  }

  async function handleSaveKeys(e: React.FormEvent) {
    e.preventDefault();
    await api.saveApiKeys(keys);
    setSavedMsg("Encrypted API keys saved to backend vault.");
    await loadSettings();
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
          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
              <span>SMTP Host (Approval Emails)</span>
              <Badge color={flags.smtp ? "green" : "slate"}>{flags.smtp ? "Set" : "Optional"}</Badge>
            </label>
            <input
              value={keys.smtpHost || ""}
              onChange={(e) => setKeys({ ...keys, smtpHost: e.target.value })}
              placeholder="smtp.gmail.com or smtp.zoho.in"
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">SMTP Port</label>
            <input
              value={keys.smtpPort || "587"}
              onChange={(e) => setKeys({ ...keys, smtpPort: e.target.value })}
              placeholder="587"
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
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white inline-flex items-center gap-1.5"
            >
              <Key className="h-4 w-4" />
              Save Encrypted API Keys
            </button>
          </div>
        </form>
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
