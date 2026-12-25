import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/opsz.css";
import "~/styles/tokens.css";
import "~/styles/controls.css";
import "~/styles/screens.css";
import { App } from "~/App";

createRoot(document.getElementById("root")!).render(<App />);
