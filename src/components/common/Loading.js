"use client";

import React from "react";
import CustomLoader from "./CustomLoader";

/**
 * Reusable Loading Indicator Component (backed by the logo-based CustomLoader)
 *
 * @param {Object} props
 * @param {string} [props.text='Loading data...'] - Loading text message
 * @param {string} [props.size='md'] - 'sm' | 'md' | 'lg'
 * @param {boolean} [props.overlay=false] - Display as full container overlay
 * @param {string} [props.className='']
 */
export default function Loading({
  text = "Loading data...",
  size = "md",
  overlay = false,
  className = "",
}) {
  if (overlay) {
    return <CustomLoader variant="overlay" tone="dark" size={size} text={text || undefined} className={className} />;
  }

  return (
    <div className={`d-flex flex-column align-items-center justify-content-center p-4 ${className}`}>
      <CustomLoader size={size} text={text || undefined} />
    </div>
  );
}
