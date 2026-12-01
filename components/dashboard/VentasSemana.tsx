"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { arsFormatter as money } from "@/lib/format";

export default function VentasSemana({ data: chartData }: { data: Array<{ label: string; ventas: number }> }) {
  return (
    <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 0, left: -15, bottom: 0 }}><defs><linearGradient id="salesFill" x1="0" x2="0" y1="0" y2="1"><stop offset="5%" stopColor="#3d6b52" stopOpacity={0.25}/><stop offset="95%" stopColor="#3d6b52" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#737373", fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} width={46} tick={{ fill: "#a3a3a3", fontSize: 11 }} tickFormatter={(value) => `$${Math.round(value / 1000)}k`} /><Tooltip formatter={(value) => money.format(Number(value))} labelStyle={{ color: "#404040" }} contentStyle={{ borderRadius: 8, border: "1px solid #e5e5e5" }} /><Area type="monotone" dataKey="ventas" stroke="#3d6b52" strokeWidth={2.5} fill="url(#salesFill)" /></AreaChart></ResponsiveContainer>
  );
}
