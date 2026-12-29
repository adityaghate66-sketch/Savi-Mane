import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-6 text-center">
      <h1 className="text-2xl font-bold text-emerald-800">Page not found</h1>
      <p className="mt-2 text-sm text-gray-500">That admin section does not exist.</p>
      <Link href="/" className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Back to dashboard</Link>
    </div>
  );
}
