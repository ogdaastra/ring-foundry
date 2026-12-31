import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Everything ships as one HTML file, so it can be hosted anywhere static.
export default defineConfig({ base: './', plugins: [viteSingleFile()] });
