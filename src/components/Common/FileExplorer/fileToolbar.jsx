import React, { useLayoutEffect, useRef, useState } from "react";
import IconButton from "@mui/material/IconButton";
import RefreshIcon from "@mui/icons-material/Refresh";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutline";
import CleaningServicesOutlinedIcon from "@mui/icons-material/CleaningServicesOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import HubOutlinedIcon from "@mui/icons-material/HubOutlined";
import CloseIcon from "@mui/icons-material/Close";
import FileExplorerStyles from "./fileExplorer.module.css";

function FileToolbar({
  toolbarDisabled,
  doOpenSelected,
  hasSelection,
  onOpenFile,
  onFilesSelected,
  onFilesOpened,
  renamingName,
  selectedCount,
  startRename,
  openCleanPanel,
  requestDelete,
  multiMode,
  onExitMultiMode,
  onSelectionInlineChange,
  busy,
  load,
  onClose,
  onBack,
  category,
  canShowRelated = false,
  relatedMode = false,
  relatedBusy = false,
  onToggleRelated,
}) {
  const toolbarRef = useRef(null);
  const selectionRef = useRef(null);
  const selectionInlineRef = useRef(null);
  const [layout, setLayout] = useState({ compact: [], inline: true });
  const hasBack = Boolean(onBack);
  const hasClose = Boolean(onClose);
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const measure = () => {
      if (!toolbar.clientWidth) return;
      const style = getComputedStyle(toolbar);
      const size = parseFloat(style.getPropertyValue("--toolbar-control-size")) || 34;
      const padding = parseFloat(style.getPropertyValue("--toolbar-button-padding")) || 12;
      const actions = [...toolbar.querySelectorAll("button[data-toolbar-action]")];
      const groups = [...toolbar.children];
      // Reserve the complete selection message before spending the remaining width on labels.
      let minimum = parseFloat(style.columnGap) || 0;
      for (const group of groups) {
        const buttons = [...group.querySelectorAll("button")].filter(button => button !== selectionRef.current);
        minimum += Math.max(0, buttons.length - 1) * (parseFloat(getComputedStyle(group).columnGap) || 0);
        minimum += buttons.reduce((width, button) => width + (button.hasAttribute("data-toolbar-action") ? size : button.getBoundingClientRect().width), 0);
      }
      const available = toolbar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const selectionWidth = selectionRef.current?.getBoundingClientRect().width || 0;
      const selectionGap = parseFloat(getComputedStyle(groups[0]).columnGap) || 0;
      const inline = !multiMode || minimum + selectionWidth + selectionGap <= available;
      let remaining = available - minimum - (multiMode && inline ? selectionWidth + selectionGap : 0);
      const compact = [];
      const iconsOnly = style.getPropertyValue("--toolbar-labels-allowed").trim() === "0";
      for (const button of actions) {
        const icon = button.querySelector(`.${FileExplorerStyles.tbBtnIcon}`);
        const label = button.querySelector(`.${FileExplorerStyles.tbBtnText}`);
        const content = button.querySelector(`.${FileExplorerStyles.tbBtnContent}`);
        const extra = Math.max(0, icon.getBoundingClientRect().width + label.getBoundingClientRect().width
          + (parseFloat(getComputedStyle(content).columnGap) || 0) + padding * 2 + 2 - size);
        if (!iconsOnly && extra <= remaining) remaining -= extra;
        else compact.push(button.getAttribute("data-toolbar-action"));
      }
      setLayout(previous => previous.inline === inline && previous.compact.join() === compact.join() ? previous : { compact, inline });
      if (selectionInlineRef.current !== inline) {
        selectionInlineRef.current = inline;
        onSelectionInlineChange?.(inline);
      }
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(toolbar);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => { observer?.disconnect(); document.fonts?.removeEventListener("loadingdone", measure); };
  }, [multiMode, category, canShowRelated, relatedBusy, hasBack, hasClose, onSelectionInlineChange]);
  const actionProps = action => ({ "data-toolbar-action": action, "data-compact": layout.compact.includes(action) });
  const hasOpenHandler = Boolean(onOpenFile || onFilesSelected || onFilesOpened);
  const renderButtonContent = (IconComponent, label) => (
    <span className={FileExplorerStyles.tbBtnContent}>
      <IconComponent className={FileExplorerStyles.tbBtnIcon} fontSize="small" aria-hidden="true" />
      <span className={FileExplorerStyles.tbBtnText}>{label}</span>
    </span>
  );

  return (
    <div ref={toolbarRef} className={FileExplorerStyles.toolbar}>
      <div className={`${FileExplorerStyles.toolbarGroup} ${FileExplorerStyles.toolbarGroupPrimary}`}>
        {onBack ? (
          <IconButton
            className={FileExplorerStyles.backIconBtn}
            onClick={onBack}
            disabled={busy || toolbarDisabled}
            aria-label="Back to nodes"
            title="Back to nodes"
            size="small"
          >
            <ArrowBackIcon fontSize="small" />
          </IconButton>
        ) : null}

        <button
          {...actionProps("open")}
          className={FileExplorerStyles.tbBtn}
          onClick={doOpenSelected}
          disabled={toolbarDisabled || !hasSelection || !hasOpenHandler || !!renamingName}
          aria-label="Open"
          title="Open (Enter / double-click)"
        >
          {renderButtonContent(OpenInNewIcon, "Open")}
        </button>

        <button
          {...actionProps("rename")}
          className={FileExplorerStyles.tbBtn}
          onClick={startRename}
          disabled={toolbarDisabled || selectedCount !== 1}
          aria-label="Rename file"
          title="Rename file (F2)"
        >
          {renderButtonContent(DriveFileRenameOutlineIcon, "Rename file")}
        </button>
        {category === "DATASETS" ? (
          <button
            {...actionProps("clean")}
            className={FileExplorerStyles.tbBtn}
            onClick={openCleanPanel}
            disabled={toolbarDisabled || !hasSelection}
            aria-label="Data cleaning"
            title="Data cleaning"
          >
            {renderButtonContent(CleaningServicesOutlinedIcon, "Data cleaning")}
          </button>
        ) : null}
        <button
          {...actionProps("delete")}
          className={`${FileExplorerStyles.tbBtn} ${FileExplorerStyles.tbDanger}`}
          onClick={requestDelete}
          disabled={toolbarDisabled || !hasSelection}
          aria-label="Delete"
          title="Delete (Del)"
        >
          {renderButtonContent(DeleteOutlineIcon, "Delete")}
        </button>

        {multiMode ? <button
          ref={selectionRef}
          className={FileExplorerStyles.selectionInline}
          data-measure-only={!multiMode || !layout.inline}
          aria-hidden={!multiMode || !layout.inline}
          tabIndex={!multiMode || !layout.inline ? -1 : 0}
          type="button"
          onClick={onExitMultiMode}
          disabled={busy || !multiMode}
          title="Exit multi-select mode"
          aria-label="Exit multi-select mode"
        >
          <span>Selecting multiple files</span>
          <CloseIcon fontSize="small" aria-hidden="true" />
        </button> : null}
      </div>

      <div className={`${FileExplorerStyles.toolbarGroup} ${FileExplorerStyles.toolbarGroupSecondary}`}>
        {canShowRelated ? (
          <button
            {...actionProps("related")}
            className={`${FileExplorerStyles.tbBtn} ${relatedMode ? FileExplorerStyles.tbBtnActive : ""}`}
            onClick={onToggleRelated}
            disabled={toolbarDisabled || relatedBusy}
            aria-label="Related datasets"
            title="Group files that likely describe the same information"
          >
            {renderButtonContent(HubOutlinedIcon, relatedBusy ? "Checking..." : "Related datasets")}
          </button>
        ) : null}

        <IconButton
          className={FileExplorerStyles.refreshIconBtn}
          onClick={load}
          disabled={toolbarDisabled}
          aria-label="Refresh"
          title="Refresh"
          size="small"
        >
          <RefreshIcon fontSize="small" />
        </IconButton>

        {onClose ? (
          <button
            {...actionProps("close")}
            className={FileExplorerStyles.tbBtn}
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            title="Close"
          >
            {renderButtonContent(CloseIcon, "Close")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default React.memo(FileToolbar);
