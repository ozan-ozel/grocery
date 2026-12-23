import { render } from "preact";
import { QueryClient, QueryClientProvider } from "@tanstack/preact-query";
import { App } from "@/App";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { UpdateBar } from "@/components/UpdateBar";
import { watchForUpdate } from "@/lib/swUpdate";
import "./index.css";

const queryClient = new QueryClient();

// Lets the app open without a connection (pwa/sw.js). Production build only:
// in dev it would serve stale modules.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then(watchForUpdate).catch((err) => {
      console.warn("[pwa] service worker registration failed:", err);
    });
  });
}

render(
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <App />
      <UpdateBar />
    </QueryClientProvider>
  </ErrorBoundary>,
  document.getElementById("app")!
);
