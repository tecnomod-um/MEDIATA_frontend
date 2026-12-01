import { describe, expect, it } from "vitest";
import { inspectionFailureMessage, inspectionProjectName, inspectionReportData } from "./inspectionReportData";

describe("typed project inspection report", () => {
  it("projects only node availability, configured flags, readable failures, and compact trace fields", () => {
    const data = inspectionReportData({
      conversationId: "internal-conversation",
      projects: [{ id: "other-project", name: "Not in selected scope" }],
      capabilities: { semanticIntegration: true, hl7fhir: false },
      nodes: [{ nodeId: "n1", name: "Research node", metadataAvailable: true, fdpAvailable: false }],
      failures: [{ operation: "nodes.fdp_metadata", nodeId: "n1", error: { code: "TIMEOUT", message: "The node did not respond." } }],
      messages: [{ operation: "nodes.metadata", performative: "INFORM", sender: "agent-a", receiver: "agent-b", replyWith: "header" }],
    });
    expect(data).toEqual({
      nodes: [{ id: "n1", name: "Research node", metadataAvailable: true, fdpAvailable: false }],
      failures: [{ operation: "Read FDP metadata", node: "Research node", message: "The node did not respond." }],
      capabilities: [{ label: "Semantic integration", configured: true }, { label: "HL7 FHIR", configured: false }],
      messages: [{ operation: "Read node metadata", performative: "INFORM" }],
    });
    expect(data).not.toHaveProperty("projects");
    expect(data.messages[0]).not.toHaveProperty("sender");
  });

  it("handles an empty report without inventing successful checks or capability flags", () => {
    expect(inspectionReportData({})).toEqual({ nodes: [], failures: [], capabilities: [], messages: [] });
  });

  it("preserves unknown availability as unchecked rather than unavailable", () => {
    const data = inspectionReportData({ nodes: [{ nodeId: "n1" }] });
    expect(data.nodes[0]).toEqual({ id: "n1", name: "n1", metadataAvailable: undefined, fdpAvailable: undefined });
  });

  it("keeps failures meaningful when a node was not included in the partial report", () => {
    expect(inspectionReportData({ failures: [{ operation: "nodes.metadata", nodeId: "n2", error: "Access denied" }] }).failures)
      .toEqual([{ operation: "Read node metadata", node: "n2", message: "Access denied" }]);
    expect(inspectionFailureMessage(null)).toBe("The inspection could not complete this check.");
  });
});

describe("project display name", () => {
  it("prefers the selected route's display name", () => {
    expect(inspectionProjectName("p1", "Selected project", '{"id":"p1","name":"Old name"}')).toBe("Selected project");
  });

  it.each(["id", "projectId"])("falls back to the matching stored project by %s", key => {
    expect(inspectionProjectName("p1", null, JSON.stringify({ [key]: "p1", name: "Stored project" }))).toBe("Stored project");
  });

  it.each([null, "invalid JSON", '{"id":"p2","name":"Wrong project"}', '{"id":"p1","name":""}'])(
    "does not display stale or invalid stored project names: %s", stored => {
      expect(inspectionProjectName("p1", undefined, stored)).toBe("p1");
    }
  );
});
