import {mkdir, rename, stat, writeFile} from 'fs/promises';
import {resolve} from 'path';
import {createInterface} from 'readline';
import {readMoves} from './moves';
import {readSpecies} from './species';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--path' || !args[1] || args[1].startsWith('--')) {
    throw new Error('Usage: npm run import -- --path <hg-engine directory>');
  }

  const enginePath = resolve(process.cwd(), args[1]);
  let isDirectory = false;
  try {
    isDirectory = (await stat(enginePath)).isDirectory();
  } catch {
    throw new Error(`Cannot access hg-engine directory: ${enginePath}`);
  }
  if (!isDirectory) {
    throw new Error(`Expected an hg-engine directory: ${enginePath}`);
  }

  console.log(`hg-engine installation: ${enginePath}`);
  console.log('Please ensure you have successfully built your hg-engine ' +
      'ROM with the latest changes before proceeding.');

  const prompt = createInterface({input: process.stdin, output: process.stdout});
  prompt.setPrompt('Continue? [y/n] ');
  prompt.prompt();

  let confirmed = false;
  for await (const line of prompt) {
    const answer = line.trim().toLowerCase();
    if (answer === 'y' || answer === 'yes') {
      confirmed = true;
      break;
    }
    if (answer === '' || answer === 'n' || answer === 'no') {
      break;
    }
    prompt.prompt();
  }
  prompt.close();

  if (!confirmed) {
    return;
  }

  const moves = await readMoves(enginePath);
  const species = await readSpecies(enginePath);
  const directory = resolve(__dirname, '../../generated');
  await mkdir(directory, {recursive: true});
  for (const [file, data] of [
    ['moves.json', {schemaVersion: 1, moves}],
    ['species.json', {schemaVersion: 1, species}],
  ] as const) {
    const output = resolve(directory, file);
    await writeFile(`${output}.tmp`, JSON.stringify(data, null, 2) + '\n');
    await rename(`${output}.tmp`, output);
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
