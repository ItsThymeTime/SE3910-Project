import { useEffect, useId, useRef } from 'react';
import './Modal.css';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Shared pop-up shell: dims the page and shows a centred box.
 * Closes (calls onClose) with the × button, the Esc key, or a click on the dimmed area outside the box.
 * Focus moves into the box when it opens (to an element marked data-autofocus, if any) and returns
 * to where it was when it closes.
 */
function Modal({ title, onClose, children }) {
  const titleId = useId();
  const boxRef = useRef(null);
  const pressStartedOnBackdrop = useRef(false);

  // Keep the latest onClose without re-running the effects below.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    // A field marked data-autofocus wins (e.g. the amount input); otherwise the first focusable element.
    const box = boxRef.current;
    (box?.querySelector('[data-autofocus]') ?? box?.querySelector(FOCUSABLE))?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  // Close only when both the press and the release happen on the backdrop, so selecting text
  // inside the box and releasing outside it doesn't close the pop-up.
  function handleBackdropMouseDown(event) {
    pressStartedOnBackdrop.current = event.target === event.currentTarget;
  }

  function handleBackdropClick(event) {
    if (pressStartedOnBackdrop.current && event.target === event.currentTarget) {
      onClose();
    }
    pressStartedOnBackdrop.current = false;
  }

  return (
    <div
      className="modal-backdrop"
      data-testid="modal-backdrop"
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={boxRef}>
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="modal-x" aria-label="Close dialog" onClick={onClose}>
            &times;
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default Modal;
