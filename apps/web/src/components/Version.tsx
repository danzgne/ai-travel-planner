import { useEffect, useState } from "react";

export function Version() {
  const [commit, setCommit] = useState("");
  useEffect(() => {
    fetch("/version")
      .then((res) => res.json() as Promise<{ commit: string }>)
      .then(
        (body) => setCommit(body.commit),
        () => undefined,
      );
  }, []);
  if (!commit) return null;
  return (
    <p>
      Phiên bản <code title={commit}>{commit.slice(0, 7)}</code>
    </p>
  );
}
