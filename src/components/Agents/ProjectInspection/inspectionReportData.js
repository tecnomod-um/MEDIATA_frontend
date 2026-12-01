const operationLabels = {
  "system.capabilities": "Read configured capabilities",
  "projects.list": "List accessible projects",
  "nodes.list": "List project nodes",
  "nodes.metadata": "Read node metadata",
  "nodes.fdp_metadata": "Read FDP metadata",
};

const operationLabel = operation => operationLabels[operation] || operation || "Inspection";
export const inspectionFailureMessage = error => typeof error === "string"
  ? error : error?.message || "The inspection could not complete this check.";

export function inspectionProjectName(projectId, routeName, storedProject) {
  if (typeof routeName === "string" && routeName.trim()) return routeName;
  try {
    const project = JSON.parse(storedProject);
    if (String(project?.id ?? project?.projectId) === String(projectId) && typeof project?.name === "string" && project.name.trim()) {
      return project.name;
    }
  } catch { /* A missing or stale project preference must not block inspection. */ }
  return String(projectId);
}

// Only project-relevant report fields belong in the results view.
export function inspectionReportData(report) {
  const nodes = (report.nodes || []).map(node => ({
    id: node.nodeId,
    name: node.name || node.nodeId || "Unnamed node",
    metadataAvailable: node.metadataAvailable,
    fdpAvailable: node.fdpAvailable,
  }));
  return {
    nodes,
    failures: (report.failures || []).map(failure => ({
      operation: operationLabel(failure.operation),
      node: nodes.find(node => node.id === failure.nodeId)?.name || failure.nodeId,
      message: inspectionFailureMessage(failure.error),
    })),
    capabilities: [
      ["Semantic integration", report.capabilities?.semanticIntegration],
      ["HL7 FHIR", report.capabilities?.hl7fhir],
    ].filter(([, configured]) => typeof configured === "boolean").map(([label, configured]) => ({ label, configured })),
    messages: (report.messages || []).map(message => ({
      operation: operationLabel(message.operation),
      performative: message.performative || "Unknown",
    })),
  };
}
