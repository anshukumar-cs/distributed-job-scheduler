import { useEffect, useState } from "react";
import { api } from "../api/client";

interface Project { id: string; name: string; queues: Queue[]; }
interface Queue { id: string; name: string; priority: number; concurrencyLimit: number; isPaused: boolean; }

export default function Dashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [stats, setStats] = useState<Record<string, any>>({});
  const [newProjectName, setNewProjectName] = useState("");
  const [newQueueName, setNewQueueName] = useState("");

  async function refresh() {
    const p = await api.listProjects();
    setProjects(p);
    if (!selectedProject && p.length) setSelectedProject(p[0].id);
  }

  useEffect(() => { refresh(); }, []);

  useEffect(() => {
    const project = projects.find((p) => p.id === selectedProject);
    if (!project) return;
    project.queues.forEach(async (q) => {
      const s = await api.queueStats(q.id);
      setStats((prev) => ({ ...prev, [q.id]: s }));
    });
  }, [projects, selectedProject]);

  const project = projects.find((p) => p.id === selectedProject);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await api.createProject(newProjectName);
    setNewProjectName("");
    refresh();
  }

  async function createQueue(e: React.FormEvent) {
    e.preventDefault();
    if (!newQueueName.trim() || !selectedProject) return;
    await api.createQueue(selectedProject, {
      name: newQueueName,
      priority: 0,
      concurrencyLimit: 5,
      retryPolicy: { strategy: "EXPONENTIAL", maxAttempts: 5, baseDelayMs: 1000, maxDelayMs: 60000, multiplier: 2 },
    });
    setNewQueueName("");
    refresh();
  }

  async function toggleQueue(q: Queue) {
    if (q.isPaused) await api.resumeQueue(q.id);
    else await api.pauseQueue(q.id);
    refresh();
  }

  async function fireTestJob(queueId: string) {
    await api.createJob({ queueId, type: "echo", payload: { firedAt: new Date().toISOString() }, jobKind: "IMMEDIATE" });
    refresh();
  }

  return (
    <div>
      <h2>Queues</h2>

      <div className="card">
        <div className="field">
          <label>Project</label>
          <select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <form onSubmit={createProject} style={{ display: "flex", gap: 8 }}>
          <input placeholder="New project name" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} />
          <button type="submit">Add project</button>
        </form>
      </div>

      {project && (
        <div className="card">
          <form onSubmit={createQueue} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <input placeholder="New queue name" value={newQueueName} onChange={(e) => setNewQueueName(e.target.value)} />
            <button type="submit">Add queue</button>
          </form>

          <div className="grid">
            {project.queues.map((q) => {
              const s = stats[q.id];
              return (
                <div key={q.id} className="card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{q.name}</strong>
                    <span className={`badge ${q.isPaused ? "CANCELLED" : "COMPLETED"}`}>
                      {q.isPaused ? "Paused" : "Active"}
                    </span>
                  </div>
                  <p style={{ color: "var(--muted)", fontSize: 12 }}>
                    priority {q.priority} · concurrency {q.concurrencyLimit}
                  </p>
                  {s && (
                    <div style={{ display: "flex", gap: 12, margin: "10px 0", fontSize: 12 }}>
                      {Object.entries(s.statusCounts).map(([status, count]) => (
                        <span key={status} className={`badge ${status}`}>{status}: {count as number}</span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="secondary" onClick={() => toggleQueue(q)}>
                      {q.isPaused ? "Resume" : "Pause"}
                    </button>
                    <button className="secondary" onClick={() => fireTestJob(q.id)}>Fire test job</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
