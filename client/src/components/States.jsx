import { Alert } from './Alert.jsx';
import { Button } from './Button.jsx';

// Shown when a page couldn't load its data.
export function LoadError({ error, onRetry }) {
  return (
    <div className="space-y-3">
      <Alert>{error.message}</Alert>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

// Shown when there is nothing to list yet.
export function EmptyState({ title, children }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}
