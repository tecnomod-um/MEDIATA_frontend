import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axiosInstance from "./axiosSetup";
import {
  summaryAvailable, summaryTask, featureComparisons, releasedFeatures, summaryText,
  getSummaryDatasets, startDatasetSummary, getDatasetSummary, cancelDatasetSummary,
  pollDatasetSummary, summaryErrorMessage,
} from "./agentSummaries";

vi.mock("./axiosSetup", () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
const dataset = { nodeId: "node-1", nodeName: "Node", fileName: "data.csv", sizeBytes: 40 };
const features = [{ name: "age", type: "continuous" }, { name: "group", type: "categorical" }, { name: "date", type: "date" }];
const options = { projectId: "project-1", dataset, features };
const filter = (feature = "age", comparison = "GREATER", values = ["0"]) => ({ feature, comparison, values });
const run = (state = "RUNNING") => ({ id: "run-1", action: "summarize-dataset", projectId: "project-1", state, report: null });
beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.useRealTimers());

describe("summary task contracts", () => {
  it("only exposes a confirmed enabled catalogue action", () => {
    expect(summaryAvailable({ enabled: true, actions: [{ id: "summarize-dataset" }] })).toBe(true);
    for (const catalogue of [null, {}, { enabled: false, actions: [{ id: "summarize-dataset" }] }, { enabled: true, actions: [{ id: "inspect-project" }] }]) {
      expect(summaryAvailable(catalogue)).toBe(false);
    }
  });

  it("overview has no invented variables, filters, type, or credentials", () => {
    expect(summaryTask({ ...options, kerberosTGT: "secret", prompt: "ignored" })).toEqual({
      projectId: "project-1", nodeId: "node-1", fileName: "data.csv", variables: [], filters: [],
    });
  });

  it("serializes explicit refinements, preserving category strings and zero", () => {
    expect(summaryTask({ ...options, variables: ["age"], filters: [filter(), filter("group", "EQUAL", [" A "])] })).toEqual({
      projectId: "project-1", nodeId: "node-1", fileName: "data.csv", variables: ["age"],
      filters: [filter(), filter("group", "EQUAL", [" A "])],
    });
  });

  it("enforces 30 distinct released variables and 8 explicit filters", () => {
    const many = Array.from({ length: 31 }, (_, index) => ({ name: `v${index}`, type: "continuous" }));
    const task = { ...options, features: many, variables: many.slice(0, 30).map(item => item.name), filters: Array.from({ length: 8 }, () => filter("v0")) };
    expect(summaryTask(task).variables).toHaveLength(30);
    expect(() => summaryTask({ ...task, variables: many.map(item => item.name) })).toThrow("30");
    expect(() => summaryTask({ ...task, filters: [...task.filters, filter("v0")] })).toThrow("8");
    expect(() => summaryTask({ ...options, variables: ["age", "age"] })).toThrow("distinct");
    expect(() => summaryTask({ ...options, variables: ["not-released"] })).toThrow("released");
  });

  it.each([
    filter("not-released"), filter("group", "GREATER", ["A"]), filter("age", "UNKNOWN"),
    filter("age", "BETWEEN", ["1"]), filter("age", "EQUAL", [""]), filter("age", "EQUAL", [" "]),
    filter("age", "EQUAL", ["NaN"]), filter("age", "EQUAL", ["Infinity"]), filter("age", "EQUAL", [1]),
    filter("age", "BETWEEN", ["9", "2"]), filter("date", "BETWEEN", ["2026-02-01", "2026-01-01"]),
    filter("date", "EQUAL", ["2026-02-30"]), filter("date", "EQUAL", ["not-a-date"]),
  ])("rejects unsafe or incomplete refinement %j", invalid => {
    expect(() => summaryTask({ ...options, filters: [invalid] })).toThrow();
  });

  it("allows equal range bounds and dates, categorical EQUAL only, no unknown type guesses", () => {
    expect(summaryTask({ ...options, filters: [filter("age", "BETWEEN", ["2", "2"]), filter("date", "EQUAL", ["2026-12-01"])] }).filters).toHaveLength(2);
    expect(featureComparisons(features[1])).toEqual(["EQUAL"]);
    expect(featureComparisons({ type: "mystery" })).toEqual([]);
    expect(releasedFeatures({ features: [...features, {}, null] })).toEqual(features);
    expect(releasedFeatures({})).toEqual([]);
    expect(summaryText(0)).toBe("0");
    expect(summaryText({ raw: "private" })).toBe("Not available");
  });

  it.each([{ projectId: "" }, { dataset: null }, { dataset: { nodeId: "n" } }])("requires an exact dataset and project: %j", change => {
    expect(() => summaryTask({ ...options, ...change })).toThrow("Select a project and dataset");
  });
});

describe("summary authenticated API", () => {
  it("lists only project-scoped datasets with an abort signal", async () => {
    const controller = new AbortController();
    axiosInstance.get.mockResolvedValue({ data: [dataset] });
    expect(await getSummaryDatasets("project-1", controller.signal)).toEqual([dataset]);
    expect(axiosInstance.get).toHaveBeenCalledExactlyOnceWith("/api/agents/summary/datasets", { params: { projectId: "project-1" }, signal: controller.signal });
  });
  it.each([null, {}, [{ nodeId: "node-1" }]])("rejects malformed dataset lists %j", async data => {
    axiosInstance.get.mockResolvedValue({ data });
    await expect(getSummaryDatasets("project-1")).rejects.toThrow("Invalid summary datasets");
  });
  it("starts an overview with only the defined contract fields", async () => {
    axiosInstance.post.mockResolvedValue({ data: run() });
    expect(await startDatasetSummary(options)).toEqual(run());
    expect(axiosInstance.post).toHaveBeenCalledExactlyOnceWith("/api/agents/summaries", summaryTask(options));
  });
  it("does not submit invalid tasks", async () => {
    await expect(startDatasetSummary({ ...options, filters: [filter("group", "LESS", ["a"])] })).rejects.toThrow();
    expect(axiosInstance.post).not.toHaveBeenCalled();
    await expect(getSummaryDatasets(null)).rejects.toThrow("Select a project");
    expect(axiosInstance.get).not.toHaveBeenCalled();
  });
  it("uses encoded IDs for status and explicit cancellation", async () => {
    const controller = new AbortController();
    axiosInstance.get.mockResolvedValue({ data: run() });
    axiosInstance.delete.mockResolvedValue({ data: run("CANCELLED") });
    await getDatasetSummary("run/1", controller.signal);
    expect(axiosInstance.get).toHaveBeenCalledWith("/api/agents/summaries/run%2F1", { signal: controller.signal });
    expect(await cancelDatasetSummary("run/1")).toEqual(run("CANCELLED"));
    expect(axiosInstance.delete).toHaveBeenCalledExactlyOnceWith("/api/agents/summaries/run%2F1");
  });
  it.each([{ ...run(), id: null }, { ...run(), action: "inspect-project" }, { ...run(), state: "UNKNOWN" }])("rejects malformed runs %j", async data => {
    axiosInstance.get.mockResolvedValue({ data });
    await expect(getDatasetSummary("run-1")).rejects.toThrow("Invalid dataset summary");
  });
});

describe("summary observation", () => {
  it("polls at one second without overlapping and stops at completion", async () => {
    vi.useFakeTimers();
    let finish;
    axiosInstance.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ data: run("COMPLETED") });
    const onUpdate = vi.fn();
    const pending = pollDatasetSummary({ id: "run-1", signal: new AbortController().signal, onUpdate });
    await vi.advanceTimersByTimeAsync(3000);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    finish({ data: run() });
    await vi.advanceTimersByTimeAsync(999);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual(run("COMPLETED"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(axiosInstance.get).toHaveBeenCalledTimes(2);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"])("stops at %s", async state => {
    axiosInstance.get.mockResolvedValue({ data: run(state) });
    await pollDatasetSummary({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() });
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
  });
  it("closing stops timers without DELETE and reopening resumes observation", async () => {
    vi.useFakeTimers();
    axiosInstance.get.mockResolvedValue({ data: run() });
    const controller = new AbortController();
    const pending = pollDatasetSummary({ id: "run-1", signal: controller.signal, onUpdate: vi.fn() });
    const stopped = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await stopped;
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.getTimerCount()).toBe(0);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    expect(axiosInstance.delete).not.toHaveBeenCalled();
    axiosInstance.get.mockResolvedValue({ data: run("COMPLETED") });
    expect(await pollDatasetSummary({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() })).toEqual(run("COMPLETED"));
  });
  it("ignores late responses after closing", async () => {
    let finish;
    axiosInstance.get.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const controller = new AbortController(), onUpdate = vi.fn();
    const pending = pollDatasetSummary({ id: "run-1", signal: controller.signal, onUpdate });
    controller.abort(); finish({ data: run("COMPLETED") });
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(axiosInstance.delete).not.toHaveBeenCalled();
  });
  it("surfaces polling errors without cancelling or infinite retries", async () => {
    const error = { response: { status: 404 } };
    axiosInstance.get.mockRejectedValue(error);
    await expect(pollDatasetSummary({ id: "run-1", signal: new AbortController().signal, onUpdate: vi.fn() })).rejects.toBe(error);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    expect(axiosInstance.delete).not.toHaveBeenCalled();
    expect(summaryErrorMessage(error, "fallback")).toContain("expired");
    expect(summaryErrorMessage({ response: { status: 409 } }, "fallback")).toContain("already running");
    expect(summaryErrorMessage({ response: { status: 503 } }, "fallback")).toContain("unavailable");
    expect(summaryErrorMessage({ response: { data: {} } }, "fallback")).toBe("fallback");
  });
});
