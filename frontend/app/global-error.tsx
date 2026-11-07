"use client";

// Replaces the root layout when it fails, so it brings its own <html>, <body> and minimal styles.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-IN">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          margin: 0,
          padding: "2rem",
          background: "#f3f4f6",
          color: "#16191f",
        }}
      >
        <main role="alert" style={{ maxWidth: 420, margin: "10vh auto" }}>
          <h1 style={{ fontSize: "1.5rem" }}>The app failed to start</h1>
          <p>
            Reload the page. If it keeps happening, the service may be restarting; try again in a
            minute.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              minHeight: 44,
              padding: "0 1rem",
              background: "#3340a0",
              color: "#fff",
              border: 0,
              borderRadius: 8,
              fontSize: "1rem",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
