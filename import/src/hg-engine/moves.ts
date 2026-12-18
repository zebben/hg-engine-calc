import {readdir, readFile} from 'fs/promises';
import {join} from 'path';
import type {MoveCategory, TypeName} from '../../../calc/dist/data/interface';
import {Generations} from '../../../calc/dist/data';
import {toID} from '../../../calc/dist/util';

const TYPES: TypeName[] = [
  'Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
  'Fairy', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
  '???', 'Stellar',
];

// specific move aliases
const ALIASES: {[name: string]: string} = {
  'ColisionCourse': 'Collision Course',
};

export interface EngineMove {
  id: number;
  name: string;
  effectId: number;
  category: 'Physical' | 'Special' | 'Status';
  power: number;
  typeId: number;
  accuracy: number;
  pp: number;
  effectChance: number;
  target: number;
  priority: number;
  flags: number;
}

export interface MoveOverride {
  engineId: number;
  name: string;
  basePower: number;
  type: TypeName;
  category: MoveCategory;
}

export function decodeMove(id: number, name: string, data: Buffer): EngineMove {
  if (data.length !== 16) {
    throw new Error(`move ${id}: expected 16 bytes, received ${data.length}`);
  }
  const category = (['Physical', 'Special', 'Status'] as const)[data[2]];
  if (!category) {
    throw new Error(`move ${id}: invalid category ${data[2]}`);
  }
  if (!name.trim()) {
    throw new Error(`move ${id}: missing name`);
  }
  return {
    id,
    name,
    effectId: data.readUInt16LE(0),
    category,
    power: data[3],
    typeId: data[4],
    accuracy: data[5],
    pp: data[6],
    effectChance: data[7],
    target: data.readUInt16LE(8),
    priority: data.readInt8(10),
    flags: data[11],
  };
}

function indexFiles(files: string[], pattern: RegExp, directory: string): Map<number, string> {
  const indexed = new Map<number, string>();
  for (const file of files) {
    const match = pattern.exec(file);
    if (!match) {
      continue;
    }
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || indexed.has(id)) {
      throw new Error(`${directory}: invalid or duplicate move ID in ${file}`);
    }
    indexed.set(id, file);
  }
  return indexed;
}

function makeMoveOverrides(moves: EngineMove[]) {
  const standard = Generations.get(9);
  const overrides: {[id: string]: MoveOverride} = {};
  for (const move of moves) {
    const type = TYPES[move.typeId];
    if (!type) {
      throw new Error(`move ${move.id} (${move.name}): unknown type ${move.typeId}`);
    }
    const id = toID(ALIASES[move.name] || move.name);
    const base = standard.moves.get(id);
    if (!base) {
      console.warn(`move ${move.id} (${move.name}): skipped.`);
      continue;
    }
    if (base.isZ || base.isMax) {
      console.warn(`move ${move.id} (${move.name}): skipped.`);
      continue;
    }
    if (overrides[id]) {
      throw new Error(`moves ${overrides[id].engineId} and ${move.id} both map to ${base.name}`);
    }
    // variable base powers like return
    const basePower = base.basePower === 0 && move.power <= 1 ? 0 : move.power;
    overrides[id] = {
      engineId: move.id, name: base.name, basePower, type, category: move.category,
    };
  }
  return overrides;
}

export async function readMoves(enginePath: string) {
  const recordsPath = join(enginePath, 'build', 'a011');
  const namesPath = join(enginePath, 'build', 'rawtext', '750');
  const [recordFiles, nameFiles] = await Promise.all([readdir(recordsPath), readdir(namesPath)]);
  const records = indexFiles(recordFiles, /^1_(\d+)$/, recordsPath);
  const names = indexFiles(nameFiles, /^(\d+)\.txt$/, namesPath);

  // movedatagen writes 0..NUM_OF_MOVES. 0 is none and the last move is a sentinel
  const ids = [...records.keys()].sort((a, b) => a - b);
  if (ids.length < 3 || ids.some((id, index) => id !== index)) {
    throw new Error(`${recordsPath}: expected contiguous move IDs starting at 0`);
  }
  const fallbackId = ids[ids.length - 1];
  for (const id of ids) {
    if (id !== fallbackId && !names.has(id)) {
      throw new Error(`move ${id}: missing name file in ${namesPath}`);
    }
  }
  for (const id of names.keys()) {
    if (!records.has(id) || id === fallbackId) {
      throw new Error(`move ${id}: unexpected name file in ${namesPath}`);
    }
  }

  const moves = await Promise.all(ids.map(async id => {
    const recordPath = join(recordsPath, records.get(id)!);
    const data = await readFile(recordPath);
    if (data.length !== 16) {
      throw new Error(`${recordPath}: expected 16 bytes, received ${data.length}`);
    }
    if (id === fallbackId) {
      return undefined;
    }
    const name = await readFile(join(namesPath, names.get(id)!), 'utf8');
    const move = decodeMove(id, name.trim(), data);
    return id === 0 ? undefined : move;
  }));
  const decoded = moves.filter((move): move is EngineMove => move !== undefined);
  return makeMoveOverrides(decoded);
}
