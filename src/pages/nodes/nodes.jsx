import React, { useCallback, useEffect, useState } from "react";
import { getNodeList, getNodeInfo, getNodeMetadata, nodeAuth } from "../../util/petitionHandler";
import NodeScene from "../../components/Nodes/NodeScene/nodeScene";
import NodesStyles from "./nodes.module.css";
import { useNode } from "../../context/nodeContext";
import config from "../../config";
import { toast, ToastContainer } from "react-toastify";
import { useLocation, useNavigate } from "react-router-dom";
import MetadataDisplay from "../../components/Nodes/MetadataDisplay/metadataDisplay";
import JoinedNodesDisplay from "../../components/Nodes/JoinedNodesDisplay/joinedNodesDisplay";
import SchemaTray from "../../components/Common/SchemaTray/schemaTray";
import { lightenColor } from "../../util/colors";
import { storeNodeRoutingEntry } from "../../util/nodeAxiosSetup";
import ProjectInspection from "../../components/Agents/ProjectInspection/projectInspection";
import DatasetSummary from "../../components/Agents/DatasetSummary/datasetSummary";

function buildFairDataPointUrl(node) {
  const baseUrl = node?.serviceUrl || node?.ip;
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") return null;
  return `${baseUrl.replace(/\/+$/, "")}/taniwha/fdp`;
}

function rememberNodeRouting(node, routing = {}) {
  const serviceUrl = node?.serviceUrl || node?.ip;
  if (!serviceUrl) return;
  storeNodeRoutingEntry(serviceUrl, routing);
}

// Node selection page. Based on the 3D node scene
const Nodes = () => {
  const [nodes, setNodes] = useState([]);
  const [error, setError] = useState(null);
  const [showError, setShowError] = useState(false);
  const [initialFetchDone, setInitialFetchDone] = useState(false);
  const [schema, setSchema] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [fairDataPointEnabled, setFairDataPointEnabled] = useState(null);
  const [showMetadataModal, setShowMetadataModal] = useState(false);
  const [loadingMetadata, setLoadingMetadata] = useState(false);
  const [accessingNode, setAccessingNode] = useState(false);
  const [joinedNodes, setJoinedNodes] = useState([]);
  const [showJoinedNodesModal, setShowJoinedNodesModal] = useState(false);
  const { selectNode, selectNodes } = useNode();

  const navigate = useNavigate();
  const location = useLocation();
  const projectId = location.state?.projectId;

  useEffect(() => {
    const fetchNodes = async () => {
      try {
        const data = await getNodeList(projectId);
        if (!Array.isArray(data)) return;
        setNodes((currentNodes) => {
          const newNodes = data.map((node) => {
            rememberNodeRouting(node, {
              proxyRequired: node.proxyRequired,
              proxyBasePath: node.proxyBasePath,
            });
            const existingNode = currentNodes.find((item) => item.nodeId === node.nodeId);
            return {
              ...node,
              position: existingNode
                ? existingNode.position
                : {
                  x: (Math.random() - 0.5) * 10,
                  y: (Math.random() - 0.5) * 10,
                  z: 0,
                },
            };
          });

          const nodesChanged =
            newNodes.length !== currentNodes.length ||
            newNodes.some((newNode, idx) => {
              const oldNode = currentNodes[idx];
              if (!oldNode) return true;
              return Object.keys(newNode).some(
                (key) => newNode[key] !== oldNode[key]
              );
            });

          return nodesChanged ? newNodes : currentNodes;
        });
        setShowError(false);
        setTimeout(() => {
          setError(null);
        }, 500);
        setInitialFetchDone(true);
      } catch (err) {
        console.error("Failed to fetch nodes:", err);
        setError("Failed to fetch nodes");
        setShowError(true);
        setInitialFetchDone(true);
      }
    };

    fetchNodes();
    const intervalId = setInterval(fetchNodes, config.pollingInterval);
    return () => clearInterval(intervalId);
  }, [projectId]);

  useEffect(() => {
    if (initialFetchDone) {
      toast.info(
        "Double click nodes to enter them or drag them around. To work inside multiple at once, drag them together.",
        {
          position: "top-left",
          autoClose: 6000,
          hideProgressBar: true,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: false,
        }
      );
    }
  }, [initialFetchDone]);

  const handleNodeClick = useCallback(async (nodeId) => {
    const node = nodes.find((n) => n.nodeId === nodeId);
    if (!node) {
      console.error(`Node with ID ${nodeId} not found.`);
      return;
    }
    const lighterHeaderColor = lightenColor(node.color, 20);
    setSelectedNode({ ...node, lighterHeaderColor });
    setMetadata(null);
    setFairDataPointEnabled(null);
    setLoadingMetadata(true);
    setShowMetadataModal(true);

    try {
      const fetchedData = await getNodeMetadata(nodeId);
      setMetadata(fetchedData.metadata);
      setFairDataPointEnabled(
        typeof fetchedData.fairDataPointEnabled === "boolean"
          ? fetchedData.fairDataPointEnabled
          : null
      );
    } catch (err) {
      console.error("Failed to fetch node metadata:", err);
      setError("Failed to fetch node metadata");
      setShowError(true);
    } finally {
      setLoadingMetadata(false);
    }
  }, [nodes]);

  const handleAccessNode = async () => {
    setAccessingNode(true);
    try {
      const response = await getNodeInfo(selectedNode.nodeId);
      if (response.error) throw new Error(response.error);

      const { token, nodeInfo } = response;
      rememberNodeRouting(nodeInfo, {
        proxyRequired: response.proxyRequired,
        proxyBasePath: response.proxyBasePath,
      });
      const validationResponse = await nodeAuth(nodeInfo.serviceUrl, token);
      if (validationResponse.error) throw new Error(validationResponse.error);

      selectNode(nodeInfo);
      setShowMetadataModal(false);
      setTimeout(() => {
        navigate("/discovery");
      }, 200);
    } catch (err) {
      console.error("Failed to fetch node info:", err.message);
      setError(err.message);
      setShowError(true);
    } finally {
      setAccessingNode(false);
    }
  };


  const handleJoinNodesDoubleClick = useCallback((joinedNodeIds) => {
    const groupNodes = nodes.filter((n) => joinedNodeIds.includes(n.nodeId));
    setJoinedNodes(groupNodes);
    setShowJoinedNodesModal(true);
  }, [nodes]);

  const handleAccessJoinedNodes = async () => {
    setAccessingNode(true);
    try {
      const accessPromises = joinedNodes.map(async (node) => {
        const response = await getNodeInfo(node.nodeId);
        if (response.error) throw new Error(response.error);
        const { token, nodeInfo } = response;
        rememberNodeRouting(nodeInfo, {
          proxyRequired: response.proxyRequired,
          proxyBasePath: response.proxyBasePath,
        });
        const validationResponse = await nodeAuth(nodeInfo.serviceUrl, token);
        if (validationResponse.error) throw new Error(validationResponse.error);
        return { ...nodeInfo, jwtNodeToken: validationResponse.jwtNodeToken };
      });
      const accessedNodes = await Promise.all(accessPromises);
      selectNodes(accessedNodes);
      setShowJoinedNodesModal(false);
      navigate("/discovery");
    } catch (err) {
      console.error("Failed to access joined nodes:", err.message);
      setError(err.message);
      setShowError(true);
    } finally {
      setAccessingNode(false);
    }
  };


  return (
    <div className={NodesStyles.container}>
      {error && (
        <div
          className={`${NodesStyles.error} ${showError ? NodesStyles.fadeIn : NodesStyles.fadeOut
            }`}
        >
          {error}
        </div>
      )}
      {initialFetchDone && nodes.length === 0 && (
        <div className={`${NodesStyles.noNodes} ${NodesStyles.fadeIn}`}>
          No nodes connected to the system
        </div>
      )}
      <NodeScene
        nodes={nodes}
        onNodeClick={handleNodeClick}
        onJoinNodesDoubleClick={handleJoinNodesDoubleClick}
      />
      {projectId != null && <div className={NodesStyles.agentActions} key={projectId}>
        <ProjectInspection projectId={projectId} projectName={location.state?.projectName || location.state?.selectedProject?.name} />
        <DatasetSummary projectId={projectId} projectName={location.state?.projectName || location.state?.selectedProject?.name} />
      </div>}
      <MetadataDisplay
        isOpen={showMetadataModal}
        metadata={metadata}
        fairDataPointEnabled={fairDataPointEnabled}
        fairDataPointUrl={buildFairDataPointUrl(selectedNode)}
        loadingMetadata={loadingMetadata}
        accessingNode={accessingNode}
        headerColor={selectedNode?.lighterHeaderColor || "#D2743C"}
        nodeName={selectedNode?.name || "Node"}
        nodeDescription={selectedNode?.description || ""}
        closeModal={() => setShowMetadataModal(false)}
        onAccessNode={handleAccessNode}
      />
      <JoinedNodesDisplay
        isOpen={showJoinedNodesModal}
        joinedNodes={joinedNodes}
        onClose={() => setShowJoinedNodesModal(false)}
        onAccessJoinedNodes={handleAccessJoinedNodes}
        accessingNode={accessingNode}
      />
      <SchemaTray
        error={error}
        setError={setError}
        setShowError={setShowError}
        nodesFetched={initialFetchDone}
        externalSchema={schema}
        onSchemaChange={(newSchema) => setSchema(newSchema)}
      />
      <ToastContainer
        autoClose={2000}
        hideProgressBar={true}
        className={NodesStyles.toastContainer}
        toastClassName={NodesStyles.toast}
      />
    </div>
  );
};

export default Nodes;
