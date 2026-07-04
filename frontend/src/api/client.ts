const BASE_URL = "/api";

function getToken() {
  return localStorage.getItem("token");
}

async function request(path: string, options: RequestInit = {}) {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  return res.json();
}

export const api = {
  login: (email: string, password: string) =>
    request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  register: (data: { orgName: string; name: string; email: string; password: string }) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(data) }),

  listProjects: () => request("/projects"),
  createProject: (name: string, description?: string) =>
    request("/projects", { method: "POST", body: JSON.stringify({ name, description }) }),

  listQueues: (projectId: string) => request(`/queues/project/${projectId}`),
  createQueue: (projectId: string, data: unknown) =>
    request(`/queues/project/${projectId}`, { method: "POST", body: JSON.stringify(data) }),
  pauseQueue: (id: string) => request(`/queues/${id}/pause`, { method: "POST" }),
  resumeQueue: (id: string) => request(`/queues/${id}/resume`, { method: "POST" }),
  queueStats: (id: string) => request(`/queues/${id}/stats`),

  listJobs: (params: Record<string, string> = {}) =>
    request(`/jobs?${new URLSearchParams(params).toString()}`),
  getJob: (id: string) => request(`/jobs/${id}`),
  createJob: (data: unknown) => request("/jobs", { method: "POST", body: JSON.stringify(data) }),
  cancelJob: (id: string) => request(`/jobs/${id}/cancel`, { method: "POST" }),
  listDlq: () => request("/jobs/dlq/list"),
  retryDlq: (id: string) => request(`/jobs/dlq/${id}/retry`, { method: "POST" }),

  listWorkers: () => request("/workers"),
};
