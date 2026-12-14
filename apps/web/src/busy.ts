import { useRef, useState } from "react";

// Runs one submit at a time: a second click or Enter while the first is pending is ignored.
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function guard(job: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await job();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, guard };
}
