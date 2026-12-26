import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/instrument-sans/wdth.css";
import "./styles.css";
import { StoreProvider } from "./lib/store";
import { App } from "./App";

const saved = localStorage.getItem("ck-theme");
if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
