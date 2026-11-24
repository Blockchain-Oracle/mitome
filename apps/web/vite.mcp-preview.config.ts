// The in-chat form preview for AI agents (MCP Apps): the real respondent page
// in preview mode, built into one self-contained HTML file
// (dist-mcp/mcp-preview.html, copied into the app's dist), because chat hosts
// render it in a sandbox that loads nothing from the network. Midnight's
// engine and the passport scanner are swapped for stubs: a preview never
// proves, checks or sends anything.
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const stubs = (): Plugin => ({
  name: 'mitome-preview-stubs',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer?.includes(`${path.sep}features${path.sep}respond${path.sep}`)) return null;
    if (source === './engine') return path.resolve(__dirname, 'src/mcp-preview/stubs/engine.ts');
    if (source === './passport') return path.resolve(__dirname, 'src/mcp-preview/stubs/passport.ts');
    return null;
  },
});

export default defineConfig({
  plugins: [stubs(), react(), tailwindcss(), viteSingleFile()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    target: 'esnext',
    outDir: 'dist-mcp',
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, 'mcp-preview.html') },
  },
});
