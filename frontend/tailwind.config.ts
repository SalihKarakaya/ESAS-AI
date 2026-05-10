import type { Config } from "tailwindcss";

const config: Config = {
  // DİKKAT: Burası Tailwind'e SADECE src klasörünü taramasını söyler. 
  // Asla venv veya dış klasörlere çıkıp RAM'i şişiremez.
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};
export default config;