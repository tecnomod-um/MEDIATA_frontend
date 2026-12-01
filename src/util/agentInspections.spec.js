import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axiosInstance from "./axiosSetup";
import {
  getAgentActions, startProjectInspection, getProjectInspection, cancelProjectInspection,
  pollProjectInspection, inspectionErrorMessage,
} from "./agentInspections";

vi.mock("./axiosSetup", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

const run = (state = "RUNNING") => ({
  id: "run-1", action: "inspect-project", projectId: "project-1", state,
  startedAt: "2026-12-01T10:00:00Z", finishedAt: null, report: null, error: null,
});

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.useRealTimers());

describe("predefined inspection API", () => {
  it.each([
    { enabled: false, actions: [] },
    { enabled: true, actions: [{ id: "inspect-project", label: "Inspect project", readOnly: true, maxNodes: 3 }] },
  ])("reads the catalogue through the authenticated client: %j", async catalogue => {
    const controller = new AbortController();
    axiosInstance.get.mockResolvedValue({ data: catalogue });
    expect(await getAgentActions(controller.signal)).toEqual(catalogue);
    expect(axiosInstance.get).toHaveBeenCalledWith("/api/agents/actions", { signal: controller.signal });
  });

  it("rejects malformed catalogues", async () => {
    axiosInstance.get.mockResolvedValue({ data: { enabled: true } });
    await expect(getAgentActions()).rejects.toThrow("Invalid agent actions response");
  });

  it("starts only the selected project with the three-node limit", async () => {
    axiosInstance.post.mockResolvedValue({ status: 202, data: run() });
    expect(await startProjectInspection("project-1")).toEqual(run());
    expect(axiosInstance.post).toHaveBeenCalledExactlyOnceWith("/api/agents/inspections", { projectId: "project-1", maxNodes: 3 });
  });

  it.each([undefined, null, "", "  "])("does not submit an unscoped project: %s", async projectId => {
    await expect(startProjectInspection(projectId)).rejects.toThrow("Select a project");
    expect(axiosInstance.post).not.toHaveBeenCalled();
  });

  it("reads and explicitly cancels using the encoded run ID", async () => {
    const controller = new AbortController();
    axiosInstance.get.mockResolvedValue({ status: 200, data: run() });
    axiosInstance.delete.mockResolvedValue({ status: 200, data: run("CANCELLED") });
    expect(await getProjectInspection("run/1", controller.signal)).toEqual(run());
    expect(axiosInstance.get).toHaveBeenCalledWith("/api/agents/inspections/run%2F1", { signal: controller.signal });
    expect(await cancelProjectInspection("run/1")).toEqual(run("CANCELLED"));
    expect(axiosInstance.delete).toHaveBeenCalledExactlyOnceWith("/api/agents/inspections/run%2F1");
  });

  it.each([{ ...run(), state: "UNKNOWN" }, { ...run(), id: null }, { ...run(), action: "other" }])(
    "rejects invalid inspection responses", async data => {
      axiosInstance.get.mockResolvedValue({ data });
      await expect(getProjectInspection("run-1")).rejects.toThrow("Invalid project inspection response");
    }
  );

  it("retains structured partial results and errors unchanged", async () => {
    const partial = { ...run("PARTIAL"), report: { nodes: [], failures: [{ operation: "nodes.metadata" }] }, error: { message: "Unavailable" } };
    axiosInstance.get.mockResolvedValue({ data: partial });
    expect(await getProjectInspection("run-1")).toEqual(partial);
  });
});

describe("inspection observation", () => {
  it("polls every second, then stops at completion", async () => {
    vi.useFakeTimers();
    axiosInstance.get.mockResolvedValueOnce({ data: run() }).mockResolvedValueOnce({ data: run("COMPLETED") });
    const onUpdate = vi.fn();
    const pending = pollProjectInspection({ id: "run-1", signal: new AbortController().signal, onUpdate });
    await vi.advanceTimersByTimeAsync(0);
    expect(onUpdate).toHaveBeenCalledWith(run());
    await vi.advanceTimersByTimeAsync(999);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(run("COMPLETED"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(axiosInstance.get).toHaveBeenCalledTimes(2);
    expect(axiosInstance.delete).not.toHaveBeenCalled();
  });

  it.each(["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"])("stops at terminal state %s", async state => {
    axiosInstance.get.mockResolvedValue({ data: run(state) });
    const onUpdate = vi.fn();
    expect(await pollProjectInspection({ id: "run-1", signal: new AbortController().signal, onUpdate })).toEqual(run(state));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(run(state));
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
  });

  it("stops on modal close without cancelling, and can resume the same run", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    axiosInstance.get.mockResolvedValue({ data: run() });
    const pending = pollProjectInspection({ id: "run-1", signal: controller.signal, onUpdate: vi.fn() });
    const stopped = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await stopped;
    await vi.advanceTimersByTimeAsync(5000);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(axiosInstance.delete).not.toHaveBeenCalled();
    axiosInstance.get.mockResolvedValue({ data: run("COMPLETED") });
    expect(await pollProjectInspection({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() })).toEqual(run("COMPLETED"));
  });

  it("ignores a late response after closing while a request is outstanding", async () => {
    let finish;
    axiosInstance.get.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const controller = new AbortController(), onUpdate = vi.fn();
    const pending = pollProjectInspection({ id: "run-1", signal: controller.signal, onUpdate });
    controller.abort();
    finish({ data: run("COMPLETED") });
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(axiosInstance.delete).not.toHaveBeenCalled();
  });

  it("does not overlap requests when the server takes longer than one second", async () => {
    vi.useFakeTimers();
    let finish;
    axiosInstance.get.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const pending = pollProjectInspection({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() });
    await vi.advanceTimersByTimeAsync(3000);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    finish({ data: run("COMPLETED") });
    await pending;
  });

  it("surfaces polling errors without cancelling or retrying indefinitely", async () => {
    const error = { response: { status: 404, data: "Not found" } };
    axiosInstance.get.mockRejectedValue(error);
    await expect(pollProjectInspection({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() })).rejects.toBe(error);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    expect(axiosInstance.delete).not.toHaveBeenCalled();
  });
});

it.each([
  [404, "expired"], [409, "already running"], [503, "disabled or unavailable"],
])("explains status %s", (status, message) => {
  expect(inspectionErrorMessage({ response: { status } }, "Fallback")).toContain(message);
});

it("uses safe plain-text server errors, otherwise a contextual fallback", () => {
  expect(inspectionErrorMessage({ response: { data: "Project is not accessible" } }, "Fallback")).toBe("Project is not accessible");
  expect(inspectionErrorMessage({ response: { data: {} } }, "Fallback")).toBe("Fallback");
  expect(inspectionErrorMessage(new Error("Network error"), "Fallback")).toBe("Fallback");
});
