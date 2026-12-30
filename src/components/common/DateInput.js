"use client";

import React, { useRef, useState } from "react";
import { formatDateDDMMYYYY } from "@/utils/dateFormat";

/**
 * DateInput: Drop-in replacement for <input type="date"> that always displays DD/MM/YYYY
 * while keeping value/onChange in standard YYYY-MM-DD format.
 */
export default function DateInput({
  value = "",
  onChange,
  min,
  max,
  className = "form-control",
  placeholder = "DD/MM/YYYY",
  required = false,
  disabled = false,
  id,
  name,
  style,
  title,
  onClick,
}) {
  const nativePickerRef = useRef(null);
  const [draft, setDraft] = useState(null);

  const displayValue = draft !== null ? draft : formatDateDDMMYYYY(value, "");

  const emitChange = (nextIsoValue) => {
    if (typeof onChange === "function") {
      onChange({ target: { value: nextIsoValue, name } });
    }
  };

  const openPicker = (e) => {
    if (typeof onClick === "function") {
      onClick(e);
    }
    if (disabled) return;
    try {
      nativePickerRef.current?.showPicker?.();
    } catch {
      nativePickerRef.current?.focus?.();
    }
  };

  const handleTextChange = (e) => {
    const raw = e.target.value;
    setDraft(raw);

    if (!raw.trim()) {
      emitChange("");
      return;
    }

    const match = raw.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match) {
      const [, dd, mm, yyyy] = match;
      const iso = `${yyyy}-${mm}-${dd}`;
      const testDate = new Date(`${iso}T00:00:00`);
      if (
        !Number.isNaN(testDate.getTime()) &&
        testDate.getFullYear() === Number(yyyy) &&
        testDate.getMonth() + 1 === Number(mm) &&
        testDate.getDate() === Number(dd)
      ) {
        if (min && iso < min) return;
        if (max && iso > max) return;
        emitChange(iso);
      }
    }
  };

  const handleBlur = () => {
    setDraft(null);
  };

  return (
    <div className="position-relative d-flex align-items-center date-input-wrapper" style={style}>
      <input
        type="text"
        id={id}
        name={name}
        className={className}
        value={displayValue}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        title={title}
        maxLength={10}
        inputMode="numeric"
        onChange={handleTextChange}
        onBlur={handleBlur}
        onClick={openPicker}
        style={{ paddingRight: "1.65rem", paddingLeft: "0.45rem" }}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={openPicker}
        className="btn btn-link p-0 border-0 position-absolute end-0 me-1 text-secondary d-flex align-items-center justify-content-center"
        aria-label="Open calendar"
        style={{ zIndex: 2 }}
      >
        <i className="bi bi-calendar3" style={{ fontSize: "0.875rem" }}></i>
      </button>
      <input
        ref={nativePickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ""}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => {
          setDraft(null);
          emitChange(e.target.value);
        }}
        style={{
          position: "absolute",
          opacity: 0,
          pointerEvents: "none",
          width: 0,
          height: 0,
          right: 0,
          bottom: 0,
        }}
      />
    </div>
  );
}
