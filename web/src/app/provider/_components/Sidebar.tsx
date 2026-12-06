"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PROGRAMS } from "../_lib/programs";

const MAIN = [
  { href: "/provider", label: "Today", icon: "⌂", exact: true },
  { href: "/provider/inbox", label: "Inbox", icon: "✉" },
  { href: "/provider/patients", label: "Patients", icon: "☰" },
];

const PROGRAM_LINKS = PROGRAMS.map((p) => ({ href: `/provider/programs/${p.id}`, label: p.name, icon: "·" }));

export function Sidebar() {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path.startsWith(href));
  const item = (l: { href: string; label: string; icon: string; exact?: boolean }) => (
    <Link
      key={l.href}
      href={l.href}
      className={`flex items-start gap-2.5 rounded-lg px-3 py-1.5 text-[13px] ${
        active(l.href, l.exact) ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      }`}
    >
      <span className="w-4 text-center text-slate-400">{l.icon}</span>
      <span className="leading-snug">{l.label}</span>
    </Link>
  );
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200/70 bg-white px-3 py-4 print:hidden">
      <Link href="/provider" className="mb-6 flex items-center gap-2.5 px-3">
        <span className="grid size-6 place-items-center rounded-md bg-slate-900 text-[11px] font-semibold text-white">B</span>
        <span className="text-sm font-medium text-slate-900">Bench</span>
      </Link>
      <nav className="space-y-0.5">{MAIN.map(item)}</nav>
      <div className="mb-1 mt-6 px-3 text-xs text-slate-400">Care programs</div>
      <nav className="space-y-0.5">{PROGRAM_LINKS.map(item)}</nav>
      <div className="mt-auto px-3 text-[11px] text-slate-400">Bench demo · made-up patients</div>
    </aside>
  );
}
