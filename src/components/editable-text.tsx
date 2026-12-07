"use client";

import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  value: string;
  label: string;
  save: (value: string) => void | Promise<unknown>;
  /** Start in edit mode (a row that was just added). */
  autoEdit?: boolean;
  /** When false, clicking the label does not start editing (the click goes to the parent). */
  editOnClick?: boolean;
  placeholder?: string;
  allowEmpty?: boolean;
  className?: string;
};

/** A label that turns into an input when clicked. Enter or blur saves, Escape cancels. */
export function EditableText({ id, value, label, save, autoEdit = false, editOnClick = true, placeholder, allowEmpty = false, className }: Props) {
  const [editing, setEditing] = useState(autoEdit);
  const [text, setText] = useState(value);
  const cancelled = useRef(false);

  function commit() {
    setEditing(false);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const next = text.trim();
    if ((next || allowEmpty) && next !== value) save(next);
    else setText(value);
  }

  if (!editing)
    return (
      <button
        id={id}
        type="button"
        aria-label={label}
        onClick={() => {
          if (!editOnClick) return;
          setText(value);
          setEditing(true);
        }}
        className={cn("rounded-md px-1 text-left font-medium", editOnClick && "hover:bg-accent", className)}
      >
        {value || <span className="font-normal text-muted-foreground">{placeholder}</span>}
      </button>
    );

  return (
    <Input
      id={id}
      autoFocus
      aria-label={label}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      placeholder={placeholder}
      className={cn("h-7 w-56", className)}
    />
  );
}
