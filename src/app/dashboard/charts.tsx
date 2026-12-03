"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
type P = { day: string; registrations: number; issued: number; redeemed: number };
export default function Charts({ data }: { data: P[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card"><h2 className="mb-3">New customers</h2><div className="h-64"><ResponsiveContainer><LineChart data={data}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="day" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Line type="monotone" dataKey="registrations" stroke="#e11d48" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div></div>
      <div className="card"><h2 className="mb-3">Coupons issued vs redeemed</h2><div className="h-64"><ResponsiveContainer><BarChart data={data}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="day" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Legend /><Bar dataKey="issued" fill="#a1a1aa" /><Bar dataKey="redeemed" fill="#10b981" /></BarChart></ResponsiveContainer></div></div>
    </div>
  );
}
