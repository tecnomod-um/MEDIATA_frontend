import axiosInstance from "./axiosSetup";

const states = new Set(["RUNNING", "COMPLETED", "PARTIAL", "FAILED", "CANCELLED"]);

export const inspectionErrorMessage = (error, fallback) => {
  if (error?.response?.status === 404) return "This inspection expired or is no longer available. Start a new inspection.";
  if (error?.response?.status === 409) return "An inspection is already running for your account. Wait for it to finish before starting another.";
  if (error?.response?.status === 503) return "Project inspection is currently disabled or unavailable.";
  const message = error?.response?.data;
  return typeof message === "string" && message.trim() ? message : fallback;
};

export const getAgentActions = async (signal) => {
  const { data } = await axiosInstance.get("/api/agents/actions", { signal });
  if (typeof data?.enabled !== "boolean" || !Array.isArray(data.actions)) {
    throw new Error("Invalid agent actions response.");
  }
  return data;
};

const inspectionResponse = ({ data }) => {
  if (!data?.id || data.action !== "inspect-project" || !states.has(data.state)) {
    throw new Error("Invalid project inspection response.");
  }
  return data;
};

export const startProjectInspection = async (projectId) => {
  if (projectId == null || String(projectId).trim() === "") {
    throw new Error("Select a project before inspecting it.");
  }
  return inspectionResponse(await axiosInstance.post("/api/agents/inspections", { projectId, maxNodes: 3 }));
};

export const getProjectInspection = async (id, signal) => inspectionResponse(
  await axiosInstance.get(`/api/agents/inspections/${encodeURIComponent(id)}`, { signal })
);

export const cancelProjectInspection = async (id) => inspectionResponse(
  await axiosInstance.delete(`/api/agents/inspections/${encodeURIComponent(id)}`)
);

// Stopping observation must never cancel the server-side inspection.
export async function pollProjectInspection({ id, signal, onUpdate, interval = 1000 }) {
  const aborted = () => new DOMException("Inspection status polling stopped", "AbortError");
  for (;;) {
    if (signal.aborted) throw aborted();
    const inspection = await getProjectInspection(id, signal);
    if (signal.aborted) throw aborted();
    onUpdate(inspection);
    if (inspection.state !== "RUNNING") return inspection;
    await new Promise((resolve, reject) => {
      const stop = () => { clearTimeout(timer); reject(aborted()); };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", stop);
        resolve();
      }, interval);
      signal.addEventListener("abort", stop, { once: true });
      if (signal.aborted) stop();
    });
  }
}
