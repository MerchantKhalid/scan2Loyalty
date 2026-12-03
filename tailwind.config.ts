import type { Config } from "tailwindcss";
export default {
  darkMode: "media",
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] } } },
  plugins: [],
} satisfies Config;
