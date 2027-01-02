import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import App from "./App";
import { desktop } from "./desktop";
import { Gerbang } from "./features/akun/Gerbang";
import "@rolecub/ui/theme.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {desktop ? <App /> : <Gerbang>{(akun) => <App akun={akun} />}</Gerbang>}
    <Toaster position="top-center" style={{ fontFamily: "inherit" }} />
  </StrictMode>,
);
