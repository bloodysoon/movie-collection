import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/opsz.css";
import "~/styles/tokens.css";
import "~/styles/controls.css";
import "~/styles/screens.css";
import "~/styles/insights.css";
import "@/timeline/timeline.css";
import "~/styles/timeline.css";
import "~/lib/motion";
import { App } from "~/App";

createRoot(document.getElementById("root")!).render(<App />);
