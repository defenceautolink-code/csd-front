"use client";

import React, { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

export const LOADER_LOGO_SRC = "/image/da-mark-loader.png";

const SIZE_CLASS = { xs: "csd-loader--xs", sm: "csd-loader--sm", md: "csd-loader--md", lg: "csd-loader--lg" };

// Keep a single full-screen portal active even if multiple sections load simultaneously
const activeLoaderIds = [];
const listeners = new Set();

function notifyListeners() {
  for (const fn of listeners) fn();
}

function registerLoader(id) {
  if (!activeLoaderIds.includes(id)) {
    activeLoaderIds.push(id);
    notifyListeners();
  }
}

function unregisterLoader(id) {
  const idx = activeLoaderIds.indexOf(id);
  if (idx !== -1) {
    activeLoaderIds.splice(idx, 1);
    notifyListeners();
  }
}

/**
 * CustomLoader: centralized full-screen logo-based loading indicator.
 */
export default function CustomLoader({
  variant = "page",
  size = "lg",
  text,
  label = "Loading...",
  tone = "light",
  className = "",
}) {
  const loaderId = useId();
  const [mounted, setMounted] = useState(false);
  const [isPrimary, setIsPrimary] = useState(false);

  const isInline = variant === "inline";

  useEffect(() => {
    if (isInline) return undefined;
    setMounted(true);
    registerLoader(loaderId);
    const sync = () => setIsPrimary(activeLoaderIds[0] === loaderId);
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
      unregisterLoader(loaderId);
    };
  }, [loaderId, isInline]);

  const sizeClass = SIZE_CLASS[size] || SIZE_CLASS.lg;
  const caption = text || label;

  if (isInline) {
    return (
      <>
        <span
          className={["spinner-border spinner-border-sm", className].filter(Boolean).join(" ")}
          role="status"
          aria-hidden="true"
        />
        <span className="visually-hidden">{caption}</span>
      </>
    );
  }

  const badge = (
    <span className="csd-loader__badge" aria-hidden="true">
      <span className="csd-loader__ring" />
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny decorative, CSS-sized, preloaded mark */}
      <img className="csd-loader__mark" src={LOADER_LOGO_SRC} alt="" draggable="false" />
    </span>
  );

  const fullScreenOverlay = mounted && isPrimary
    ? createPortal(
        <div
          className={[
            "csd-loader-page",
            tone === "dark" ? "csd-loader-backdrop--dark" : "",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          aria-busy="true"
        >
          <div className={["csd-loader csd-loader--stacked", sizeClass].join(" ")} role="status" aria-live="polite">
            {badge}
            {caption ? <span className="csd-loader__text">{caption}</span> : null}
          </div>
        </div>,
        document.body
      )
    : null;

  return fullScreenOverlay;
}
