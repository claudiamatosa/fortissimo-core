import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The tests of readMusicXml use the XML parser of a browser, which is what the app passes.
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});
