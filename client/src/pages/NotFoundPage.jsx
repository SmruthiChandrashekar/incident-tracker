import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="space-y-3 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link to="/" className="text-sm font-medium underline">
        Go to the dashboard
      </Link>
    </div>
  );
}
