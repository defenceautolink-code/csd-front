"use client";

import React from "react";

export const LOADER_LOGO_SRC = "/image/da-mark-loader.png";

const SIZE_CLASS = { xs: "csd-loader--xs", sm: "csd-loader--sm", md: "csd-loader--md", lg: "csd-loader--lg" };
const DEFAULT_SIZE = { inline: "xs", section: "md", overlay: "md", page: "lg" };
// Section/overlay/page loaders fade in after a short delay so very fast requests never flash a loader.
const DEFAULT_DELAY = { inline: 0, section: 120, overlay: 120, page: 120 };

/**
 * CustomLoader: the single, logo-based loading indicator used across the admin panel and visitor site.
 *
 * Variants
 *  - "inline"  : small badge for buttons, labels and dropdown captions (renders a <span>, inherits text color)
 *  - "section" : badge for a card, table body or panel; add `text` to show a caption under it
 *  - "overlay" : covers the nearest positioned parent (parent needs `position-relative`)
 *  - "page"    : fixed, full-viewport loader (route transitions, session checks)
 *
 * @param {Object} props
 * @param {"inline"|"section"|"overlay"|"page"} [props.variant="section"]
 * @param {"xs"|"sm"|"md"|"lg"} [props.size]   defaults per variant (inline xs, section md, page lg)
 * @param {string} [props.text]                 visible caption
 * @param {string} [props.label="Loading..."]   screen-reader text (used when there is no caption)
 * @param {"light"|"dark"} [props.tone="light"] backdrop tone for overlay/page variants
 * @param {number} [props.delay]                ms before the loader fades in (anti-flicker)
 * @param {string} [props.className]
 */
export default function CustomLoader({
  variant = "section",
  size,
  text,
  label = "Loading...",
  tone = "light",
  delay,
  className = "",
}) {
  const sizeClass = SIZE_CLASS[size || DEFAULT_SIZE[variant]] || SIZE_CLASS.md;
  // a bare section badge usually sits inside a loading block that already fades in (.csd-loading-block)
  const wait = delay ?? (variant === "section" && !text ? 0 : DEFAULT_DELAY[variant]) ?? 0;
  const delayClass = wait > 0 ? (wait >= 300 ? "csd-loader--delay-lg" : "csd-loader--delay") : "";

  const badge = (
    <span className="csd-loader__badge" aria-hidden="true">
      <span className="csd-loader__ring" />
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny decorative, CSS-sized, preloaded mark */}
      <img className="csd-loader__mark" src={LOADER_LOGO_SRC} alt="" draggable="false" />
    </span>
  );

  if (variant === "inline") {
    return (
      <span className={["csd-loader csd-loader--inline", sizeClass, delayClass, className].filter(Boolean).join(" ")} role="status">
        {badge}
        <span className="visually-hidden">{text || label}</span>
      </span>
    );
  }

  const body = (
    <div
      className={[
        "csd-loader",
        text ? "csd-loader--stacked" : "",
        sizeClass,
        variant === "section" ? delayClass : "",
        variant === "section" ? className : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="status"
      aria-live="polite"
    >
      {badge}
      {text ? <span className="csd-loader__text">{text}</span> : <span className="visually-hidden">{label}</span>}
    </div>
  );

  if (variant === "section") return body;

  return (
    <div
      className={[
        variant === "page" ? "csd-loader-page" : "csd-loader-overlay",
        tone === "dark" ? "csd-loader-backdrop--dark" : "",
        delayClass,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-busy="true"
    >
      {body}
    </div>
  );
}
