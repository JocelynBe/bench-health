import { Suspense } from "react";
import { AgentPanel } from "@/components/ui-agent/AgentPanel";
import { ApprovedBurst } from "./_components/ApprovedBurst";
import { Sidebar } from "./_components/Sidebar";

export const metadata = { title: "Bench · Westside Primary Care" };

export default function ProviderLayout({ children }: LayoutProps<"/provider">) {
  const mocks = process.env.NEXT_PUBLIC_USE_MOCKS === "1";
  return (
    <div className="flex h-screen overflow-hidden bg-white font-sans text-[13px] accent-slate-900 text-slate-900 [color-scheme:light] print:block print:h-auto print:overflow-visible print:bg-white">
      <Suspense fallback={<aside className="w-56 shrink-0 border-r border-slate-200/70 print:hidden" />}>
        <Sidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center justify-between gap-4 border-b border-slate-200/70 bg-white px-6 print:hidden">
          <form action="/provider/patients" className="w-full max-w-sm">
            <input
              name="q"
              placeholder="Search patients by name or MRN"
              className="w-full rounded-lg border border-transparent bg-slate-50 px-3 py-1.5 text-sm outline-none placeholder:text-slate-400 focus:border-slate-200 focus:bg-white"
            />
          </form>
          <div className="flex shrink-0 items-center gap-3 text-sm text-slate-600">
            {mocks && <span className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-600">Mock data</span>}
            <span className="text-slate-700">Priya Shah, MD</span>
                        <span className="grid size-7 place-items-center rounded-full bg-slate-100 text-xs font-medium text-slate-600">PS</span>
          </div>
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-8 py-7 print:overflow-visible print:p-0">{children}</main>
      </div>
      <Suspense fallback={<aside className="w-[427px] shrink-0 border-l border-slate-200/70 print:hidden" />}>
        <AgentPanel />
      </Suspense>
      <ApprovedBurst />
    </div>
  );
}
