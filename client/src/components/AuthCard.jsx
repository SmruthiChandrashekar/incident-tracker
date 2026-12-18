// The centered box used by the login and register pages.
export function AuthCard({ title, children, footer }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <p className="text-3xl">🚨</p>
          <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-slate-500">Incident Tracker</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">{children}</div>
        {footer && <p className="text-center text-sm text-slate-600">{footer}</p>}
      </div>
    </div>
  );
}
