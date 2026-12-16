"use client";

import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { getRoleDashboardPath, setAuthSession } from "@/utils/auth";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);

  // Forgot Password OTP Modal State
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState("email"); // 'email' | 'otp' | 'reset' | 'done'
  const [forgotEmail, setForgotEmail] = useState("");
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState("");
  const [forgotInfo, setForgotInfo] = useState("");
  const otpRefs = useRef([]);

  useEffect(() => {
    if (!showForgotModal || forgotStep !== "otp" || otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [showForgotModal, forgotStep, otpCooldown]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("expired") === "1") {
        setErrorMessage("Please log in to continue.");
      } else if (params.get("terminated") === "1") {
        setErrorMessage("Your session has ended or your account is no longer active. Please log in again.");
      }
    }
  }, []);

  const handleKeyDown = (e) => {
    if (e.getModifierState && e.getModifierState("CapsLock")) {
      setIsCapsLockOn(true);
    } else {
      setIsCapsLockOn(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    if (!email || !password) {
      setErrorMessage("Please enter both email and password.");
      return;
    }

    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";
      const apiUrl = rawApiUrl.replace(/\/+$/, "");

      const response = await axios.post(
        `${apiUrl}/auth/login`,
        {
          email: email.trim(),
          password: password,
        },
        {
          timeout: 30000,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
        }
      );

      if (response.data && response.data.status) {
        const token = response.data.data?.token || response.data.token;
        const user = response.data.data?.user || response.data.user;

        setAuthSession(token, user);
        setSuccessMessage("Authentication verified! Launching workspace...");

        const targetUrl = getRoleDashboardPath(user?.role);
        setTimeout(() => {
          window.location.href = targetUrl;
        }, 300);
      } else {
        setErrorMessage(response.data?.message || "Login failed. Please check credentials.");
        setIsLoading(false);
      }
    } catch (error) {
      console.error("Login Error:", error);
      setIsLoading(false);
      if (error.code === "ECONNABORTED" || error.message?.includes("timeout")) {
        setErrorMessage("Connection timed out. Please check if backend server is running.");
      } else if (error.response?.data?.errors?.email?.[0]) {
        setErrorMessage(error.response.data.errors.email[0]);
      } else if (error.response?.data?.errors?.password?.[0]) {
        setErrorMessage(error.response.data.errors.password[0]);
      } else if (error.response?.data?.message) {
        setErrorMessage(error.response.data.message);
      } else if (error.message?.includes("Network Error")) {
        setErrorMessage("Cannot connect to backend server. Please verify Laravel server is running.");
      } else {
        setErrorMessage("Server error or invalid credentials. Please try again.");
      }
    }
  };

  const getApiUrl = () => process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

  const extractApiError = (error, fallback) => {
    const errors = error?.response?.data?.errors;
    if (errors && typeof errors === "object") {
      const firstKey = Object.keys(errors)[0];
      if (firstKey && Array.isArray(errors[firstKey]) && errors[firstKey][0]) {
        return errors[firstKey][0];
      }
    }
    return error?.response?.data?.message || fallback;
  };

  const openForgotModal = () => {
    setForgotStep("email");
    setForgotEmail(email || "");
    setOtpDigits(["", "", "", "", "", ""]);
    setOtpCooldown(0);
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setForgotError("");
    setForgotInfo("");
    setShowForgotModal(true);
  };

  const closeForgotModal = () => {
    if (!forgotLoading) {
      setShowForgotModal(false);
    }
  };

  const requestPasswordOtp = async () => {
    const trimmedEmail = forgotEmail.trim();
    if (!trimmedEmail) {
      setForgotError("Please enter your registered email address.");
      return;
    }

    setForgotLoading(true);
    setForgotError("");
    setForgotInfo("");

    try {
      const response = await axios.post(`${getApiUrl()}/auth/forgot-password`, {
        email: trimmedEmail,
      });

      if (response.data?.status) {
        setOtpDigits(["", "", "", "", "", ""]);
        setOtpCooldown(45);
        setForgotStep("otp");
        setForgotInfo(
          response.data.message || "A 6-digit verification OTP has been sent to your email."
        );
        setTimeout(() => otpRefs.current[0]?.focus(), 80);
      }
    } catch (error) {
      setForgotError(
        extractApiError(error, "Failed to send verification OTP. Please try again.")
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    await requestPasswordOtp();
  };

  const handleOtpChange = (index, value) => {
    const cleanDigit = value.replace(/\D/g, "").slice(-1);
    const updated = [...otpDigits];
    updated[index] = cleanDigit;
    setOtpDigits(updated);
    if (forgotError) setForgotError("");
    if (cleanDigit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      const updated = [...otpDigits];
      updated[index - 1] = "";
      setOtpDigits(updated);
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const digits = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6).split("");
    if (!digits.length) return;
    const updated = ["", "", "", "", "", ""];
    digits.forEach((digit, idx) => {
      updated[idx] = digit;
    });
    setOtpDigits(updated);
    if (forgotError) setForgotError("");
    const focusIdx = Math.min(digits.length - 1, 5);
    otpRefs.current[focusIdx]?.focus();
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const otpCode = otpDigits.join("");
    if (otpCode.length !== 6) {
      setForgotError("Please enter the complete 6-digit OTP.");
      return;
    }

    setForgotLoading(true);
    setForgotError("");
    setForgotInfo("");

    try {
      const response = await axios.post(`${getApiUrl()}/auth/verify-otp`, {
        email: forgotEmail.trim(),
        otp: otpCode,
      });

      const token = response.data?.data?.reset_token;
      if (response.data?.status && token) {
        setResetToken(token);
        setNewPassword("");
        setConfirmPassword("");
        setForgotStep("reset");
        setForgotInfo("OTP verified! Set your new account password below.");
      } else {
        setForgotError("Could not verify OTP. Please request a new code.");
      }
    } catch (error) {
      setForgotError(
        extractApiError(error, "Invalid or expired OTP. Please verify and try again.")
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setForgotError("New password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setForgotError("New password and confirm password do not match.");
      return;
    }

    setForgotLoading(true);
    setForgotError("");
    setForgotInfo("");

    try {
      const trimmedEmail = forgotEmail.trim();
      const response = await axios.post(`${getApiUrl()}/auth/reset-password`, {
        email: trimmedEmail,
        token: resetToken,
        password: newPassword,
        password_confirmation: confirmPassword,
      });

      if (response.data?.status) {
        setEmail(trimmedEmail);
        setPassword("");
        setForgotStep("done");
      }
    } catch (error) {
      setForgotError(
        extractApiError(error, "Failed to update password. Please try again.")
      );
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="login-page-shell">
      {/* Scenic Automotive Background Image with Subtle Slow Zoom */}
      <div className="login-scenic-bg-layer" aria-hidden="true">
        <img
          src="/image/loginbackground.png"
          alt="Defence Autolink Luxury SUV Background"
          className="login-scenic-bg-img"
        />
        <div className="login-scenic-bg-overlay"></div>
      </div>

      {/* Subtle Bottom-Left Dot Grid & Bottom-Right Olive/Gold Curved Accent */}
      <div className="login-scenic-dotgrid" aria-hidden="true"></div>
      <svg
        className="login-scenic-ribbon"
        viewBox="0 0 600 220"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 110,220 C 260,185 430,115 600,0 L 600,32 C 455,142 300,198 165,220 Z"
          fill="#D6A23A"
          opacity="0.92"
        />
        <path
          d="M 160,220 C 310,192 465,132 600,26 L 600,220 Z"
          fill="#596522"
        />
      </svg>

      <div className="login-center-stage">
        <div className="login-floating-card">
          <div className="login-brand-bar">
            <div className="login-brand-logo">
              <img src="/image/logo.png" alt="Defence Autolink Logo" />
            </div>
          </div>

          <div className="login-form-header">
            <h2 className="login-title">Sign In</h2>
            <p className="login-subtitle">Access your CRM workspace</p>
          </div>

          {errorMessage && (
            <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
              <i className="bi bi-exclamation-circle-fill flex-shrink-0"></i>
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="alert alert-success py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
              <i className="bi bi-check-circle-fill flex-shrink-0"></i>
              <span>{successMessage}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="custom-input-group">
              <div className="input-icon-box">
                <input
                  type="email"
                  className="form-control"
                  placeholder="name@dealership.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <i className="bi bi-envelope input-icon"></i>
              </div>
            </div>

            <div className="custom-input-group">
              <div className="input-icon-box">
                <input
                  type={showPassword ? "text" : "password"}
                  className="form-control"
                  placeholder="••••••••"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onKeyUp={handleKeyDown}
                />
                <i className="bi bi-lock input-icon"></i>
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                >
                  <i className={`bi ${showPassword ? "bi-eye-slash-fill" : "bi-eye-fill"}`}></i>
                </button>
              </div>
              {isCapsLockOn && (
                <div className="caps-lock-warning">
                  <i className="bi bi-capslock-fill"></i>
                  <span>Caps Lock is ON</span>
                </div>
              )}
            </div>

            <div className="login-options-row">
              <button
                type="button"
                className="btn-forgot-password-link"
                onClick={openForgotModal}
              >
                Forgot Password?
              </button>
            </div>

            <button type="submit" className="btn-login-submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <i className="bi bi-arrow-right"></i>
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Forgot Password 3-Step Email OTP Popup Modal */}
      {showForgotModal && (
        <div className="forgot-modal-backdrop" onClick={closeForgotModal}>
          <div className="forgot-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="forgot-modal-header">
              <div className="forgot-modal-icon-badge">
                <i
                  className={`bi ${
                    forgotStep === "otp"
                      ? "bi-envelope-check-fill"
                      : forgotStep === "reset"
                      ? "bi-key-fill"
                      : forgotStep === "done"
                      ? "bi-patch-check-fill"
                      : "bi-shield-lock-fill"
                  }`}
                ></i>
              </div>
              <button
                type="button"
                className="forgot-modal-close"
                onClick={closeForgotModal}
                disabled={forgotLoading}
                aria-label="Close"
              >
                <i className="bi bi-x-lg"></i>
              </button>
            </div>

            <div className="forgot-modal-body">
              <h3 className="forgot-modal-title">
                {forgotStep === "email" && "Forgot Password"}
                {forgotStep === "otp" && "Verify Email OTP"}
                {forgotStep === "reset" && "Create New Password"}
                {forgotStep === "done" && "Password Updated"}
              </h3>
              <p className="forgot-modal-desc">
                {forgotStep === "email" && (
                  <>
                    Enter your registered work email address to receive a <strong>6-digit verification OTP</strong> valid for 5 minutes.
                  </>
                )}
                {forgotStep === "otp" && (
                  <>
                    Enter the 6-digit verification code sent to your email address.
                  </>
                )}
                {forgotStep === "reset" && (
                  <>
                    Your identity is verified. Choose a strong new password for your CRM account.
                  </>
                )}
                {forgotStep === "done" && (
                  <>
                    Your password has been changed securely. You can now sign in with your new credentials.
                  </>
                )}
              </p>

              {/* 3-Step Progress Bar */}
              {forgotStep !== "done" && (
                <div className="forgot-stepper" aria-label="Password reset steps">
                  <div
                    className={`forgot-step-item ${
                      forgotStep === "email" ? "active" : "completed"
                    }`}
                  >
                    <span className="forgot-step-circle">
                      {forgotStep === "email" ? "1" : <i className="bi bi-check-lg"></i>}
                    </span>
                    <span className="forgot-step-label">Email</span>
                    <span className="forgot-step-line"></span>
                  </div>
                  <div
                    className={`forgot-step-item ${
                      forgotStep === "otp"
                        ? "active"
                        : forgotStep === "reset"
                        ? "completed"
                        : ""
                    }`}
                  >
                    <span className="forgot-step-circle">
                      {forgotStep === "reset" ? <i className="bi bi-check-lg"></i> : "2"}
                    </span>
                    <span className="forgot-step-label">Verify OTP</span>
                    <span className="forgot-step-line"></span>
                  </div>
                  <div
                    className={`forgot-step-item ${
                      forgotStep === "reset" ? "active" : ""
                    }`}
                  >
                    <span className="forgot-step-circle">3</span>
                    <span className="forgot-step-label">Password</span>
                  </div>
                </div>
              )}

              {forgotError && (
                <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
                  <i className="bi bi-exclamation-circle-fill flex-shrink-0"></i>
                  <span>{forgotError}</span>
                </div>
              )}

              {forgotInfo && forgotStep !== "done" && !forgotError && (
                <div className="alert alert-success py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
                  <i className="bi bi-check-circle-fill flex-shrink-0"></i>
                  <span>{forgotInfo}</span>
                </div>
              )}

              {/* Step 1: Enter Work Email */}
              {forgotStep === "email" && (
                <form onSubmit={handleSendOtp}>
                  <div className="custom-input-group mb-3">
                    <div className="custom-input-header">
                      <label>Work Email Address</label>
                    </div>
                    <div className="input-icon-box">
                      <input
                        type="email"
                        className="form-control"
                        placeholder="name@dealership.com"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        disabled={forgotLoading}
                        autoFocus
                      />
                      <i className="bi bi-envelope input-icon"></i>
                    </div>
                  </div>

                  <div className="d-flex gap-2 mt-4">
                    <button
                      type="button"
                      className="btn btn-light flex-grow-1 py-2 fw-semibold border"
                      onClick={closeForgotModal}
                      disabled={forgotLoading}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn-login-submit flex-grow-1"
                      disabled={forgotLoading}
                    >
                      {forgotLoading ? (
                        <>
                          <span
                            className="spinner-border spinner-border-sm"
                            role="status"
                            aria-hidden="true"
                          ></span>
                          <span>Sending OTP...</span>
                        </>
                      ) : (
                        <>
                          <span>Send OTP</span>
                          <i className="bi bi-send-fill"></i>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 2: Enter & Verify 6-Digit Email OTP */}
              {forgotStep === "otp" && (
                <form onSubmit={handleVerifyOtp}>
                  <div className="forgot-email-pill">
                    <span className="forgot-email-pill-text">
                      <i className="bi bi-envelope-fill"></i>
                      <span>{forgotEmail}</span>
                    </span>
                    <button
                      type="button"
                      className="forgot-link-btn"
                      disabled={forgotLoading}
                      onClick={() => {
                        setForgotStep("email");
                        setForgotError("");
                        setForgotInfo("");
                      }}
                    >
                      Change
                    </button>
                  </div>

                  <div className="custom-input-group mb-2">
                    <div className="custom-input-header">
                      <label>6-Digit Verification Code</label>
                    </div>
                  </div>

                  <div className="forgot-otp-grid" onPaste={handleOtpPaste}>
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={1}
                        className={`forgot-otp-input ${digit ? "filled" : ""}`}
                        value={digit}
                        onChange={(e) => handleOtpChange(idx, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                        disabled={forgotLoading}
                        aria-label={`OTP digit ${idx + 1}`}
                      />
                    ))}
                  </div>

                  <div className="forgot-resend-row">
                    <span>
                      {otpCooldown > 0
                        ? `Resend OTP in ${otpCooldown}s`
                        : "Didn't receive the code?"}
                    </span>
                    <button
                      type="button"
                      className="forgot-link-btn"
                      onClick={requestPasswordOtp}
                      disabled={forgotLoading || otpCooldown > 0}
                    >
                      Resend OTP
                    </button>
                  </div>

                  <div className="d-flex gap-2 mt-4">
                    <button
                      type="button"
                      className="btn btn-light flex-grow-1 py-2 fw-semibold border"
                      onClick={() => {
                        setForgotStep("email");
                        setForgotError("");
                        setForgotInfo("");
                      }}
                      disabled={forgotLoading}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="btn-login-submit flex-grow-1"
                      disabled={forgotLoading || otpDigits.join("").length !== 6}
                    >
                      {forgotLoading ? (
                        <>
                          <span
                            className="spinner-border spinner-border-sm"
                            role="status"
                            aria-hidden="true"
                          ></span>
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <>
                          <span>Verify OTP</span>
                          <i className="bi bi-shield-check"></i>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 3: Enter New Password & Confirm Password */}
              {forgotStep === "reset" && (
                <form onSubmit={handleResetPasswordSubmit}>
                  <div className="forgot-email-pill">
                    <span className="forgot-email-pill-text">
                      <i className="bi bi-patch-check-fill"></i>
                      <span>{forgotEmail}</span>
                    </span>
                  </div>

                  <div className="custom-input-group mb-3">
                    <div className="custom-input-header">
                      <label>New Password</label>
                    </div>
                    <div className="input-icon-box">
                      <input
                        type={showNewPassword ? "text" : "password"}
                        className="form-control"
                        placeholder="Minimum 6 characters"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        disabled={forgotLoading}
                        autoFocus
                      />
                      <i className="bi bi-lock input-icon"></i>
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        tabIndex={-1}
                        aria-label="Toggle new password visibility"
                      >
                        <i className={`bi ${showNewPassword ? "bi-eye-slash-fill" : "bi-eye-fill"}`}></i>
                      </button>
                    </div>
                  </div>

                  <div className="custom-input-group mb-3">
                    <div className="custom-input-header">
                      <label>Confirm Password</label>
                    </div>
                    <div className="input-icon-box">
                      <input
                        type={showConfirmPassword ? "text" : "password"}
                        className="form-control"
                        placeholder="Re-enter new password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        disabled={forgotLoading}
                      />
                      <i className="bi bi-lock-fill input-icon"></i>
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        tabIndex={-1}
                        aria-label="Toggle confirm password visibility"
                      >
                        <i className={`bi ${showConfirmPassword ? "bi-eye-slash-fill" : "bi-eye-fill"}`}></i>
                      </button>
                    </div>
                  </div>

                  <div className="d-flex gap-2 mt-4">
                    <button
                      type="button"
                      className="btn btn-light flex-grow-1 py-2 fw-semibold border"
                      onClick={closeForgotModal}
                      disabled={forgotLoading}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn-login-submit flex-grow-1"
                      disabled={forgotLoading}
                    >
                      {forgotLoading ? (
                        <>
                          <span
                            className="spinner-border spinner-border-sm"
                            role="status"
                            aria-hidden="true"
                          ></span>
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <span>Save Password</span>
                          <i className="bi bi-check2-circle"></i>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 4: Success Confirmation */}
              {forgotStep === "done" && (
                <div className="forgot-success-box">
                  <div className="forgot-success-icon">
                    <i className="bi bi-check-circle-fill"></i>
                  </div>
                  <h4 className="forgot-success-title">Password Reset Successful!</h4>
                  <p className="forgot-success-text">
                    Your password for <strong>{forgotEmail}</strong> has been updated.
                  </p>
                  <button
                    type="button"
                    className="btn-login-submit mt-2"
                    onClick={() => setShowForgotModal(false)}
                  >
                    <span>Back to Sign In</span>
                    <i className="bi bi-arrow-right"></i>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
