import React from "react";
import { createRoot } from "react-dom/client";
import { Workbench } from "./Workbench";
import { MessageProvider } from "./messages";
import { installBrowserEmbeddedRuntime } from "./settings/file-system-provider";
import "./messages/messages.css";

installBrowserEmbeddedRuntime();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MessageProvider>
      <Workbench />
    </MessageProvider>
  </React.StrictMode>,
);
