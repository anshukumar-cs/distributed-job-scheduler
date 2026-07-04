import { useEffect, useState } from "react";
import { api } from "../api/client";

export default function Workers() {
  const [workers, setWorkers] = useState<any[]>([]);

  async function refresh() {
    setWorkers(await api.listWorkers());
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div>
      <h2>Workers</h2>
      <div className="grid">
        {workers.map((w) => {
          const hb = w.heartbeats[0];
          return (
            <div key={w.id} className="card">
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <strong>{w.hostname}</strong>
                <span className={`badge ${w.status === "ONLINE" ? "COMPLETED" : w.status === "DRAINING" ? "RETRYING" : "CANCELLED"}`}>
                  {w.status}
                </span>
              </div>
              <p style={{ fontSize: 12, color: "var(--muted)" }}>pid {w.pid} · concurrency {w.concurrency}</p>
              {hb && (
                <p style={{ fontSize: 12 }}>
                  active jobs: {hb.activeJobs} · load: {hb.cpuLoad?.toFixed(2)} · mem: {hb.memoryMb} MB
                </p>
              )}
              <p style={{ fontSize: 11, color: "var(--muted)" }}>last seen {new Date(w.lastSeenAt).toLocaleTimeString()}</p>
            </div>
          );
        })}
        {workers.length === 0 && <p style={{ color: "var(--muted)" }}>No workers registered yet — start one with `npm run dev:worker`.</p>}
      </div>
    </div>
  );
}
