import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
       plugins: [solid()],
       clearScreen: false,
       server: {
              port: 5173,
              strictPort: true,
              proxy: {
                     "/api": {
                            target: "http://127.0.0.1:8787",
                            changeOrigin: false,
                     },
              },
       },
       envPrefix: ["VITE_"],
});
