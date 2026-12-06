"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FlexionPoint, PainPoint, WeekPoint } from "../_lib/metrics";
import { fmtDate } from "./ui";

const axis = { fontSize: 11, fill: "#64748b" };
const grid = <CartesianGrid stroke="#f1f5f9" vertical={false} />;
const tooltipStyle = { fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" };
const TEAL = "#334155"; // slate-700: one quiet data color

function Empty({ text }: { text: string }) {
  return <div className="grid h-full place-items-center text-sm text-slate-400">{text}</div>;
}

export function PainChart({ data, baseline, alertAt, height = 180 }: { data: PainPoint[]; baseline: number; alertAt?: number; height?: number }) {
  return (
    <div style={{ height }}>
      {data.length === 0 ? (
        <Empty text="No pain readings yet" />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
            {grid}
            <XAxis dataKey="date" tick={axis} tickFormatter={(d) => fmtDate(d)} minTickGap={24} tickLine={false} axisLine={false} />
            <YAxis domain={[0, 10]} ticks={[0, 5, 10]} tick={axis} tickLine={false} axisLine={false} />
            <ReferenceLine y={baseline} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: "baseline", position: "insideTopRight", fontSize: 10, fill: "#94a3b8" }} />
            {alertAt != null && <ReferenceLine y={alertAt} stroke="#fca5a5" strokeDasharray="2 4" />}
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => fmtDate(String(d), { weekday: "short", month: "short", day: "numeric" })} formatter={(v) => [`${v}/10`, "Pain"]} />
            <Line type="monotone" dataKey="pain" stroke={TEAL} strokeWidth={2} dot={{ r: 2, fill: TEAL }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function FlexionChart({ data, height = 180 }: { data: FlexionPoint[]; height?: number }) {
  const vals = data.map((d) => d.flexion);
  const lo = vals.length ? Math.floor((Math.min(...vals) - 3) / 5) * 5 : 80;
  const hi = vals.length ? Math.ceil((Math.max(...vals) + 3) / 5) * 5 : 130;
  const step = hi - lo > 30 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  return (
    <div style={{ height }}>
      {data.length === 0 ? (
        <Empty text="No measurements yet" />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
            {grid}
            <XAxis dataKey="date" tick={axis} tickFormatter={(d) => fmtDate(d)} minTickGap={24} tickLine={false} axisLine={false} />
            <YAxis domain={[lo, hi]} ticks={ticks} tick={axis} tickLine={false} axisLine={false} unit="°" />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => fmtDate(String(d), { weekday: "short", month: "short", day: "numeric" })} formatter={(v) => [`${v}°`, "Max knee bend"]} />
            <Line type="monotone" dataKey="flexion" stroke="#334155" strokeWidth={2} dot={{ r: 2, fill: "#334155" }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export function WeeklyChart({ data, height = 180 }: { data: WeekPoint[]; height?: number }) {
  const target = data[0]?.target;
  return (
    <div style={{ height }}>
      {data.length === 0 ? (
        <Empty text="Program not started" />
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
            {grid}
            <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={false} />
            <YAxis domain={[0, Math.max(7, target ?? 7)]} ticks={[0, target ?? 7]} tick={axis} tickLine={false} axisLine={false} />
            {target != null && <ReferenceLine y={target} stroke="#94a3b8" strokeDasharray="4 4" />}
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#f8fafc" }} />
            <Bar dataKey="done" name="Done" stackId="s" fill={TEAL} radius={[0, 0, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="missed" name="Missed" stackId="s" fill="#cbd5e1" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
