import { requireSession, ADMINS } from "@/lib/auth";
import { db } from "@/lib/db";
import { addLocation } from "../actions";
import { ConfigForm } from "../ui";

export default async function SettingsPage() {
  const s = await requireSession(ADMINS);
  const locations = await db.restaurantLocation.findMany({ where: { restaurantId: s.restaurant.id } });
  return (
    <>
      <h1>Restaurant settings</h1>
      <ConfigForm title="Branding & links" r={s.restaurant} fields={[
        { name: "name", label: "Restaurant name" }, { name: "brandColor", label: "Brand colour", type: "color" }, { name: "logoUrl", label: "Logo URL" },
        { name: "timezone", label: "Timezone (IANA)", help: "e.g. Europe/Lisbon – drives scheduling" }, { name: "currency", label: "Currency" }, { name: "contactEmail", label: "Contact / DPO email" },
        { name: "googleReviewUrl", label: "Google review URL" }, { name: "orderingUrl", label: "Online ordering URL", help: "Used for {{ordering_link}} and click tracking" },
        { name: "menuCategories", label: "Menu categories (comma)" }]} />
      <ConfigForm title="Privacy & data retention" r={s.restaurant} fields={[
        { name: "retentionMonths", label: "Erase inactive customers after (months)", type: "number" }, { name: "privacyPolicyUrl", label: "External privacy policy URL (optional)" },
        { name: "privacyPolicyText", label: "Privacy policy text (shown at /privacy/" + s.restaurant.slug + " if no URL)", type: "textarea" }]} />
      <div className="card space-y-3"><h2>Branches</h2>{locations.map((l) => <p key={l.id} className="text-sm">{l.name} <span className="text-zinc-500">{l.address}</span></p>)}
        <form action={addLocation} className="flex flex-wrap gap-2"><input name="name" required placeholder="Branch name" className="input max-w-xs" /><input name="address" placeholder="Address" className="input max-w-sm" /><button className="btn btn-primary">Add branch</button></form></div>
    </>
  );
}
