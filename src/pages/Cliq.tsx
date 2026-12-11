import { useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon } from "../components/ui";
import { morningBrief, botCommands, tasks } from "../data/mockData";
import { api } from "../lib/api";
import { Send, Bot, User, AlertTriangle, Clock, CheckSquare, Radio, MessageSquare, Zap } from "lucide-react";

type Msg = {
  id: number;
  from: "bot" | "user";
  type: "text" | "briefing" | "pending" | "help" | "status";
  content: string;
  data?: any;
};

export function Cliq() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 1,
      from: "bot",
      type: "text",
      content: `👋 ${morningBrief.greeting} I'm the Big Leap Social Bot connected to the live Node.js backend. Type /today to see your briefing, /publishing for queue status, or /help for all commands.`,
    },
  ]);
  const [input, setInput] = useState("");

  async function runCommand(cmd: string) {
    const userMsg: Msg = { id: Date.now(), from: "user", type: "text", content: cmd };
    setMessages((m) => [...m, userMsg]);
    try {
      const res = await api.runCliqCommand(cmd);
      const reply: Msg = {
        id: Date.now() + 1,
        from: "bot",
        type: res.type || "text",
        content: res.content || "",
        data: res.data,
      };
      setMessages((m) => [...m, reply]);
    } catch (err: any) {
      setMessages((m) => [
        ...m,
        { id: Date.now() + 1, from: "bot", type: "text", content: `Error: ${err.message}` },
      ]);
    }
  }

  function handleSend() {
    if (!input.trim()) return;
    const cmd = input;
    setInput("");
    runCommand(cmd);
  }

  function renderContent(m: Msg) {
    if (m.type === "briefing") {
      const b = m.data;
      return (
        <div className="space-y-3">
          <div className="font-semibold text-slate-900">{b.greeting} Here is today's live action plan.</div>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded-lg bg-blue-50 border border-blue-100 p-2 text-center">
              <div className="text-lg font-bold text-blue-700">{b.tasksToday}</div>
              <div className="text-[10px] text-blue-600 font-medium">Open Tasks</div>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-100 p-2 text-center">
              <div className="text-lg font-bold text-amber-700">{b.pendingApprovals}</div>
              <div className="text-[10px] text-amber-600 font-medium">Pending</div>
            </div>
            <div className="rounded-lg bg-violet-50 border border-violet-100 p-2 text-center">
              <div className="text-lg font-bold text-violet-700">{b.scheduledPosts}</div>
              <div className="text-[10px] text-violet-600 font-medium">Scheduled</div>
            </div>
            <div className="rounded-lg bg-red-50 border border-red-100 p-2 text-center">
              <div className="text-lg font-bold text-red-700">{b.overdueTasks}</div>
              <div className="text-[10px] text-red-600 font-medium">High Priority</div>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-500 tracking-wide mb-1.5">Priority tasks</div>
            {(b.priorities || []).map((p: string, i: number) => (
              <div key={i} className="flex items-center gap-2 text-sm py-1">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span className="text-slate-700">{p}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (m.type === "pending") {
      return (
        <div className="space-y-2">
          <div className="font-semibold text-slate-900">⏳ Pending client approvals ({m.data.length})</div>
          {m.data.map((p: any) => (
            <div key={p.id} className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-md">
              <PlatformIcon platform={p.platform} size={12} />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-800 truncate">{p.topic}</div>
                <div className="text-[10px] text-slate-500">{p.clientName} • {p.id}</div>
              </div>
              <Badge color="amber">Awaiting</Badge>
            </div>
          ))}
        </div>
      );
    }
    if (m.type === "help") {
      return (
        <div className="space-y-1">
          <div className="font-semibold text-slate-900 mb-2">Available commands</div>
          {m.data.map((c: any) => (
            <div key={c.cmd} className="flex items-center gap-3 text-sm">
              <code className="text-violet-700 font-mono text-xs font-semibold bg-violet-50 px-1.5 py-0.5 rounded">{c.cmd}</code>
              <span className="text-slate-600 text-xs">{c.desc}</span>
            </div>
          ))}
        </div>
      );
    }
    if (m.type === "status") {
      return (
        <div className="space-y-2">
          <div className="font-semibold text-slate-900">Client status: {m.data.client}</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-50 rounded p-2">
              <div className="text-[10px] text-slate-500">Monthly progress</div>
              <div className="text-lg font-bold text-emerald-600">{m.data.progress}%</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="text-[10px] text-slate-500">Posts tracked</div>
              <div className="text-lg font-bold text-slate-900">{m.data.posts}</div>
            </div>
          </div>
          {m.data.paused && <Badge color="red">Publishing Paused</Badge>}
        </div>
      );
    }
    return <div className="text-sm text-slate-700 whitespace-pre-wrap">{m.content}</div>;
  }

  return (
    <div className="p-8 h-[calc(100vh-4rem)] flex flex-col gap-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-0">
        <Card className="lg:col-span-2 flex flex-col overflow-hidden">
          <CardHeader
            title="Big Leap Social Bot"
            subtitle="Live Node.js backend connected"
            action={
              <div className="flex items-center gap-1.5">
                <Radio className="h-3 w-3 text-emerald-500 animate-pulse" />
                <span className="text-xs font-medium text-emerald-600">Live</span>
              </div>
            }
          />
          <div className="flex-1 overflow-y-auto p-4 bg-slate-50/50 space-y-3">
            {messages.map((m) => (
              <div key={m.id} className={"flex gap-3 " + (m.from === "user" ? "justify-end" : "")}>
                {m.from === "bot" && (
                  <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0">
                    <Bot className="h-4 w-4 text-white" />
                  </div>
                )}
                <div
                  className={
                    "max-w-[80%] rounded-2xl px-4 py-2.5 shadow-sm " +
                    (m.from === "user"
                      ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white rounded-br-sm"
                      : "bg-white border border-slate-200 rounded-bl-sm")
                  }
                >
                  {renderContent(m)}
                </div>
                {m.from === "user" && (
                  <div className="h-8 w-8 rounded-lg bg-slate-700 flex items-center justify-center shrink-0">
                    <User className="h-4 w-4 text-white" />
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="p-4 border-t border-slate-200 bg-white">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSend()}
                placeholder="Type a command (e.g. /today, /pending, /publishing, /help)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 outline-none"
              />
              <Button onClick={handleSend} icon={Send}>Send</Button>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {["/today", "/pending", "/overdue", "/publishing", "/help"].map((c) => (
                <button
                  key={c}
                  onClick={() => runCommand(c)}
                  className="text-[11px] font-mono px-2 py-1 rounded bg-slate-100 hover:bg-violet-100 hover:text-violet-700 text-slate-600 transition-colors"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <div className="space-y-4 overflow-y-auto">
          <Card>
            <CardHeader title="Quick Stats" />
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-slate-600"><CheckSquare className="h-4 w-4" /> Tasks today</span>
                <span className="font-bold text-slate-900">{morningBrief.tasksToday}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-slate-600"><Clock className="h-4 w-4" /> Pending approvals</span>
                <span className="font-bold text-amber-600">{morningBrief.pendingApprovals}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-slate-600"><AlertTriangle className="h-4 w-4" /> Overdue</span>
                <span className="font-bold text-red-600">{morningBrief.overdueTasks}</span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Command Reference" />
            <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
              {botCommands.map((c) => (
                <div key={c.cmd}>
                  <button onClick={() => runCommand(c.cmd)} className="text-left w-full group">
                    <code className="text-[11px] font-mono font-semibold text-violet-700 group-hover:text-violet-900">{c.cmd}</code>
                    <div className="text-[11px] text-slate-500 group-hover:text-slate-700">{c.desc}</div>
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="bg-gradient-to-br from-violet-600 to-indigo-700 border-0 text-white">
            <div className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Zap className="h-4 w-4 text-amber-300" />
                <span className="text-xs font-bold uppercase tracking-wider">Pro Tip</span>
              </div>
              <div className="text-sm leading-snug">
                Try <code className="bg-white/20 px-1 rounded text-[11px]">/pause CRM</code> to pause/resume scheduled API publishing for CRM Masters.
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="Today's Priority Tasks" />
        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {tasks.slice(0, 3).map((t) => (
            <div key={t.id} className="p-3 rounded-lg border border-slate-200 flex items-start gap-2">
              <MessageSquare className="h-4 w-4 text-violet-500 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-slate-900">{t.title}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Due {t.due} • {t.assignee}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
