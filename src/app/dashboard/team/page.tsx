import { requireSession, ADMINS } from "@/lib/auth";
import { db } from "@/lib/db";
import { addStaff, removeStaff } from "../actions";

export default async function Team() {
  const s = await requireSession(ADMINS);
  const staff = await db.staffMember.findMany({ where: { restaurantId: s.restaurant.id }, include: { user: true }, orderBy: { createdAt: "asc" } });
  return (
    <>
      <h1>Team</h1>
      <p className="text-sm text-zinc-500">OWNER/ADMIN: everything · MANAGER: campaigns, coupons, QR, exports · STAFF: front desk and customer lookup.</p>
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th /></tr></thead><tbody>{staff.map((m) => <tr key={m.id}><td>{m.user.name}</td><td>{m.user.email}</td><td>{m.role}</td><td>{m.role !== "OWNER" && m.id !== s.staffId && <form action={removeStaff}><input type="hidden" name="id" value={m.id} /><button className="btn btn-danger !px-2 !py-1 text-xs">Remove</button></form>}</td></tr>)}</tbody></table></div>
      <form action={addStaff} className="card grid gap-3 sm:grid-cols-5"><h2 className="sm:col-span-5">Add team member</h2>
        <div><label className="label">Name</label><input name="name" required className="input" /></div><div><label className="label">Email</label><input name="email" type="email" required className="input" /></div>
        <div><label className="label">Temporary password (min 10)</label><input name="password" type="password" minLength={10} required className="input" /></div>
        <div><label className="label">Role</label><select name="role" className="input"><option>STAFF</option><option>MANAGER</option><option>ADMIN</option></select></div><div className="flex items-end"><button className="btn btn-primary">Add</button></div></form>
    </>
  );
}
