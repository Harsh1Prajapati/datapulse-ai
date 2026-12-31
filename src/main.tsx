import "@fontsource-variable/anek-latin/standard.css";
import "@fontsource-variable/anek-devanagari/wght.css";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App.tsx";
import "./ui/style.css";

createRoot(document.getElementById("root")!).render(<App />);
