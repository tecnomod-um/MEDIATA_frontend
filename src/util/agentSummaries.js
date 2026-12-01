import axiosInstance from "./axiosSetup";

const states = new Set(["RUNNING", "COMPLETED", "PARTIAL", "FAILED", "CANCELLED"]);
export const MAX_VARIABLES = 30;
export const MAX_FILTERS = 8;
const comparisons = ["EQUAL", "GREATER", "LESS", "BETWEEN"];
const nonblank = value => value != null && String(value).trim() !== "";

export const summaryAvailable = catalogue => catalogue?.enabled === true &&
  catalogue.actions?.some(action => action.id === "summarize-dataset") === true;

export function featureKind(type) {
  const name = typeof type === "string" ? type.toLowerCase() : "";
  if (["continuous", "numeric", "number", "integer", "float", "double", "decimal"].includes(name)) return "number";
  if (["date", "datetime", "timestamp"].includes(name)) return "date";
  if (["categorical", "string", "boolean", "category"].includes(name)) return "category";
  return "unknown";
}

export const featureComparisons = feature => featureKind(feature?.type) === "category"
  ? ["EQUAL"] : featureKind(feature?.type) === "unknown" ? [] : comparisons;

export const releasedFeatures = report => Array.isArray(report?.features)
  ? report.features.filter(feature => typeof feature?.name === "string" && feature.name.trim()) : [];

// Only explicit selections from the released overview may become refinement tasks.
export function summaryTask({ projectId, dataset, variables = [], filters = [], features = [] }) {
  if (!nonblank(projectId) || !nonblank(dataset?.nodeId) || !nonblank(dataset?.fileName)) {
    throw new Error("Select a project and dataset first.");
  }
  if (!Array.isArray(variables) || variables.length > MAX_VARIABLES || new Set(variables).size !== variables.length) {
    throw new Error("Select at most 30 distinct variables.");
  }
  if (!Array.isArray(filters) || filters.length > MAX_FILTERS) throw new Error("Supply at most 8 filters.");
  if (variables.some(name => !features.some(feature => feature.name === name))) {
    throw new Error("Select only variables released in the overview.");
  }
  const explicitFilters = filters.map(filter => {
    const feature = features.find(item => item.name === filter.feature);
    if (!feature || !featureComparisons(feature).includes(filter.comparison)) {
      throw new Error("Select a released feature and a supported comparison.");
    }
    const values = filter.values;
    if (!Array.isArray(values) || values.length !== (filter.comparison === "BETWEEN" ? 2 : 1) ||
        values.some(value => typeof value !== "string" || !value.trim())) {
      throw new Error("Enter every comparison value.");
    }
    const kind = featureKind(feature.type);
    if (kind === "number" && values.some(value => !Number.isFinite(Number(value)))) {
      throw new Error("Enter finite numeric values.");
    }
    if (kind === "date" && values.some(value => !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error("Enter valid dates.");
    }
    if (filter.comparison === "BETWEEN" && (kind === "number" ? Number(values[0]) > Number(values[1]) : values[0] > values[1])) {
      throw new Error("The lower bound must not exceed the upper bound.");
    }
    return { feature: feature.name, comparison: filter.comparison, values: [...values] };
  });
  return { projectId, nodeId: dataset.nodeId, fileName: dataset.fileName, variables: [...variables], filters: explicitFilters };
}

const response = ({ data }) => {
  if (!nonblank(data?.id) || data.action !== "summarize-dataset" || !states.has(data.state)) {
    throw new Error("Invalid dataset summary response.");
  }
  return data;
};

export async function getSummaryDatasets(projectId, signal) {
  if (!nonblank(projectId)) throw new Error("Select a project first.");
  const { data } = await axiosInstance.get("/api/agents/summary/datasets", { params: { projectId }, signal });
  if (!Array.isArray(data) || data.some(item => !nonblank(item?.nodeId) || !nonblank(item?.fileName))) {
    throw new Error("Invalid summary datasets response.");
  }
  return data;
}

export const startDatasetSummary = async options => response(
  await axiosInstance.post("/api/agents/summaries", summaryTask(options))
);
export const getDatasetSummary = async (id, signal) => response(
  await axiosInstance.get(`/api/agents/summaries/${encodeURIComponent(id)}`, { signal })
);
export const cancelDatasetSummary = async id => response(
  await axiosInstance.delete(`/api/agents/summaries/${encodeURIComponent(id)}`)
);

// Closing the view stops observation, never execution. Requests never overlap.
export async function pollDatasetSummary({ id, signal, onUpdate, interval = 1000 }) {
  const aborted = () => new DOMException("Summary observation stopped", "AbortError");
  for (;;) {
    if (signal.aborted) throw aborted();
    const run = await getDatasetSummary(id, signal);
    if (signal.aborted) throw aborted();
    onUpdate(run);
    if (run.state !== "RUNNING") return run;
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

export function summaryErrorMessage(error, fallback) {
  const status = error?.response?.status;
  if (status === 404) return "This summary expired or is no longer available. Start a new overview.";
  if (status === 409) return "An agent task is already running. Wait for it to finish before starting another.";
  if (status === 503) return "Dataset summaries are currently unavailable.";
  const message = error?.response?.data;
  return typeof message === "string" && message.trim() ? message : fallback;
}

export const summaryText = value => typeof value === "string" || typeof value === "number" || typeof value === "boolean"
  ? String(value) : "Not available";
