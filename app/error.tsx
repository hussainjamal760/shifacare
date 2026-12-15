"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="full-message">
      <h1>The clinic system didn't respond</h1>
      <p>Nothing was changed. Check your connection, then try again.</p>
      <button className="button primary" onClick={reset}>Try again</button>
    </main>
  );
}
