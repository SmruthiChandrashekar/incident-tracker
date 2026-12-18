// A box for anything the AI wrote, so it never looks like a fact the team entered.
export function AiNote({ title = 'AI suggestion', children }) {
  return (
    <div className="rounded-md border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">{title}</p>
      {children}
    </div>
  );
}
