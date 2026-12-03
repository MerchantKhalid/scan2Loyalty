import { loginAction } from "../dashboard/actions";
export default function Login({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <form action={loginAction} className="card w-full max-w-sm space-y-4">
        <div><h1 className="text-xl font-semibold">Scan2Loyalty</h1><p className="text-sm text-zinc-500">Sign in to your restaurant dashboard</p></div>
        {searchParams.error && <p className="text-sm text-red-600">Invalid credentials or too many attempts.</p>}
        <div><label className="label">Email</label><input className="input" name="email" type="email" required autoComplete="email" /></div>
        <div><label className="label">Password</label><input className="input" name="password" type="password" required autoComplete="current-password" /></div>
        <button className="btn btn-primary w-full">Sign in</button>
      </form>
    </main>
  );
}
