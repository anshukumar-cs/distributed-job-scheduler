import { useState } from "react";
import { Routes, Route, NavLink, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import JobExplorer from "./pages/JobExplorer";
import Workers from "./pages/Workers";
import DeadLetterQueue from "./pages/DeadLetterQueue";

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));

  if (!token) {
    return <Login onLogin={(t) => { localStorage.setItem("token", t); setToken(t); }} />;
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>⚙ Job Scheduler</h1>
        <NavLink to="/" end>Queues</NavLink>
        <NavLink to="/jobs">Job Explorer</NavLink>
        <NavLink to="/workers">Workers</NavLink>
        <NavLink to="/dlq">Dead Letter Queue</NavLink>
        <button
          className="secondary"
          style={{ marginTop: 20, width: "100%" }}
          onClick={() => { localStorage.removeItem("token"); setToken(null); }}
        >
          Log out
        </button>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/jobs" element={<JobExplorer />} />
          <Route path="/workers" element={<Workers />} />
          <Route path="/dlq" element={<DeadLetterQueue />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}
