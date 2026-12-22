"use client";

import {
  useEffect,
  useId,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  description?: string;
  dismissible?: boolean;
  dismissNotice?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function Sheet({
  open,
  onClose,
  title,
  eyebrow,
  description,
  dismissible = true,
  dismissNotice,
  children,
  footer,
  className,
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOnBackdropRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const noticeId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const describedBy =
    [description ? descriptionId : null, dismissNotice ? noticeId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const handleBackdropPointerDown = (
    event: ReactPointerEvent<HTMLDialogElement>,
  ) => {
    pressedOnBackdropRef.current = event.target === event.currentTarget;
  };

  const handleBackdropPointerUp = (
    event: ReactPointerEvent<HTMLDialogElement>,
  ) => {
    const shouldClose =
      pressedOnBackdropRef.current && event.target === event.currentTarget;
    pressedOnBackdropRef.current = false;
    if (dismissible && shouldClose) {
      event.currentTarget.close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="sheet-dialog"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(event) => {
        if (!dismissible) event.preventDefault();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onPointerDown={handleBackdropPointerDown}
      onPointerUp={handleBackdropPointerUp}
    >
      <div className={cn("sheet-panel", className)}>
        <header className="sheet-header">
          <div className="sheet-heading">
            {eyebrow && <p className="sheet-eyebrow">{eyebrow}</p>}
            <h1 id={titleId} className="sheet-title">
              {title}
            </h1>
            {description && (
              <p id={descriptionId} className="sheet-description">
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              className="icon-btn sheet-close"
              aria-label="Close"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </header>

        {!dismissible && dismissNotice && (
          <p id={noticeId} className="sheet-notice" role="status">
            {dismissNotice}
          </p>
        )}

        <div className="sheet-body">{children}</div>

        {footer && <footer className="sheet-footer">{footer}</footer>}
      </div>
    </dialog>
  );
}
