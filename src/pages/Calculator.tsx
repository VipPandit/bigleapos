import { useState } from "react";
import { Card, CardHeader, Badge } from "../components/ui";
import { budget } from "../data/mockData";
import { IndianRupee, Clock, TrendingDown, TrendingUp, Users, FileText, Calculator as CalcIcon } from "lucide-react";

export function Calculator() {
  const [clients, setClients] = useState(8);
  const [posts, setPosts] = useState(20);
  const [before, setBefore] = useState(90);
  const [after, setAfter] = useState(35);
  const [rate, setRate] = useState(400);

  const total = clients * posts;
  const saved = total * (before - after) / 60;
  const reduction = Math.round(((before - after) / before) * 100);
  const value = Math.round(saved * Math.max(0, Number(rate) || 0));
  const totalBudgetMin = budget.reduce((a, b) => a + b.min, 0);
  const totalBudgetMax = budget.reduce((a, b) => a + b.max, 0);

  const Slider = ({ value, onChange, min, max, step = 1 }: any) => (
    <input
      type="range" min={min} max={max} step={step} value={value}
      onChange={e => onChange(Number(e.target.value))}
      className="w-full accent-violet-600"
    />
  );

  return (
    <div className="p-8 space-y-6">
      <Card className="bg-gradient-to-br from-violet-600 via-indigo-600 to-blue-700 text-white border-0 overflow-hidden relative">
        <div className="absolute -right-20 -bottom-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="relative p-2">
          <div className="flex items-center gap-2 mb-2">
            <CalcIcon className="h-5 w-5 text-amber-300" />
            <span className="text-xs font-semibold uppercase tracking-wider text-violet-100">
              Productivity Savings Calculator
            </span>
          </div>
          <h2 className="text-2xl font-bold">Estimate your automation ROI</h2>
          <p className="text-violet-100 text-sm mt-1 max-w-2xl">
            Adjust sliders to match your agency's actual workload. Values are planning estimates only — software costs, implementation and maintenance are excluded.
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader title="Adjust Your Parameters" />
          <div className="p-5 space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <Users className="h-4 w-4 text-violet-500" /> Number of clients
                </label>
                <span className="text-lg font-bold text-violet-600 tabular-nums">{clients}</span>
              </div>
              <Slider value={clients} onChange={(v: number) => setClients(v)} min={1} max={25} />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>1</span><span>25</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-violet-500" /> Content items per client per month
                </label>
                <span className="text-lg font-bold text-violet-600 tabular-nums">{posts}</span>
              </div>
              <Slider value={posts} onChange={(v: number) => setPosts(v)} min={5} max={60} />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>5</span><span>60</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-500" /> Current team effort per content item
                </label>
                <span className="text-lg font-bold text-amber-600 tabular-nums">{before} min</span>
              </div>
              <Slider value={before} onChange={(v: number) => { setBefore(v); if (after > v) setAfter(v); }} min={15} max={180} step={5} />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>15 min</span><span>180 min</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-emerald-500" /> Estimated effort after automation
                </label>
                <span className="text-lg font-bold text-emerald-600 tabular-nums">{after} min</span>
              </div>
              <Slider value={after} onChange={(v: number) => setAfter(v)} min={5} max={before} step={5} />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>5 min</span><span>{before} min</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <IndianRupee className="h-4 w-4 text-violet-500" /> Average team cost per hour (₹)
                </label>
                <input
                  type="number" value={rate} onChange={e => setRate(Number(e.target.value))}
                  className="text-lg font-bold text-right w-24 text-violet-600 tabular-nums bg-transparent border-b-2 border-violet-200 focus:border-violet-500 outline-none"
                />
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white border-0">
            <div className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-emerald-100 mb-1">Potential Monthly Value</div>
              <div className="text-4xl font-bold tabular-nums">₹{value.toLocaleString("en-IN")}</div>
              <div className="mt-3 flex items-center gap-2 text-emerald-100 text-sm">
                <TrendingUp className="h-4 w-4" />
                <span>{reduction}% effort reduction</span>
              </div>
            </div>
          </Card>

          <Card>
            <div className="p-5 grid grid-cols-2 gap-4">
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold tracking-wide">Content volume</div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums">{total}</div>
                <div className="text-[11px] text-slate-500">posts/month</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold tracking-wide">Time saved</div>
                <div className="text-2xl font-bold text-emerald-600 tabular-nums">{saved.toFixed(0)}</div>
                <div className="text-[11px] text-slate-500">hours/month</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold tracking-wide">Current effort</div>
                <div className="text-lg font-bold text-slate-700 tabular-nums">{(total * before / 60).toFixed(0)}h</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 font-semibold tracking-wide">After automation</div>
                <div className="text-lg font-bold text-emerald-600 tabular-nums">{(total * after / 60).toFixed(0)}h</div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Effort Comparison" />
            <div className="p-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-600">Current manual effort</span>
                  <span className="font-semibold text-slate-900">{(total * before / 60).toFixed(0)}h</span>
                </div>
                <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-400 rounded-full" style={{ width: "100%" }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-600">After automation</span>
                  <span className="font-semibold text-emerald-600">{(total * after / 60).toFixed(0)}h</span>
                </div>
                <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full"
                    style={{ width: `${(after / before) * 100}%` }} />
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Estimated Monthly Automation Budget"
          subtitle="Provisional allowances in INR (planning estimates, not verified vendor quotations)"
          action={<Badge color="violet">Recurring</Badge>}
        />
        <div className="p-5">
          <div className="space-y-2">
            {budget.map(b => {
              const avg = (b.min + b.max) / 2;
              const pct = (avg / totalBudgetMax) * 100;
              return (
                <div key={b.item} className="flex items-center gap-4">
                  <div className="w-64 text-sm text-slate-700">{b.item}</div>
                  <div className="flex-1 h-6 bg-slate-100 rounded-md relative overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 rounded-md flex items-center justify-end px-2"
                      style={{ width: `${pct * 4}%` }}>
                      <span className="text-[10px] text-white font-semibold">
                        ₹{b.min.toLocaleString("en-IN")}–₹{b.max.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-900">Total planning allowance</div>
              <div className="text-xs text-slate-500">Excludes existing subscriptions, GST, developer costs</div>
            </div>
            <div className="text-2xl font-bold text-violet-600 tabular-nums">
              ₹{totalBudgetMin.toLocaleString("en-IN")} – ₹{totalBudgetMax.toLocaleString("en-IN")}
              <span className="text-sm text-slate-500 font-normal"> / month</span>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
