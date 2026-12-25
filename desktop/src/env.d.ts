/// <reference types="vite/client" />

declare const process: { env: Record<string, string | undefined> };

type ThemeSource = "light" | "dark" | "system";

interface Window {
  desktop?: {
    getTheme(): Promise<ThemeSource>;
    setTheme(theme: ThemeSource): void;
    focus(): void;
    onNavigate(listener: (direction: "back" | "forward") => void): () => void;
  };
}
