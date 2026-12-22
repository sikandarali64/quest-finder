import tailwind from "@tailwindcss/vite";
export default {
  root: "src",
  plugins: [tailwind()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/socket.io": { target: "http://127.0.0.1:3000", ws: true },
    },
  },
  build: { outDir: "../dist", emptyOutDir: true },
};
