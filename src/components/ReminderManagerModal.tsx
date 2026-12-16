import { useState } from "react";
import { api } from "../lib/api";
import { useOptionalTeamChat } from "../context/ChatContext";
import { playNotificationSound, startTaskAlarmRingtone, stopTaskAlarmRingtone } from "../lib/chromeNotifications";
import { AlarmClock, Bell, Check, Plus, Repeat, Trash2, Volume2, X } from "lucide-react";

function getTodayIstDate(): string {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getTimeAfterMinutesIst(mins: number): { dateStr: string; hour12: number; minute: number; ampm: "AM" | "PM" } {
  const target = new Date(Date.now() + mins * 60000);
  try {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const map: Record<string, string> = {};
    for (const p of fmt.formatToParts(target)) map[p.type] = p.value;
    const h24 = parseInt(map.hour || "10", 10) % 24;
    const minute = parseInt(map.minute || "0", 10);
    const ampm: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
    const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return { dateStr: `${map.year}-${map.month}-${map.day}`, hour12, minute, ampm };
  } catch {
    const h24 = target.getHours();
    return {
      dateStr: target.toISOString().slice(0, 10),
      hour12: h24 % 12 === 0 ? 12 : h24 % 12,
      minute: target.getMinutes(),
      ampm: h24 >= 12 ? "PM" : "AM",
    };
  }
}

export function ReminderManagerModal() {
  const chat = useOptionalTeamChat();
  if (!chat || !chat.reminderModalOpen) return null;

  const { user, reminders, refreshReminders, dismissReminder, snoozeReminder, setReminderModalOpen } = chat;

  const init = getTimeAfterMinutesIst(15);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [dateStr, setDateStr] = useState(init.dateStr || getTodayIstDate());
  const [hour12, setHour12] = useState<number>(init.hour12);
  const [minute, setMinute] = useState<number>(init.minute);
  const [ampm, setAmpm] = useState<"AM" | "PM">(init.ampm);
  const [repeat, setRepeat] = useState<"once" | "daily" | "weekdays" | "weekly">("once");
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [testingSound, setTestingSound] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setErrMsg("Task reminder title zaroori hai.");
      return;
    }
    setSaving(true);
    setErrMsg("");
    try {
      await api.createReminder({
        title: title.trim(),
        note: note.trim(),
        dateStr,
        hour12,
        minute,
        ampm,
        timezone: "Asia/Kolkata",
        repeat,
      });
      setTitle("");
      setNote("");
      await refreshReminders();
    } catch (err: any) {
      setErrMsg(err?.message || "Failed to save reminder");
    } finally {
      setSaving(false);
    }
  }

  function applyQuickPreset(mins: number) {
    const p = getTimeAfterMinutesIst(mins);
    setDateStr(p.dateStr);
    setHour12(p.hour12);
    setMinute(p.minute);
    setAmpm(p.ampm);
  }

  async function handleDelete(id: string) {
    await api.deleteReminder(id).catch(() => {});
    await refreshReminders();
  }

  async function handleReopen(id: string) {
    await api.updateReminder(id, { action: "reopen" }).catch(() => {});
    await refreshReminders();
  }

  function toggleTestAlarm() {
    if (testingSound) {
      stopTaskAlarmRingtone();
      setTestingSound(false);
    } else {
      startTaskAlarmRingtone();
      setTestingSound(true);
      window.setTimeout(() => {
        stopTaskAlarmRingtone();
        setTestingSound(false);
      }, 3600);
    }
  }

  const activeList = reminders.filter((r) => r.status !== "done");
  const doneList = reminders.filter((r) => r.status === "done");

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (testingSound) stopTaskAlarmRingtone();
        setReminderModalOpen(false);
      }}
    >
      <div
        className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-950 via-violet-900 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
              <AlarmClock className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">My Personal Task Reminders & Alarms</div>
              <div className="text-[11px] text-indigo-200 truncate">
                {user?.name || "You"} ke liye private alarms • Exact date & AM/PM time par notification + alarm bajega
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTestAlarm}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold inline-flex items-center gap-1"
              title="Test Alarm Ringtone"
            >
              <Volume2 className="h-3.5 w-3.5" />
              {testingSound ? "Stop Test" : "Test Alarm"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (testingSound) stopTaskAlarmRingtone();
                setReminderModalOpen(false);
              }}
              className="p-1.5 rounded-lg hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Add New Personal Task Reminder */}
          <form onSubmit={handleCreate} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Set New Task Reminder (Alarm)
              </span>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => applyQuickPreset(5)}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 font-semibold"
                >
                  +5 min
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset(15)}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 font-semibold"
                >
                  +15 min
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset(60)}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 font-semibold"
                >
                  +1 hour
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tomorrow = new Date(Date.now() + 86400000);
                    setDateStr(getTimeAfterMinutesIst(24 * 60).dateStr || tomorrow.toISOString().slice(0, 10));
                    setHour12(10);
                    setMinute(0);
                    setAmpm("AM");
                  }}
                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-slate-700 font-semibold"
                >
                  Tomorrow 10:00 AM
                </button>
              </div>
            </div>

            {errMsg && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">{errMsg}</div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Task / Reminder Title *</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Client reel send karni hai / Follow-up call"
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Note (Optional)</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Extra details or link..."
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label className="text-[11px] font-semibold text-slate-600">Date</label>
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="text-[11px] font-semibold text-slate-600">Time (Hour : Min & AM / PM)</label>
                <div className="mt-1 flex items-center gap-1.5">
                  <select
                    value={hour12}
                    onChange={(e) => setHour12(Number(e.target.value))}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                  <span className="font-bold text-slate-500">:</span>
                  <select
                    value={minute}
                    onChange={(e) => setMinute(Number(e.target.value))}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white"
                  >
                    {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                  <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white shrink-0">
                    <button
                      type="button"
                      onClick={() => setAmpm("AM")}
                      className={`px-2.5 py-2 text-xs font-bold transition-colors ${
                        ampm === "AM" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      AM
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmpm("PM")}
                      className={`px-2.5 py-2 text-xs font-bold transition-colors ${
                        ampm === "PM" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      PM
                    </button>
                  </div>
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                  <Repeat className="h-3 w-3" /> Repeat
                </label>
                <select
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value as any)}
                  className="w-full mt-1 px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                >
                  <option value="once">Once</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays (Mon–Fri)</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="text-[11px] text-slate-500">
                Alarm bajega: <b className="text-slate-800">{dateStr}</b> at{" "}
                <b className="text-indigo-700">
                  {String(hour12).padStart(2, "0")}:{String(minute).padStart(2, "0")} {ampm} IST
                </b>
              </div>
              <button
                type="submit"
                disabled={saving}
                onClick={() => void playNotificationSound("task")}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Set Alarm Reminder"}
              </button>
            </div>
          </form>

          {/* Active & Ringing Reminders */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center justify-between">
              <span>Upcoming & Ringing ({activeList.length})</span>
              <span className="text-[10px] font-normal text-slate-400">Only visible to {user?.name || "you"}</span>
            </div>
            {activeList.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                Abhi koi active alarm set nahi hai. Upar date & AM/PM time choose karke set karein.
              </div>
            ) : (
              <div className="space-y-2">
                {activeList.map((r) => {
                  const isRinging = r.status === "ringing";
                  const timeLabel = `${String(r.hour12).padStart(2, "0")}:${String(r.minute || 0).padStart(2, "0")} ${r.ampm}`;
                  return (
                    <div
                      key={r.id}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                        isRinging
                          ? "bg-amber-50 border-amber-400 shadow-sm"
                          : "bg-white border-slate-200"
                      }`}
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isRinging
                              ? "bg-rose-500 text-white animate-bounce"
                              : "bg-indigo-50 text-indigo-600"
                          }`}
                        >
                          <Bell className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            <span>{r.title}</span>
                            {isRinging && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold animate-pulse">
                                RINGING
                              </span>
                            )}
                            {r.status === "snoozed" && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Snoozed
                              </span>
                            )}
                            {r.repeat !== "once" && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {r.repeat}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            📅 {r.dateStr} • ⏰ <b className="text-indigo-700">{timeLabel}</b>
                            {r.note ? ` — ${r.note}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void snoozeReminder(r.id, 5)}
                          className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                        >
                          +5m
                        </button>
                        <button
                          type="button"
                          onClick={() => void dismissReminder(r.id, true)}
                          className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="h-3 w-3" /> Done
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(r.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete reminder"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Completed History */}
          {doneList.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Completed ({doneList.length})
              </div>
              <div className="space-y-1">
                {doneList.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500"
                  >
                    <div className="truncate line-through">
                      {r.title} ({r.dateStr} {String(r.hour12).padStart(2, "0")}:{String(r.minute || 0).padStart(2, "0")}{" "}
                      {r.ampm})
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleReopen(r.id)}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        Reactivate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(r.id)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
