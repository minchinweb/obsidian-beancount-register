// Copies the built plugin into the test vault so Obsidian can load it.
// Run `npm run build` first: this copies main.js, which the build creates.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const pluginDir = join('test-vault', '.obsidian', 'plugins', 'beancount-register');
mkdirSync(pluginDir, { recursive: true });
for (const file of ['main.js', 'manifest.json', 'styles.css']) {
	copyFileSync(file, join(pluginDir, file));
	console.log(`copied ${file} -> ${join(pluginDir, file)}`);
}
