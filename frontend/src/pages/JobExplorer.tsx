import { useEffect, useState } from "react";
import { api } from "../api/client";

export default function JobExplorer() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<any | null>(null);

  async function refresh() {
    const params: Record<string, string> = { page: String(page), pageSize: "20" };
    if (status) params.status = status;
    const res = await api.listJobs(params);
    setJobs(res.items);
    setTotal(res.total);
  }

  useEffect(() => { refresh(); }, [status, page]);

  async function openJob(id: string) {
    const job = await api.getJob(id);
    setSelected(job);
  }

  return (
    <div>
      <h2>Job Explorer</h2>
      <div className="card">
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {["QUEUED", "SCHEDULED", "CLAIMED", "RUNNING", "COMPLETED", "FAILED", "RETRYING", "DEAD_LETTER", "CANCELLED"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button className="secondary" onClick={refresh}>Refresh</button>
        </div>

        <table>
          <thead>
            <tr><th>Type</th><th>Status</th><th>Attempts</th><th>Created</th><th></th></tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td>{j.type}</td>
                <td><span className={`badge ${j.status}`}>{j.status}</span></td>
                <td>{j.attempts}</td>
                <td>{new Date(j.createdAt).toLocaleString()}</td>
                <td><button className="secondary" onClick={() => openJob(j.id)}>Inspect</button></td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
          <button className="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>Page {page} of {Math.max(1, Math.ceil(total / 20))}</span>
          <button className="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </div>

      {selected && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>{selected.type} — {selected.id}</h3>
            <button className="secondary" onClick={() => setSelected(null)}>Close</button>
          </div>
          <p><span className={`badge ${selected.status}`}>{selected.status}</span> · attempts {selected.attempts} · last error: {selected.lastError || "none"}</p>

          <h4>Execution history</h4>
          <table>
            <thead><tr><th>Attempt</th><th>Status</th><th>Duration</th><th>Error</th></tr></thead>
            <tbody>
              {selected.executions.map((ex: any) => (
                <tr key={ex.id}>
                  <td>{ex.attempt}</td>
                  <td><span className={`badge ${ex.status}`}>{ex.status}</span></td>
                  <td>{ex.durationMs ? `${ex.durationMs}ms` : "—"}</td>
                  <td>{ex.error || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h4>Logs</h4>
          <div style={{ fontFamily: "monospace", fontSize: 12, maxHeight: 200, overflowY: "auto" }}>
            {selected.logs.map((l: any) => (
              <div key={l.id}>[{new Date(l.createdAt).toLocaleTimeString()}] {l.level.toUpperCase()}: {l.message}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
