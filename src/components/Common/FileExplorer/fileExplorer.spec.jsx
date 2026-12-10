import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { vi } from "vitest";
import { toast } from "react-toastify";
import FileExplorer from "./fileExplorer";
import FileTypeIcon from "./fileTypeIcon";
import FileToolbar from "./fileToolbar";
import DeleteConfirmation from "./deleteConfirmation";
import CleanPanel from "./cleanPanel";
import FileTable from "./fileTable";
import * as petitionHandler from "../../../util/petitionHandler";

vi.mock("../../../util/petitionHandler", () => ({
  __esModule: true,
  listExplorerFiles: vi.fn(),
  renameExplorerFile: vi.fn(),
  deleteExplorerFile: vi.fn(),
  startCleaningBatch: vi.fn(),
  getCleaningBatch: vi.fn(),
  startCleanExplorerFile: vi.fn(),
  validateCleanExplorerFile: vi.fn(),
  getCleanExplorerFileStatus: vi.fn(),
  getCleanExplorerFileResult: vi.fn(),
  getNormalizationStats: vi.fn(),
  cleanExplorerFile: vi.fn(),
  processSelectedDatasets: vi.fn(),
  getProcessSelectedDatasetsStatus: vi.fn(),
  getProcessSelectedDatasetsResult: vi.fn(),
  cancelProcessSelectedDatasetsJob: vi.fn(),
  extractDatasetElements: vi.fn(),
  fetchElementFile: vi.fn(),
  suggestMappings: vi.fn(),
}));

vi.mock("../../../util/nodeAxiosSetup", () => ({
  __esModule: true,
  updateNodeAxiosBaseURL: vi.fn(),
}));

vi.mock("react-toastify", () => ({
  __esModule: true,
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("react-router-dom", () => ({
  __esModule: true,
  useNavigate: vi.fn(() => vi.fn()),
}));

const cssModuleMock = new Proxy(
  {},
  {
    get: (_, key) => String(key),
  }
);

vi.mock("./fileExplorer.module.css", () => ({
  __esModule: true,
  default: new Proxy(
    {},
    {
      get: (_, key) => String(key),
    }
  ),
}));

vi.mock("@mui/material/IconButton", () => ({
  __esModule: true,
  default: function IconButton(props) {
    return (
      <button
        type="button"
        aria-label={props["aria-label"]}
        title={props.title}
        disabled={props.disabled}
        onClick={props.onClick}
        className={props.className}
      >
        {props.children}
      </button>
    );
  },
}));

vi.mock("@mui/icons-material/Close", () => ({
  __esModule: true,
  default: () => <span data-testid="CloseIcon" />,
}));

vi.mock("@mui/icons-material/Refresh", () => ({
  __esModule: true,
  default: () => <span data-testid="RefreshIcon" />,
}));

vi.mock("@mui/icons-material/ArrowBack", () => ({
  __esModule: true,
  default: () => <span data-testid="ArrowBackIcon" />,
}));

vi.mock("react-switch", () => ({
  __esModule: true,
  default: ({ checked, onChange, disabled, ...props }) => (
    <input
      type="checkbox"
      role="switch"
      aria-label={props["aria-label"] || "switch"}
      checked={!!checked}
      disabled={!!disabled}
      onChange={(e) => onChange?.(e.target.checked)}
    />
  ),
}));

vi.mock("react-transition-group", () => ({
  __esModule: true,
  CSSTransition: ({ in: inProp, children }) => (inProp ? <>{children}</> : null),
}));
describe("FileExplorer Main Component", () => {
  const version = "a".repeat(64);
  const validation = { valid: true, sourceVersion: version, cleaningBatchProtocolVersion: 1 };
  const expectBatchOptions = (options, count) => {
    expect(petitionHandler.startCleaningBatch).toHaveBeenCalledTimes(1);
    const request = petitionHandler.startCleaningBatch.mock.calls[0][0];
    expect(request.files).toHaveLength(count);
    expect(request.requestId).toMatch(/^[0-9a-f-]{36}$/);
    for (const file of request.files) expect(file).toMatchObject({nodeId:"node1",sourceVersion:version,options});
  };
  const node = { nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" };

  const renderOpenExplorer = (props = {}) =>
    render(<FileExplorer nodes={[node]} category="clinical" isOpen={true} {...props} />);

  const selectFile = async (name = "file1.csv") => {
    const fileName = await screen.findByText(name);
    fireEvent.click(fileName.closest('[role="button"]'));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    petitionHandler.startCleaningBatch.mockResolvedValue({state:"PREPARING"});
    petitionHandler.getCleaningBatch.mockResolvedValue({state:"COMMITTED",message:"Cleaning completed"});
    petitionHandler.listExplorerFiles.mockResolvedValue([
      {
        name: "file1.csv",
        sizeBytes: 1024,
        createdAtMs: Date.now() - 50000,
        lastModifiedAtMs: Date.now() - 30000,
      },
      {
        name: "file2.xlsx",
        sizeBytes: 2048,
        createdAtMs: Date.now() - 100000,
        lastModifiedAtMs: Date.now() - 50000,
      },
    ]);
    petitionHandler.renameExplorerFile.mockResolvedValue({});
    petitionHandler.deleteExplorerFile.mockResolvedValue({});
    petitionHandler.startCleanExplorerFile.mockResolvedValue({
      status: 202,
      data: { jobId: "clean-job" },
    });
    petitionHandler.validateCleanExplorerFile.mockResolvedValue({
      ...validation,
      valid: true,
      inputRows: 2,
      outputRows: 2,
      outputColumns: 1,
    });
    petitionHandler.getCleanExplorerFileStatus.mockResolvedValue({
      state: "DONE",
      percent: 100,
    });
    petitionHandler.getCleanExplorerFileResult.mockResolvedValue({
      status: 200,
      data: { message: "Cleaned selected file" },
    });
    petitionHandler.getNormalizationStats.mockResolvedValue({
      sourceVersion: version,
      columns: { score: { present: true, min: 10, max: 90, validCount: 2, invalidCount: 0 } },
    });
    petitionHandler.processSelectedDatasets.mockResolvedValue({
      mode: "sync",
      results: [{ rows: 2 }],
    });
    petitionHandler.getProcessSelectedDatasetsStatus.mockResolvedValue({
      state: "DONE",
      percent: 100,
    });
    petitionHandler.getProcessSelectedDatasetsResult.mockResolvedValue([{ rows: 2 }]);
    petitionHandler.cancelProcessSelectedDatasetsJob.mockResolvedValue({});
    petitionHandler.extractDatasetElements.mockResolvedValue([]);
    petitionHandler.fetchElementFile.mockResolvedValue("patient_id,integer\nsex,F\n");
    petitionHandler.suggestMappings.mockResolvedValue({
      success: true,
      hierarchy: [],
    });
  });

  test("renders FileExplorer with nodes", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("loads files on mount", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(screen.queryByText("file1.csv")).toBeInTheDocument();
    });
  });

  test("calls listExplorerFiles even with empty nodes array", async () => {
    render(<FileExplorer nodes={[]} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledWith("clinical");
    });
  });

  test("calls listExplorerFiles with correct parameters", async () => {
    const nodes = [
      { nodeId: "node1", serviceUrl: "http://test1.com", name: "Node 1" },
      { nodeId: "node2", serviceUrl: "http://test2.com", name: "Node 2" },
    ];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledWith("clinical");
    });
  });

  test("handles API error gracefully", async () => {
    petitionHandler.listExplorerFiles.mockRejectedValue(new Error("API Error"));
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];

    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("does not load when isOpen is false", () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={false} />);

    expect(petitionHandler.listExplorerFiles).not.toHaveBeenCalled();
  });

  test("handles pre-selected files", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    const preSelectedFiles = { node1: ["file1.csv"] };

    render(
      <FileExplorer
        nodes={nodes}
        category="clinical"
        isOpen={true}
        preSelectedFiles={preSelectedFiles}
      />
    );

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("calls onFilesOpened when provided", async () => {
    const onFilesOpened = vi.fn();
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];

    render(
      <FileExplorer
        nodes={nodes}
        category="clinical"
        isOpen={true}
        onFilesOpened={onFilesOpened}
      />
    );

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("asks backend for related dataset suggestions from dataset elements", async () => {
    petitionHandler.listExplorerFiles.mockResolvedValue([
      {
        name: "first.csv",
        sizeBytes: 1024,
        createdAtMs: Date.now() - 50000,
        lastModifiedAtMs: Date.now() - 30000,
      },
      {
        name: "second.csv",
        sizeBytes: 2048,
        createdAtMs: Date.now() - 100000,
        lastModifiedAtMs: Date.now() - 50000,
      },
    ]);
    petitionHandler.extractDatasetElements.mockResolvedValue([
      {
        fileName: "first.csv",
        elements: [
          { column: "patient_id", values: ["integer", "min:1", "max:90"] },
          { column: "sex", values: ["F", "M"] },
        ],
      },
      {
        fileName: "second.csv",
        elements: [
          { column: "subject_id", values: ["integer", "min:1", "max:95"] },
          { column: "sex", values: ["F", "M"] },
        ],
      },
    ]);
    petitionHandler.suggestMappings.mockResolvedValue({
      success: true,
      hierarchy: [
        {
          demographics: {
            groups: [
              {
                values: [
                  {
                    mapping: [
                      { nodeId: "node1", fileName: "first.csv" },
                      { nodeId: "node1", fileName: "second.csv" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    render(<FileExplorer nodes={[node]} category="DATASETS" isOpen={true} />);

    const relatedButton = await screen.findByRole("button", { name: "Related datasets" });
    fireEvent.click(relatedButton);

    await waitFor(() => {
      expect(petitionHandler.extractDatasetElements).toHaveBeenCalledWith(["first.csv", "second.csv"]);
      expect(petitionHandler.suggestMappings).toHaveBeenCalledWith({
        elementFiles: expect.arrayContaining([
          expect.objectContaining({
            nodeId: "node1",
            fileName: "first.csv",
            column: "patient_id",
            values: ["integer", "min:1", "max:90"],
          }),
          expect.objectContaining({
            nodeId: "node1",
            fileName: "second.csv",
            column: "subject_id",
            values: ["integer", "min:1", "max:95"],
          }),
        ]),
      });
    });
  });

  test("renders without onClose prop", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("analyzes likely related datasets from dataset elements", async () => {
    petitionHandler.listExplorerFiles.mockResolvedValueOnce([
      {
        name: "alpha.csv",
        sizeBytes: 1024,
        createdAtMs: Date.now() - 50000,
        lastModifiedAtMs: Date.now() - 30000,
      },
      {
        name: "beta.csv",
        sizeBytes: 2048,
        createdAtMs: Date.now() - 100000,
        lastModifiedAtMs: Date.now() - 50000,
      },
    ]);
    petitionHandler.extractDatasetElements.mockResolvedValue([
      {
        fileName: "alpha.csv",
        elements: [
          { column: "patient_id", values: ["integer", "min:1", "max:90"] },
          { column: "sex", values: ["F"] },
        ],
      },
      {
        fileName: "beta.csv",
        elements: [
          { column: "patient_id", values: ["integer", "min:1", "max:91"] },
          { column: "sex", values: ["F"] },
        ],
      },
    ]);
    petitionHandler.suggestMappings.mockResolvedValue({
      success: true,
      hierarchy: [
        {
          demographics: {
            groups: [
              {
                values: [
                  {
                    mapping: [
                      {
                        nodeId: "node1",
                        fileName: "alpha.csv",
                        groupColumn: "patient_id",
                        groupKey: "node1::alpha.csv::patient_id",
                      },
                      {
                        nodeId: "node1",
                        fileName: "beta.csv",
                        groupColumn: "patient_id",
                        groupKey: "node1::beta.csv::patient_id",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
        {
          sex: {
            groups: [
              {
                values: [
                  {
                    mapping: [
                      {
                        nodeId: "node1",
                        fileName: "alpha.csv",
                        groupColumn: "sex",
                        groupKey: "node1::alpha.csv::sex",
                      },
                      {
                        nodeId: "node1",
                        fileName: "beta.csv",
                        groupColumn: "sex",
                        groupKey: "node1::beta.csv::sex",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    render(<FileExplorer nodes={[node]} category="DATASETS" isOpen={true} />);

    expect(await screen.findByText("alpha.csv")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Related datasets" }));

    await waitFor(() => {
      expect(petitionHandler.extractDatasetElements).toHaveBeenCalledWith(["alpha.csv", "beta.csv"]);
      expect(petitionHandler.suggestMappings).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.getAllByText("G1").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("2 datasets")).toBeInTheDocument();

    const legend = screen.getByRole("note", { name: "Related dataset groups" });
    expect(legend.parentElement).toHaveClass("contentShell");
    expect(legend.closest(".tableWrap")).toBeNull();
  });

  test("resolves dataset elements using the node element listing", async () => {
    petitionHandler.listExplorerFiles
      .mockResolvedValueOnce([
        {
          name: "My File!.csv",
          sizeBytes: 1024,
          createdAtMs: Date.now() - 50000,
          lastModifiedAtMs: Date.now() - 30000,
          nodeId: "node1",
        },
        {
          name: "peer.csv",
          sizeBytes: 2048,
          createdAtMs: Date.now() - 100000,
          lastModifiedAtMs: Date.now() - 50000,
          nodeId: "node1",
        },
      ])
      .mockResolvedValueOnce([
        "My_File__elements.csv",
        "peer_elements.csv",
      ]);

    petitionHandler.extractDatasetElements.mockRejectedValueOnce(new Error("extract unavailable"));
    petitionHandler.fetchElementFile
      .mockResolvedValueOnce("patient_id,integer\nsex,F\n")
      .mockResolvedValueOnce("patient_id,integer\nsex,F\n");
    petitionHandler.suggestMappings.mockResolvedValue({
      success: true,
      hierarchy: [
        {
          demographics: {
            groups: [
              {
                values: [
                  {
                    mapping: [
                      {
                        nodeId: "node1",
                        fileName: "My File!.csv",
                        groupColumn: "patient_id",
                        groupKey: "node1::My File!.csv::patient_id",
                      },
                      {
                        nodeId: "node1",
                        fileName: "peer.csv",
                        groupColumn: "patient_id",
                        groupKey: "node1::peer.csv::patient_id",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
        {
          sex: {
            groups: [
              {
                values: [
                  {
                    mapping: [
                      {
                        nodeId: "node1",
                        fileName: "My File!.csv",
                        groupColumn: "sex",
                        groupKey: "node1::My File!.csv::sex",
                      },
                      {
                        nodeId: "node1",
                        fileName: "peer.csv",
                        groupColumn: "sex",
                        groupKey: "node1::peer.csv::sex",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    render(<FileExplorer nodes={[node]} category="DATASETS" isOpen={true} />);

    expect(await screen.findByText("My File!.csv")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Related datasets" }));

    await waitFor(() => {
      expect(petitionHandler.fetchElementFile).toHaveBeenCalledWith("My_File__elements.csv");
      expect(petitionHandler.fetchElementFile).toHaveBeenCalledWith("peer_elements.csv");
    });
  });

  test("renders with onOpenFile callback", async () => {
    const onOpenFile = vi.fn();
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(
      <FileExplorer
        nodes={nodes}
        category="clinical"
        isOpen={true}
        onOpenFile={onOpenFile}
      />
    );

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("renders with onFilesSelected callback", async () => {
    const onFilesSelected = vi.fn();
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(
      <FileExplorer
        nodes={nodes}
        category="clinical"
        isOpen={true}
        onFilesSelected={onFilesSelected}
      />
    );

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("renders with autoProcess enabled", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} autoProcess={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("handles multiple file loading calls", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    const { rerender } = render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledTimes(1);
    });

    rerender(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);
    expect(petitionHandler.listExplorerFiles).toHaveBeenCalledTimes(1);
  });

  test("displays files after successful load", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(screen.queryByText("file1.csv")).toBeInTheDocument();
      expect(screen.queryByText("file2.xlsx")).toBeInTheDocument();
    });
  });

  test("handles nodes changing from empty to populated", async () => {
    const { rerender } = render(<FileExplorer nodes={[]} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledTimes(1);
    });

    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    rerender(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledTimes(2);
    });
  });

  test("handles category change", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    const { rerender } = render(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledWith("clinical");
    });

    rerender(<FileExplorer nodes={nodes} category="research" isOpen={true} />);

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalledWith("research");
    });
  });

  test("handles opening and closing", async () => {
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    const { rerender } = render(<FileExplorer nodes={nodes} category="clinical" isOpen={false} />);

    expect(petitionHandler.listExplorerFiles).not.toHaveBeenCalled();

    await act(async () => {
      rerender(<FileExplorer nodes={nodes} category="clinical" isOpen={true} />);
    });
    expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
  });

  test("renders with onClose callback", async () => {
    const onClose = vi.fn();
    const nodes = [{ nodeId: "node1", serviceUrl: "http://test.com", name: "Test Node" }];
    render(
      <FileExplorer
        nodes={nodes}
        category="clinical"
        isOpen={true}
        onClose={onClose}
      />
    );

    await waitFor(() => {
      expect(petitionHandler.listExplorerFiles).toHaveBeenCalled();
    });
  });

  test("passes a node-grouped selection to onFilesSelected", async () => {
    const onFilesSelected = vi.fn().mockResolvedValue(undefined);

    renderOpenExplorer({ onFilesSelected });
    await selectFile();
    fireEvent.click(screen.getByRole("button", { name: /^Open$/i }));

    await waitFor(() => {
      expect(onFilesSelected).toHaveBeenCalledWith({ node1: ["file1.csv"] });
    });
  });

  test("opens and polls same-named files at three explicit node destinations", async () => {
    const nodes = ['alpha','beta','gamma'].map(nodeId => ({nodeId, name:nodeId, serviceUrl:`https://${nodeId}.test`}));
    petitionHandler.listExplorerFiles.mockImplementation(async () => [{name:'patients.csv',sizeBytes:100,createdAtMs:1,lastModifiedAtMs:1}]);
    petitionHandler.processSelectedDatasets.mockResolvedValue({mode:'async',jobId:'job'});
    petitionHandler.getProcessSelectedDatasetsResult.mockImplementation(async (_,url) => [{fileName:'patients.csv',marker:url}]);
    const opened = vi.fn();
    render(<FileExplorer nodes={nodes} category="clinical" isOpen autoProcess
      preSelectedFiles={Object.fromEntries(nodes.map(node=>[node.nodeId,['patients.csv']]))} onFilesOpened={opened} />);
    await waitFor(()=>expect(opened).toHaveBeenCalled(), {timeout:5000});
    const results = opened.mock.calls[0][0];
    expect(results).toHaveLength(3);
    for (const node of nodes) {
      expect(petitionHandler.processSelectedDatasets).toHaveBeenCalledWith(['patients.csv'],node.serviceUrl);
      expect(petitionHandler.getProcessSelectedDatasetsStatus).toHaveBeenCalledWith('job',node.serviceUrl);
      expect(petitionHandler.getProcessSelectedDatasetsResult).toHaveBeenCalledWith('job',node.serviceUrl);
      expect(results.find(result=>result.nodeId===node.nodeId)).toMatchObject({fileName:'patients.csv',marker:node.serviceUrl});
    }
  });

  test("opens selected files through the synchronous discovery path", async () => {
    const onFilesOpened = vi.fn();

    renderOpenExplorer({ onFilesOpened });
    await selectFile();
    fireEvent.click(screen.getByRole("button", { name: /^Open$/i }));

    await waitFor(() => {
      expect(petitionHandler.processSelectedDatasets).toHaveBeenCalledWith(["file1.csv"], "http://test.com");
      expect(onFilesOpened).toHaveBeenCalledWith([
        expect.objectContaining({
          rows: 2,
          fileName: "file1.csv",
          nodeId: "node1",
          nodeName: "Test Node",
        }),
      ]);
    });
  });

  test("renames the selected file", async () => {
    renderOpenExplorer();

    await selectFile();
    fireEvent.click(screen.getByRole("button", { name: /Rename file/i }));
    fireEvent.change(screen.getByDisplayValue("file1.csv"), {
      target: { value: "renamed.csv" },
    });
    fireEvent.keyDown(screen.getByDisplayValue("renamed.csv"), { key: "Enter" });

    await waitFor(() => {
      expect(petitionHandler.renameExplorerFile).toHaveBeenCalledWith(
        "clinical",
        "file1.csv",
        "renamed.csv"
      );
    });
  });

  test("deletes the selected file after confirmation", async () => {
    renderOpenExplorer();

    await selectFile();
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete$/i }).at(-1));

    await waitFor(() => {
      expect(petitionHandler.deleteExplorerFile).toHaveBeenCalledWith("clinical", "file1.csv");
    });
  });

  test("keeps multi-selection mode readable and lets the user exit it from the footer", async () => {
    renderOpenExplorer({category:"DATASETS"});
    const row=(await screen.findByText("file1.csv")).closest('[role="button"]');
    fireEvent.mouseDown(row);
    await waitFor(()=>expect(screen.getByText("Selecting multiple files")).toBeInTheDocument());
    fireEvent.mouseUp(row);
    const second=(await screen.findByText("file2.xlsx")).closest('[role="button"]');
    fireEvent.mouseDown(second);
    fireEvent.mouseUp(second);
    fireEvent.click(second);
    expect(screen.getByRole("button",{name:"Rename file"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Delete"})).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Exit multi-select mode"}));
    expect(screen.queryByText("Selecting multiple files")).not.toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Open"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Rename file"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Delete"})).toBeDisabled();
    await selectFile("file2.xlsx");
    expect(screen.getByRole("button",{name:"Rename file"})).not.toBeDisabled();
  });

  test("runs cleaning for the selected dataset file", async () => {
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile();
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));
    fireEvent.click(screen.getAllByRole("switch")[0]);
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => {
      expect(petitionHandler.validateCleanExplorerFile).toHaveBeenCalledWith(
        "DATASETS",
        "file1.csv",
        expect.objectContaining({ removeDuplicates: true })
      );
      expectBatchOptions({removeDuplicates:true},1);
      expect(petitionHandler.getCleaningBatch).toHaveBeenCalled();
    });
    expect(
      petitionHandler.validateCleanExplorerFile.mock.invocationCallOrder[0]
    ).toBeLessThan(petitionHandler.startCleaningBatch.mock.invocationCallOrder[0]);
  });

  test("Escape outside multi-selection does not discard the current file selection", async () => {
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.keyDown(document,{key:"Escape"});
    expect(screen.getByRole("button",{name:"Rename file"})).not.toBeDisabled();
  });

  test("alternate column names require explicit node capability before starting a batch", async () => {
    petitionHandler.validateCleanExplorerFile.mockResolvedValue({...validation,rowFilterApplied:true,retainedCohortPolicyVersion:1});
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age at injury"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"18"}});
    fireEvent.click(screen.getByText("Other column names"));
    fireEvent.change(screen.getByLabelText("Other column names 1"),{target:{value:"AGEINJURY\nAge in years"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("does not support alternate filter column names")));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("missing-field removal cannot silently run on a node without support", async () => {
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByText("Remove rows with missing values"));
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("does not support missing-value row removal")));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("column removal requires node support before a batch can start", async () => {
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByText("Remove columns"));
    fireEvent.change(screen.getByLabelText("Columns to remove"),{target:{value:"NIHSS (/42)"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("does not support column removal")));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("aborts all selected files when the general cleaning preflight fails", async () => {
    petitionHandler.validateCleanExplorerFile
      .mockResolvedValueOnce({ ...validation, inputRows: 2, outputRows: 2, outputColumns: 1 })
      .mockRejectedValueOnce(new Error("Invalid CSV delimiter in file2.xlsx"));
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile("file1.csv");
    fireEvent.click((await screen.findByText("file2.xlsx")).closest('[role="button"]'), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));
    fireEvent.click(screen.getAllByRole("switch")[0]);
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => expect(petitionHandler.validateCleanExplorerFile).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Invalid CSV delimiter in file2.xlsx"));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("preflights typed row filters for every selected file before starting jobs", async () => {
    petitionHandler.validateCleanExplorerFile.mockResolvedValue({ ...validation,inputRows:7,outputRows:6,outputColumns:1,rowFilterApplied:true,retainedCohortPolicyVersion:1 });
    renderOpenExplorer({category:"DATASETS"});
    await selectFile("file1.csv");
    fireEvent.click((await screen.findByText("file2.xlsx")).closest('[role="button"]'),{ctrlKey:true});
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"17"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(petitionHandler.startCleaningBatch).toHaveBeenCalledTimes(1));
    expect(petitionHandler.validateCleanExplorerFile).toHaveBeenCalledTimes(2);
    expect(petitionHandler.validateCleanExplorerFile.mock.invocationCallOrder[1])
      .toBeLessThan(petitionHandler.startCleaningBatch.mock.invocationCallOrder[0]);
    expectBatchOptions({filterRows:true},2);
  });

  test("refuses an older node that silently ignores row filters", async () => {
    petitionHandler.validateCleanExplorerFile.mockResolvedValue({valid:true,inputRows:20,outputRows:19,outputColumns:1,rowFilterApplied:true});
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"17"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("does not support protected row filtering")));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("does not clean any selected file when another would retain a protected cohort", async () => {
    petitionHandler.validateCleanExplorerFile
      .mockResolvedValueOnce({...validation,inputRows:20,outputRows:19,outputColumns:1,rowFilterApplied:true,retainedCohortPolicyVersion:1})
      .mockRejectedValueOnce({response:{data:{message:"Cleaning would retain too few rows. Adjust the cleaning conditions."}}});
    renderOpenExplorer({category:"DATASETS"});
    await selectFile("file1.csv");
    fireEvent.click((await screen.findByText("file2.xlsx")).closest('[role="button"]'),{ctrlKey:true});
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"17"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith("Cleaning would retain too few rows. Adjust the cleaning conditions."));
    expect(petitionHandler.validateCleanExplorerFile).toHaveBeenCalledTimes(2);
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("uses shared normalization bounds across all selected dataset files", async () => {
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile("file1.csv");
    const secondFile = await screen.findByText("file2.xlsx");
    fireEvent.click(secondFile.closest('[role="button"]'), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));

    const normalizeRow = screen.getByText(/Normalize data.*min-max/i).closest('[role="switch"]');
    fireEvent.click(normalizeRow);
    const columnsInput = screen.getAllByPlaceholderText("colA,colB").find((input) => !input.disabled);
    fireEvent.change(columnsInput, { target: { value: "score" } });
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => expect(petitionHandler.getNormalizationStats).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(petitionHandler.startCleaningBatch).toHaveBeenCalledTimes(1));
    expectBatchOptions({
        normalizationScope: "selection",
        normalizationBounds: { score: { min: 10, max: 90 } },
      },2);
  });

  test("discovers all shared fully numeric columns before normalization", async () => {
    petitionHandler.getNormalizationStats
      .mockResolvedValueOnce({ sourceVersion:version, columns: {
        score: { present: true, min: 10, max: 50, validCount: 2, invalidCount: 0 },
        label: { present: true, min: null, max: null, validCount: 0, invalidCount: 2 },
      } })
      .mockResolvedValueOnce({ sourceVersion:version, columns: {
        score: { present: true, min: 30, max: 90, validCount: 2, invalidCount: 0 },
        label: { present: true, min: null, max: null, validCount: 0, invalidCount: 2 },
      } });
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile("file1.csv");
    fireEvent.click((await screen.findByText("file2.xlsx")).closest('[role="button"]'), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));
    fireEvent.click(screen.getByText(/Normalize data.*min-max/i).closest('[role="switch"]'));
    fireEvent.change(screen.getByText("Specified columns").closest("select"), {
      target: { value: "all_numeric" },
    });
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => expect(petitionHandler.startCleaningBatch).toHaveBeenCalledTimes(1));
    expect(petitionHandler.getNormalizationStats).toHaveBeenCalledWith(
      "DATASETS", expect.any(String), [], expect.objectContaining({ normalizationColumnMode: "all_numeric" })
    );
    expectBatchOptions({
        normalizeColumns: ["score"],
        normalizationColumnMode: "specified",
        normalizationBounds: { score: { min: 10, max: 90 } },
      },2);
  });

  test("reports non-numeric normalization values to the frontend before cleaning", async () => {
    petitionHandler.getNormalizationStats.mockResolvedValue({ columns: {
      score: { present: true, min: 10, max: 50, validCount: 2, invalidCount: 1 },
    } });
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile("file1.csv");
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));
    fireEvent.click(screen.getByText(/Normalize data.*min-max/i).closest('[role="switch"]'));
    fireEvent.change(screen.getAllByPlaceholderText("colA,colB").find((input) => !input.disabled), {
      target: { value: "score" },
    });
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/score.*1 non-numeric value/i)
    ));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("aborts the entire per-file normalization run during preflight", async () => {
    petitionHandler.getNormalizationStats
      .mockResolvedValueOnce({ columns: {
        score: { present: true, min: 10, max: 50, validCount: 2, invalidCount: 0 },
      } })
      .mockResolvedValueOnce({ columns: {
        score: { present: true, min: 30, max: 90, validCount: 2, invalidCount: 1 },
      } });
    renderOpenExplorer({ category: "DATASETS" });

    await selectFile("file1.csv");
    fireEvent.click((await screen.findByText("file2.xlsx")).closest('[role="button"]'), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /Data cleaning/i }));
    fireEvent.click(screen.getByText(/Normalize data.*min-max/i).closest('[role="switch"]'));
    fireEvent.change(screen.getAllByPlaceholderText("colA,colB").find((input) => !input.disabled), {
      target: { value: "score" },
    });
    fireEvent.change(screen.getByText(/Each file independently/i).closest("select"), {
      target: { value: "per_file" },
    });
    fireEvent.click(screen.getByTitle(/apply cleaning/i));

    await waitFor(() => expect(petitionHandler.getNormalizationStats).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/entire cleaning run was stopped before any file was changed/i)
    ));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("resumes a pending batch without sending another cleaning command", async () => {
    sessionStorage.setItem("mediata.pendingCleaningBatch","saved-id");
    renderOpenExplorer({category:"DATASETS"});
    await waitFor(()=>expect(petitionHandler.getCleaningBatch).toHaveBeenCalledWith("saved-id"));
    await waitFor(()=>expect(toast.success).toHaveBeenCalledWith("Cleaning completed"));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("mediata.pendingCleaningBatch")).toBeNull();
  });

  test("only reports rollback after the coordinator confirms all participants", async () => {
    sessionStorage.setItem("mediata.pendingCleaningBatch","saved-id");
    petitionHandler.getCleaningBatch
      .mockResolvedValueOnce({state:"ABORT_DECIDED",message:"Still rolling back"})
      .mockResolvedValue({state:"ROLLED_BACK",message:"All participants acknowledged rollback."});
    renderOpenExplorer({category:"DATASETS"});
    await waitFor(()=>expect(petitionHandler.getCleaningBatch).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("mediata.pendingCleaningBatch")).toBe("saved-id");
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith("All participants acknowledged rollback."),{timeout:3000});
    expect(sessionStorage.getItem("mediata.pendingCleaningBatch")).toBeNull();
  });

  test("a lost status reply keeps the durable batch id for reopening", async () => {
    sessionStorage.setItem("mediata.pendingCleaningBatch","saved-id");
    petitionHandler.getCleaningBatch.mockRejectedValue(new Error("Offline"));
    renderOpenExplorer({category:"DATASETS"});
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith("Offline"));
    expect(sessionStorage.getItem("mediata.pendingCleaningBatch")).toBe("saved-id");
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });

  test("changed normalization sources cannot start a batch", async () => {
    petitionHandler.getNormalizationStats.mockResolvedValue({sourceVersion:"b".repeat(64),columns:{score:{present:true,min:1,max:10,validCount:12,invalidCount:0}}});
    renderOpenExplorer({category:"DATASETS"});
    await selectFile();
    fireEvent.click(screen.getByRole("button",{name:/Data cleaning/i}));
    fireEvent.click(screen.getByText(/Normalize data.*min-max/i).closest('[role="switch"]'));
    fireEvent.change(screen.getAllByPlaceholderText("colA,colB").find(input=>!input.disabled),{target:{value:"score"}});
    fireEvent.click(screen.getByTitle(/apply cleaning/i));
    await waitFor(()=>expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("changed while normalization")));
    expect(petitionHandler.startCleaningBatch).not.toHaveBeenCalled();
  });
});

describe("FileExplorer sub-components", () => {
  describe("<FileTypeIcon />", () => {
    it("renders CSV icon for .csv files", () => {
      render(<FileTypeIcon name="test.csv" />);
      expect(screen.getByTitle("CSV")).toBeInTheDocument();
    });

    it("renders XLSX icon for .xlsx files", () => {
      render(<FileTypeIcon name="test.xlsx" />);
      expect(screen.getByTitle("XLSX")).toBeInTheDocument();
    });

    it("renders XLSX icon for .xls files", () => {
      render(<FileTypeIcon name="test.xls" />);
      expect(screen.getByTitle("XLSX")).toBeInTheDocument();
    });

    it("handles files without extensions", () => {
      render(<FileTypeIcon name="noextension" />);
      expect(screen.getByTitle("File")).toBeInTheDocument();
    });
  });

  describe("<Toolbar />", () => {
    const defaultProps = {
      toolbarDisabled: false,
      doOpenSelected: vi.fn(),
      hasSelection: true,
      onOpenFile: vi.fn(),
      renamingName: null,
      selectedCount: 1,
      startRename: vi.fn(),
      openCleanPanel: vi.fn(),
      requestDelete: vi.fn(),
      busy: false,
      load: vi.fn(),
      onClose: vi.fn(),
      category: "DATASETS",
    };

    it("renders all toolbar buttons", () => {
      render(<FileToolbar {...defaultProps} />);
      expect(screen.getByRole("button", { name: /^Open$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Rename file/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Data cleaning/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Delete$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Refresh/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Close$/i })).toBeInTheDocument();
    });

    it("disables Open button when no selection", () => {
      render(<FileToolbar {...defaultProps} hasSelection={false} />);
      expect(screen.getByRole("button", { name: /^Open$/i })).toBeDisabled();
    });

    it("disables Rename button when selection count is not 1", () => {
      render(<FileToolbar {...defaultProps} selectedCount={2} />);
      expect(screen.getByRole("button", { name: /Rename file/i })).toBeDisabled();
    });

    it("does not show close button when onClose is not provided", () => {
      render(<FileToolbar {...defaultProps} onClose={null} />);
      expect(screen.queryByRole("button", { name: /^Close$/i })).not.toBeInTheDocument();
    });

    it("calls load when refresh button is clicked", () => {
      const load = vi.fn();
      render(<FileToolbar {...defaultProps} load={load} />);
      fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
      expect(load).toHaveBeenCalled();
    });
  });

  describe("<DeleteConfirmation />", () => {
    it("renders when show is true", () => {
      render(
        <DeleteConfirmation
          show={true}
          selectedCount={1}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
          busy={false}
        />
      );
      expect(screen.getByText(/Delete 1 file?/i)).toBeInTheDocument();
    });

    it("does not render when show is false", () => {
      render(
        <DeleteConfirmation
          show={false}
          selectedCount={1}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
          busy={false}
        />
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("pluralizes file count correctly", () => {
      render(
        <DeleteConfirmation
          show={true}
          selectedCount={3}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
          busy={false}
        />
      );
      expect(screen.getByText(/Delete 3 files?/i)).toBeInTheDocument();
    });

    it("calls onConfirm when Delete button is clicked", () => {
      const onConfirm = vi.fn();
      render(
        <DeleteConfirmation
          show={true}
          selectedCount={1}
          onCancel={vi.fn()}
          onConfirm={onConfirm}
          busy={false}
        />
      );
      const deleteButtons = screen.getAllByRole("button", { name: /^Delete$/i });
      fireEvent.click(deleteButtons[deleteButtons.length - 1]);
      expect(onConfirm).toHaveBeenCalled();
    });

    it("calls onCancel when Cancel button is clicked", () => {
      const onCancel = vi.fn();
      render(
        <DeleteConfirmation
          show={true}
          selectedCount={1}
          onCancel={onCancel}
          onConfirm={vi.fn()}
          busy={false}
        />
      );
      fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
      expect(onCancel).toHaveBeenCalled();
    });
  });

  describe("<CleanPanel />", () => {
    const defaultProps = {
      show: true,
      onClose: vi.fn(),
      busy: false,
      selectedCount: 2,
      onApply: vi.fn(),
    };

    it("renders when show is true", () => {
      render(<CleanPanel {...defaultProps} />);
      expect(screen.getByText(/Data cleaning/i)).toBeInTheDocument();
    });

    it("does not render when show is false", () => {
      const { container } = render(<CleanPanel {...defaultProps} show={false} />);
      expect(container.firstChild).toBeNull();
    });

    it("renders all cleaning options", () => {
      render(<CleanPanel {...defaultProps} />);
      expect(screen.getByText(/Remove duplicates/i)).toBeInTheDocument();
      expect(screen.getByText(/Remove empty rows/i)).toBeInTheDocument();
      expect(screen.getByText(/Standardize dates/i)).toBeInTheDocument();
      expect(screen.getByText(/Standardize numeric fields/i)).toBeInTheDocument();
    });

    it("calls onApply when Apply button is clicked with at least one option enabled", () => {
      const onApply = vi.fn();
      render(<CleanPanel {...defaultProps} onApply={onApply} />);

      const switches = screen.getAllByRole("switch");
      fireEvent.click(switches[0]);

      const applyButton = screen.getByTitle(/apply cleaning/i);
      fireEvent.click(applyButton);
      expect(onApply).toHaveBeenCalled();
    });

    it("disables Apply button when no files are selected", () => {
      render(<CleanPanel {...defaultProps} selectedCount={0} />);
      const applyButton = screen.getByTitle(/apply cleaning/i);
      expect(applyButton).toBeDisabled();
    });
  });

  describe("<FileTable />", () => {
    const mockFiles = [
      {
        name: "file1.csv",
        sizeBytes: 1024,
        createdAtMs: 1700000000000,
        lastModifiedAtMs: 1700000000000,
      },
      {
        name: "file2.xlsx",
        sizeBytes: 2048,
        createdAtMs: 1700000000000,
        lastModifiedAtMs: 1700000000000,
      },
    ];

    const defaultProps = {
      sorted: mockFiles,
      selected: new Set(),
      busy: false,
      onRowMouseDown: vi.fn(),
      onRowMouseUp: vi.fn(),
      onRowMouseLeave: vi.fn(),
      longPressFired: { current: false },
      onRowClick: vi.fn(),
      onRowDoubleClick: vi.fn(),
      renamingName: null,
      renameInputRef: { current: null },
      renameDraft: "",
      setRenameDraft: vi.fn(),
      commitRename: vi.fn(),
      cancelRename: vi.fn(),
      formatBytes: (bytes) => `${bytes} B`,
      formatDateTime: (ms) => new Date(ms).toLocaleString(),
      isNew: () => false,
    };

    it("renders table with all files", () => {
      render(<FileTable {...defaultProps} />);
      expect(screen.getByText("file1.csv")).toBeInTheDocument();
      expect(screen.getByText("file2.xlsx")).toBeInTheDocument();
    });

    it("renders header row", () => {
      render(<FileTable {...defaultProps} />);
      expect(screen.getByText("Name")).toBeInTheDocument();
      expect(screen.getByText("Size")).toBeInTheDocument();
      expect(screen.getByText("Created")).toBeInTheDocument();
      expect(screen.getByText("Modified")).toBeInTheDocument();
    });

    it("highlights selected file", () => {
      const selected = new Set(["file1.csv"]);
      render(<FileTable {...defaultProps} selected={selected} />);
      expect(screen.getByText("file1.csv")).toBeInTheDocument();
    });

    it("shows rename input when file is being renamed", () => {
      render(
        <FileTable
          {...defaultProps}
          renamingKey="default::file1.csv"
          renameDraft="newname.csv"
        />
      );
      expect(screen.getByDisplayValue("newname.csv")).toBeInTheDocument();
    });

    it("calls onRowDoubleClick when row is double-clicked", () => {
      const onRowDoubleClick = vi.fn();
      render(<FileTable {...defaultProps} onRowDoubleClick={onRowDoubleClick} />);
      const rows = screen.getAllByRole("button");
      fireEvent.doubleClick(rows[0]);
      expect(onRowDoubleClick).toHaveBeenCalledWith("default::file1.csv");
    });

    it("shows new file marker for new files", () => {
      const isNew = (f) => f.name === "file1.csv";
      render(<FileTable {...defaultProps} isNew={isNew} />);
      expect(screen.getByText("*")).toBeInTheDocument();
    });

    it("calls commitRename when Enter is pressed in rename input", () => {
      const commitRename = vi.fn();
      render(
        <FileTable
          {...defaultProps}
          renamingKey="default::file1.csv"
          renameDraft=""
          commitRename={commitRename}
        />
      );
      const input = screen.getByDisplayValue("");
      fireEvent.keyDown(input, { key: "Enter" });
      expect(commitRename).toHaveBeenCalled();
    });

    it("calls cancelRename when Escape is pressed in rename input", () => {
      const cancelRename = vi.fn();
      render(
        <FileTable
          {...defaultProps}
          renamingKey="default::file1.csv"
          renameDraft=""
          cancelRename={cancelRename}
        />
      );
      const input = screen.getByDisplayValue("");
      fireEvent.keyDown(input, { key: "Escape" });
      expect(cancelRename).toHaveBeenCalled();
    });
  });

  describe("Utility Functions", () => {
    it("handles formatBytes correctly", () => {
      const { formatBytes } = require("./fileUtils");
      expect(formatBytes(0)).toBe("0 B");
      expect(formatBytes(1023)).toBe("1023 B");
      expect(formatBytes(1024)).toContain("KB");
      expect(formatBytes(1048576)).toContain("MB");
      expect(formatBytes(1073741824)).toContain("GB");
      expect(formatBytes(-1)).toBe("—");
      expect(formatBytes("invalid")).toBe("—");
      expect(formatBytes(null)).toBe("0 B");
      expect(formatBytes(undefined)).toBe("—");
      expect(formatBytes(Infinity)).toBe("—");
      expect(formatBytes(1536)).toBe("1.50 KB");
      expect(formatBytes(10240)).toBe("10.0 KB");
      expect(formatBytes(102400)).toBe("100 KB");
    });

    it("handles formatDateTime correctly", () => {
      const { formatDateTime } = require("./fileUtils");
      expect(formatDateTime(0)).toBe("—");
      expect(formatDateTime(-1)).toBe("—");
      expect(formatDateTime(null)).toBe("—");
      expect(formatDateTime(undefined)).toBe("—");
      const validTime = Date.now();
      expect(formatDateTime(validTime)).not.toBe("—");
      expect(formatDateTime(validTime)).toContain("/");
      expect(formatDateTime(1609459200000)).not.toBe("—");
    });

    it("handles isFileNew correctly", () => {
      const { isFileNew } = require("./fileUtils");
      const newFile = { createdAtMs: Date.now() - 30000 };
      const oldFile = { createdAtMs: Date.now() - 120000 };
      const noTimeFile = {};

      expect(isFileNew(newFile, 60000)).toBe(true);
      expect(isFileNew(oldFile, 60000)).toBe(false);
      expect(isFileNew(noTimeFile, 60000)).toBe(false);
      expect(isFileNew({ createdAtMs: 0 }, 60000)).toBe(false);
      expect(isFileNew({ createdAtMs: null }, 60000)).toBe(false);
      expect(isFileNew(newFile, 20000)).toBe(false);
      expect(isFileNew(newFile, 40000)).toBe(true);
    });

    it("handles getFileExtension correctly", () => {
      const { getFileExtension } = require("./fileUtils");
      expect(getFileExtension("test.csv")).toBe("csv");
      expect(getFileExtension("test.CSV")).toBe("csv");
      expect(getFileExtension("test.XLSX")).toBe("xlsx");
      expect(getFileExtension("test.xlsx")).toBe("xlsx");
      expect(getFileExtension("noext")).toBe("");
      expect(getFileExtension("file.tar.gz")).toBe("gz");
      expect(getFileExtension("")).toBe("");
      expect(getFileExtension(null)).toBe("");
      expect(getFileExtension(undefined)).toBe("");
      expect(getFileExtension(".hidden")).toBe("hidden");
      expect(getFileExtension("file.PDF")).toBe("pdf");
      expect(getFileExtension("archive.ZIP")).toBe("zip");
    });
  });

  describe("Additional FileTypeIcon tests", () => {
    it("renders JSON icon for .json files", () => {
      render(<FileTypeIcon name="data.json" />);
      expect(screen.getByTitle("JSON")).toBeInTheDocument();
    });

    it("renders TXT icon for .txt files", () => {
      render(<FileTypeIcon name="readme.txt" />);
      expect(screen.getByTitle("TXT")).toBeInTheDocument();
    });

    it("renders XML icon for .xml files", () => {
      render(<FileTypeIcon name="config.xml" />);
      expect(screen.getByTitle("File")).toBeInTheDocument();
    });

    it("renders ZIP icon for .zip files", () => {
      render(<FileTypeIcon name="archive.zip" />);
      expect(screen.getByTitle("File")).toBeInTheDocument();
    });

    it("renders PDF icon for .pdf files", () => {
      render(<FileTypeIcon name="document.pdf" />);
      expect(screen.getByTitle("File")).toBeInTheDocument();
    });

    it("handles uppercase extensions", () => {
      render(<FileTypeIcon name="TEST.CSV" />);
      expect(screen.getByTitle("CSV")).toBeInTheDocument();
    });

    it("handles mixed case extensions", () => {
      render(<FileTypeIcon name="file.CsV" />);
      expect(screen.getByTitle("CSV")).toBeInTheDocument();
    });

    it("renders default icon for unknown extensions", () => {
      render(<FileTypeIcon name="file.unknown" />);
      expect(screen.getByTitle("File")).toBeInTheDocument();
    });
  });
});
