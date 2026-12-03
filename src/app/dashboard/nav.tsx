"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Users, ScanLine, QrCode, Ticket, Gift, Share2, Megaphone, Workflow, Cake, Star, Settings, UserCog, Plug } from "lucide-react";

const items = [
  ["/dashboard", "Overview", BarChart3], ["/dashboard/customers", "Customers", Users], ["/dashboard/frontdesk", "Front desk", ScanLine],
  ["/dashboard/qr", "QR codes", QrCode], ["/dashboard/coupons", "Coupons", Ticket], ["/dashboard/loyalty", "Loyalty", Gift],
  ["/dashboard/referrals", "Referrals", Share2], ["/dashboard/campaigns", "Campaigns", Megaphone], ["/dashboard/automations", "Automations", Workflow],
  ["/dashboard/birthdays", "Birthdays", Cake], ["/dashboard/feedback", "Feedback", Star], ["/dashboard/team", "Team", UserCog],
  ["/dashboard/integrations", "Integrations", Plug], ["/dashboard/settings", "Settings", Settings],
] as const;

export default function Nav({ horizontal = false }: { horizontal?: boolean }) {
  const path = usePathname();
  return (
    <nav className={horizontal ? "flex gap-1 overflow-x-auto p-2" : "flex flex-col gap-0.5 p-3"}>
      {items.map(([href, label, Icon]) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return <Link key={href} href={href} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm ${active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}><Icon size={16} />{label}</Link>;
      })}
    </nav>
  );
}
