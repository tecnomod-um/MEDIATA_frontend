import React, { useEffect, lazy, Suspense } from "react";
import "./index.css";
import ReactDOM from "react-dom/client";
import { HashRouter, Routes, Route } from "react-router-dom";
import ErrorBoundary from "./components/Navigation/ErrorBoundary/errorBoundary";
import Navbar from "./components/Navigation/Navbar/navbar";
import ProtectedRoute from "./components/Navigation/ProtectedRoute/protectedRoute";
import { AuthProvider, useAuth } from "./context/authContext";
import { NodeProvider } from "./context/nodeContext";
import { setupAxiosInterceptors } from "./util/axiosSetup";
import Discovery from "./pages/harmonization/discovery";
import Alignment from "./pages/harmonization/alignment";
import SemanticIntegration from "./pages/harmonization/semanticIntegration";
import HL7FHIR from "./pages/harmonization/hl7FHIR";
import AgentTray from "./components/Agents/AgentTray/agentTray";
import { AgentProjectProvider } from "./context/agentProjectContext";
import { SafeUiIntentProvider } from "./context/safeUiIntentContext";
import { AgentDockProvider } from "./context/agentDockContext";
import { AgentAlignmentProvider } from './context/agentAlignmentContext';

const Main = lazy(() => import("./pages/main/main"));
const Login = lazy(() => import("./pages/login/login"));
const About = lazy(() => import("./pages/about/about"));
const Tutorial = lazy(() => import("./pages/tutorial/tutorial"));
const Nodes = lazy(() => import("./pages/nodes/nodes"));
const Projects = lazy(() => import("./pages/projects/projects"));

// Application entry point and routing configuration
const App = () => {
  const { logout, isAuthenticated, isLoading } = useAuth();
  const showAgents = isAuthenticated && !isLoading;

  useEffect(() => {
    setupAxiosInterceptors(logout);
  }, [logout]);

  return (
    <AgentProjectProvider enabled={isAuthenticated}>
    <AgentAlignmentProvider enabled={showAgents}>
    <SafeUiIntentProvider enabled={isAuthenticated}>
    <AgentDockProvider enabled={showAgents}>
      <div id="overlay"></div>
      <Navbar />
      {showAgents && <AgentTray />}
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Main />} />
          <Route path="/about" element={<About />} />
          <Route path="/login" element={<Login />} />
          <Route path="/tutorial" element={<Tutorial />} />
          <Route element={<ProtectedRoute nodeRequired={false} />}>
            <Route path="/projects" element={<Projects />} />
            <Route path="/nodes" element={<Nodes />} />
          </Route>
          <Route element={<ProtectedRoute nodeRequired={true} />}>
            <Route path="/discovery" element={<Discovery />} />
          </Route>
          <Route element={<ProtectedRoute nodeRequired={true} />}>
            <Route path="/alignment" element={<Alignment />} />
          </Route>
          <Route element={<ProtectedRoute nodeRequired={true} />}>
            <Route path="/semanticintegration" element={<SemanticIntegration />} />
          </Route>
          <Route element={<ProtectedRoute nodeRequired={true} />}>
            <Route path="/hl7fhir" element={<HL7FHIR />} />
          </Route>
        </Routes>
      </Suspense>
    </AgentDockProvider>
    </SafeUiIntentProvider>
    </AgentAlignmentProvider>
    </AgentProjectProvider>
  );
};

const root = ReactDOM.createRoot(document.getElementById("root"));

root.render(
  <ErrorBoundary>
    <HashRouter>
      <NodeProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </NodeProvider>
    </HashRouter>
  </ErrorBoundary>
);
