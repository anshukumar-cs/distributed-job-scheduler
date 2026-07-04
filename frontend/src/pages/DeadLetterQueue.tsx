import { useEffect, useState } from "react";
import { api } from "../api/client";

export default function DeadLetterQueue() {
  const [entries, setEntries] = useState<any[]>([]);

  async function refresh() {
    setEntries(await api.listDlq());
  }

  useEffect(() => { refresh(); }, []);

  async function retry(id: string) {
    await api.retryDlq(id);
    refresh();
  }

  return (
    <div>
      <h2>Dead Letter Queue</h2>
      <div className="card">
        <table>
          <thead><tr><th>Type</th><th>Attempts</th><th>Last error</th><th>Moved at</th><th></th></tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{e.type}</td>
                <td>{e.attempts}</td>
                <td style={{ maxWidth: 300, overflow: "hidden", textOverflow: "ellipsis" }}>{e.lastError}</td>
                <td>{new Date(e.movedAt).toLocaleString()}</td>
                <td><button className="secondary" onClick={() => retry(e.id)}>Retry</button></td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr><td colSpan={5} style={{ color: "var(--muted)" }}>Nothing in the dead letter queue 🎉</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
