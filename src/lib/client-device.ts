"use client";

const DEVICE_TOKEN_KEY = "presensi_kelurahan_device_token";

export function getOrCreateDeviceToken(): string {
  if (typeof window === "undefined") return "ssr-device";
  let token = window.localStorage.getItem(DEVICE_TOKEN_KEY);
  if (!token) {
    const bytes = new Uint8Array(24);
    window.crypto.getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    window.localStorage.setItem(DEVICE_TOKEN_KEY, token);
  }
  return token;
}

export function getDeviceLabel(): string {
  if (typeof window === "undefined") return "Unknown Device";
  const ua = navigator.userAgent;
  let os = "Perangkat";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac/i.test(ua)) os = "macOS";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return `${os} ${browser} (${window.screen.width}x${window.screen.height})`;
}
