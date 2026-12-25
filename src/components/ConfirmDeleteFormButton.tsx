"use client";

import { useRef, useState } from "react";
import { ConfirmModal } from "@/components/ConfirmModal";

export function ConfirmDeleteFormButton({
  action,
  hiddenFields = {},
  title,
  description,
  confirmLabel = "Yes, Delete",
  buttonLabel,
  buttonTitle,
  className,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  hiddenFields?: Record<string, string>;
  title: string;
  description: string;
  confirmLabel?: string;
  buttonLabel?: string;
  buttonTitle?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  return (
    <>
      <form ref={formRef} action={action} className="inline-flex">
        {Object.entries(hiddenFields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button
          type="button"
          title={buttonTitle}
          onClick={() => setOpen(true)}
          className={className}
        >
          {children || buttonLabel || "Delete"}
        </button>
      </form>

      <ConfirmModal
        open={open}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        variant="danger"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
    </>
  );
}
