"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-xl font-semibold">Unable to load this page</h1>
      <p className="my-4">Please check your connection and try again.</p>
      <button className="btn btn-secondary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
