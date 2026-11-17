import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-xl font-semibold">Page unavailable</h1>
      <p className="my-4">The page or link could not be found.</p>
      <Link href="/" className="underline">
        Return home
      </Link>
    </main>
  );
}
