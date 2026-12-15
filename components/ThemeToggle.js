"use client";
import { useEffect, useState } from "react";
import Icon from "./Icon";

const NEXT = { system: "light", light: "dark", dark: "system" };
const LABEL = { system: "Theme: follows your device", light: "Theme: light", dark: "Theme: dark" };

export default function ThemeToggle() {
  const [mode, setMode] = useState("system");
  useEffect(() => {
    const d = document.documentElement;
    setMode(d.dataset.auto === "1" ? "system" : d.dataset.theme || "system");
  }, []);
  const apply = (m) => {
    const d = document.documentElement;
    if (m === "system") { d.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; d.dataset.auto = "1"; }
    else { d.dataset.theme = m; delete d.dataset.auto; }
    document.cookie = `msm_theme=${m}; path=/; max-age=31536000; samesite=lax`;
    setMode(m);
  };
  return (
    <button type="button" className="icon-btn" onClick={() => apply(NEXT[mode])} aria-label={`${LABEL[mode]}. Change theme`} title={LABEL[mode]}>
      <Icon name={mode === "system" ? "monitor" : mode === "light" ? "sun" : "moon"} />
    </button>
  );
}
