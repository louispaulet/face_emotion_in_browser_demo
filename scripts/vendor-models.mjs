import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const copies = [
  {
    sourceDir: 'node_modules/@vladmandic/face-api/model',
    targetDir: 'public/models/face-api',
    files: [
      'tiny_face_detector_model-weights_manifest.json',
      'tiny_face_detector_model.bin',
      'face_expression_model-weights_manifest.json',
      'face_expression_model.bin',
    ],
  },
  {
    sourceDir: 'node_modules/@vladmandic/human/models',
    targetDir: 'public/models/human',
    files: ['blazeface.json', 'blazeface.bin', 'emotion.json', 'emotion.bin'],
  },
];

for (const group of copies) {
  const targetDir = join(root, group.targetDir);
  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });

  for (const file of group.files) {
    copyFileSync(join(root, group.sourceDir, file), join(targetDir, file));
  }
}

console.log('Vendored local model files into public/models.');
