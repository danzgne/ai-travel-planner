import { useEffect, useState } from "react";

// Shown while the planning agent works: a spinner, the label, and how long it has been running.
export function AgentProgress({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="status loading agent-progress">
      <span className="spinner" aria-hidden="true" />
      {/* only the label is a live region: the counter would be read out every second */}
      <span role="status">{label}</span>
      <span className="muted small" aria-hidden="true">
        {seconds} giây
      </span>
    </div>
  );
}
