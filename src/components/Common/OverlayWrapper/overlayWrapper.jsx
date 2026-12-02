import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CSSTransition } from "react-transition-group";
import OverlayWrapperStyles from "./overlayWrapper.module.css";

// Modal overlay wrapper used through the app
function OverlayWrapper({ isOpen, children, closeModal, maxWidth, modalClassName = "", transitionTimeout = { enter: 150, exit: 0 } }) {

  const modalRef = useRef(null);
  const [mouseDownOnBackdrop, setMouseDownOnBackdrop] = useState(false);

  useEffect(() => {
    if (isOpen) modalRef.current?.focus();
  }, [isOpen]);

  const handleBackdropMouseDown = (e) => {
    if (e.target === e.currentTarget) setMouseDownOnBackdrop(true);
  };

  const handleBackdropMouseUp = (e) => {
    if (mouseDownOnBackdrop && e.target === e.currentTarget) closeModal();
    setMouseDownOnBackdrop(false);
  };
  const overlay = document.getElementById("overlay");
  if (!overlay && !isOpen) return null;
  
  return createPortal(
    <CSSTransition
      in={isOpen}
      timeout={transitionTimeout}
      classNames={{
        enter: OverlayWrapperStyles.fadeEnter,
        enterActive: OverlayWrapperStyles.fadeEnterActive,
        exit: OverlayWrapperStyles.fadeExit,
        exitActive: OverlayWrapperStyles.fadeExitActive,
      }}
      nodeRef={modalRef}
      unmountOnExit
    >
      <div className={OverlayWrapperStyles.darkBG}
        onMouseDown={handleBackdropMouseDown}
        onMouseUp={handleBackdropMouseUp}
        ref={modalRef}>
        <div className={`${OverlayWrapperStyles.modal} ${modalClassName}`.trim()}
          style={{ maxWidth }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}>
          {children}
        </div>
      </div>

    </CSSTransition>,
    overlay
  );
}

export default OverlayWrapper;
