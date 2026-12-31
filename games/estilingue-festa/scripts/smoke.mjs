import path from 'node:path';
import { runGameQA } from '@galera/qa';

const gameDir = path.resolve(import.meta.dirname, '..');
const mode = process.env.GALERA_QA_MODE === 'release' ? 'release' : 'smoke';
const outDir = process.env.GALERA_QA_OUT || path.join(gameDir, 'playtest-out');

const report = await runGameQA({
  slug: 'estilingue-festa',
  gameDir,
  outDir,
  mode,
  port: Number(process.env.GALERA_QA_PORT || 4195),
});

if (!report.passed) {
  console.error('QA FAILED:', report.failures);
  process.exit(1);
}
console.log('QA PASSED:', {
  mode: report.mode,
  viewports: report.viewports.length,
  artifacts: report.artifacts,
});
