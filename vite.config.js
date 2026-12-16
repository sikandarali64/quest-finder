import tailwind from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default {
  root: "src",
  base: "./",
  plugins: [tailwind(), viteSingleFile()],
  build: { outDir: "../dist", emptyOutDir: true },
};
