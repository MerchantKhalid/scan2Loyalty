import { requireSession } from "@/lib/auth";
import Nav from "./nav";
import { logoutAction } from "./actions";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:flex">
        <div className="border-b border-zinc-200 p-4 dark:border-zinc-800"><p className="font-semibold" style={{ color: s.restaurant.brandColor }}>{s.restaurant.name}</p><p className="text-xs text-zinc-500">{s.role} · {s.user.email}</p></div>
        <div className="flex-1 overflow-y-auto"><Nav /></div>
        <form action={logoutAction} className="p-3"><button className="btn w-full">Sign out</button></form>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:hidden"><Nav horizontal /></div>
        <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
