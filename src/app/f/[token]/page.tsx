import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { firstName } from "@/lib/utils";

export const dynamic = "force-dynamic";
export default async function FeedbackPage({ params }: { params: { token: string } }) {
  const fb = await db.feedback.findUnique({ where: { token: params.token }, include: { customer: { include: { restaurant: true } } } });
  if (!fb || fb.customer.deletedAt) notFound();
  const r = fb.customer.restaurant;
  async function submit(fd: FormData) {
    "use server";
    const rating = Number(fd.get("rating"));
    if (!(rating >= 1 && rating <= 5)) return;
    const comment = String(fd.get("comment") ?? "").slice(0, 2000) || null;
    await db.feedback.updateMany({ where: { token: params.token, submittedAt: null }, data: { rating, comment, submittedAt: new Date() } });
    revalidatePath(`/f/${params.token}`);
  }
  if (fb.submittedAt)
    return (
      <main className="mx-auto max-w-md p-4"><div className="card space-y-3 text-center">
        <h1>Thank you, {firstName(fb.customer.fullName)}! 💛</h1>
        <p className="text-zinc-600 dark:text-zinc-400">Your feedback has been shared with our team.</p>
        {r.googleReviewUrl && <><p className="text-sm text-zinc-500">If you'd like, you can also share your experience publicly:</p><a className="btn btn-primary" href={r.googleReviewUrl} target="_blank">Leave a Google review</a></>}
      </div></main>
    );
  return (
    <main className="mx-auto max-w-md p-4">
      <form action={submit} className="card space-y-4">
        <h1>How was your visit to {r.name}?</h1>
        <div className="flex justify-between">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="flex flex-col items-center text-2xl"><input required type="radio" name="rating" value={n} className="mb-1" />{["😞", "😕", "😐", "🙂", "😍"][n - 1]}</label>)}</div>
        <textarea name="comment" className="input" rows={4} maxLength={2000} placeholder="Tell us more (optional)" />
        <button className="btn btn-primary w-full">Send feedback</button>
      </form>
    </main>
  );
}
