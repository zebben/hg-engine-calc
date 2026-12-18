import {readdir, readFile} from 'fs/promises';
import {join} from 'path';
import type {AbilityName, TypeName} from '../../../calc/dist/data/interface';
import {Generations} from '../../../calc/dist/data';
import {toID} from '../../../calc/dist/util';

const TYPES: TypeName[] = [
  'Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
  'Fairy', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
  '???', 'Stellar',
];

const ALIASES: {[name: string]: string} = {
  'Nidoran♀': 'Nidoran-F',
  'Nidoran♂': 'Nidoran-M',
  'Flechinder': 'Fletchinder',
  'Aegislash': 'Aegislash-Shield',
  'Crabomnabl': 'Crabominable',
  'Blacefalon': 'Blacephalon',
  'Corvsquire': 'Corvisquire',
  'Corviknite': 'Corviknight',
  'Baraskewda': 'Barraskewda',
  'Centskorch': 'Centiskorch',
  'Poltegeist': 'Polteageist',
  'Stonjorner': 'Stonjourner',
  'Basclegion': 'Basculegion',
  'Mewscarada': 'Meowscarada',
  'Squawkbily': 'Squawkabilly',
  'Kilowatrel': 'Kilowattrel',
  'Bramblgast': 'Brambleghast',
  'Dudunspars': 'Dudunsparce',
  'BruteBonet': 'Brute Bonnet',
  'FluttrMane': 'Flutter Mane',
  'SlithrWing': 'Slither Wing',
  'SandyShock': 'Sandy Shocks',
  'Iron Neck': 'Iron Jugulis',
  'RoarinMoon': 'Roaring Moon',
  'Iron Valor': 'Iron Valiant',
  'WalkngWake': 'Walking Wake',
  'Polchgeist': 'Poltchageist',
  'Fezanditi': 'Fezandipiti',
  'GouginFire': 'Gouging Fire',
  'IronBolder': 'Iron Boulder',
  'Corvknight': 'Corviknight',
};

const FORMS: {[name: string]: string[]} = {
  Deoxys: ['Deoxys-Attack', 'Deoxys-Defense', 'Deoxys-Speed'],
  Unown: Array(27).fill('Unown'),
  Burmy: ['Burmy', 'Burmy'],
  Wormadam: ['Wormadam-Sandy', 'Wormadam-Trash'],
  Arceus: TYPES.slice(1, 18).map(type => `Arceus-${type}`),
  Shaymin: ['Shaymin-Sky'],
  Rotom: ['Rotom-Heat', 'Rotom-Wash', 'Rotom-Frost', 'Rotom-Fan', 'Rotom-Mow'],
  Giratina: ['Giratina-Origin'],
  Pichu: ['Pichu'],
};

export interface SpeciesOverride {
  engineId: number;
  engineIds: number[];
  name: string;
  baseStats: EngineSpecies['baseStats'];
  types: TypeName[];
  weight: number;
  abilityIds: [number, number];
  hiddenAbilityId: number;
  abilities: {0: AbilityName | ''; 1: AbilityName | ''; H: AbilityName | ''};
}

export interface EngineSpecies {
  id: number;
  name: string;
  baseStats: {
    hp: number;
    atk: number;
    def: number;
    spa: number;
    spd: number;
    spe: number;
  };
  typeIds: [number, number];
  abilityIds: [number, number];
  hiddenAbilityId: number;
  weight: number;
}

export function decodeSpecies(
  id: number, name: string, data: Buffer, weightHectograms: number, hiddenAbilityId: number
): EngineSpecies {
  if (data.length !== 44) {
    throw new Error(`Species ${id}: expected 44 bytes, received ${data.length}`);
  }
  if (!name.trim()) {
    throw new Error(`Species ${id}: missing name`);
  }
  return {
    id,
    name: name.trim(),
    baseStats: {hp: data[0], atk: data[1], def: data[2], spa: data[4], spd: data[5], spe: data[3]},
    typeIds: [data[6], data[7]],
    abilityIds: [data.readUInt16LE(0x16), data.readUInt16LE(0x1A)],
    hiddenAbilityId,
    weight: weightHectograms / 10,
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
      throw new Error(`${directory}: invalid or duplicate species ID in ${file}`);
    }
    indexed.set(id, file);
  }
  return indexed;
}

async function readSpeciesRecords(enginePath: string): Promise<EngineSpecies[]> {
  const buildPath = join(enginePath, 'build');
  const recordsPath = join(buildPath, 'a002');
  const namesPath = join(buildPath, 'rawtext', '237');
  const weightsPath = join(buildPath, 'a214', '001.bin');
  const hiddenAbilitiesPath = join(buildPath, 'HiddenAbilityTable.bin');
  const [recordFiles, nameFiles, weights, hiddenAbilities] = await Promise.all([
    readdir(recordsPath), readdir(namesPath), readFile(weightsPath), readFile(hiddenAbilitiesPath),
  ]);
  const records = indexFiles(recordFiles, /^mondata_(\d+)$/, recordsPath);
  const names = indexFiles(nameFiles, /^(\d+)\.txt$/, namesPath);
  const ids = [...records.keys()].sort((a, b) => a - b);

  if (ids.length < 2 || ids.some((id, index) => id !== index)) {
    throw new Error(`${recordsPath}: expected contiguous species IDs starting at 0`);
  }
  for (const id of ids) {
    if (!names.has(id)) {
      throw new Error(`Species ${id}: missing name file in ${namesPath}`);
    }
  }
  for (const id of names.keys()) {
    if (!records.has(id)) {
      throw new Error(`Species ${id}: unexpected name file in ${namesPath}`);
    }
  }

  for (const [file, data, size] of [
    [weightsPath, weights, ids.length * 4],
    [hiddenAbilitiesPath, hiddenAbilities, ids.length * 2],
  ] as const) {
    if (data.length !== size) {
      throw new Error(`${file}: expected ${size} bytes, received ${data.length}`);
    }
  }
  const species = await Promise.all(ids.map(async id => {
    const [data, name] = await Promise.all([
      readFile(join(recordsPath, records.get(id)!)),
      readFile(join(namesPath, names.get(id)!), 'utf8'),
    ]);
    return decodeSpecies(
      id, name, data, weights.readUInt32LE(id * 4), hiddenAbilities.readUInt16LE(id * 2)
    );
  }));

  return species.filter(entry => entry.id !== 0);
}

function makeSpeciesOverrides(species: EngineSpecies[], forms: Buffer, abilityNames: string[]) {
  const standard = Generations.get(9);
  const byId = new Map(species.map(entry => [entry.id, entry]));
  const formNames = new Map<number, string>();
  const formIds = new Set<number>();
  if (!forms.length || forms.length % 64) {
    throw new Error('form table: unexpected row values');
  }
  for (let offset = 0; offset < forms.length; offset += 2) {
    const value = forms.readUInt16LE(offset);
    if (!value) {
      continue;
    }
    // NEEDS_REVERSION is bit 15
    const id = value & 0x7FFF;
    const base = byId.get(Math.floor(offset / 64));
    if (!base || !byId.has(id)) {
      throw new Error(`form table: invalid species reference at byte ${offset}`);
    }
    formIds.add(id);
    const name = FORMS[base.name]?.[(offset % 64) / 2];
    if (name) {
      if (formNames.has(id) && formNames.get(id) !== name) {
        throw new Error(`species ${id} has conflicting form mappings`);
      }
      formNames.set(id, name);
    }
  }
  const ability = (id: number): AbilityName | '' => {
    if (!id) {
      return '';
    }
    const name = abilityNames[id]?.trim();
    const matched = name ? standard.abilities.get(toID(name)) : undefined;
    if (!matched) {
      console.warn(`ability ${id} (${name || 'missing name'}): unsupported.`);
    }
    return matched?.name || '';
  };
  const overrides: {[id: string]: SpeciesOverride} = {};
  for (const entry of species) {
    if (/^[-\s]+$/.test(entry.name) || entry.name === 'Egg' || entry.name === 'Bad Egg') {
      continue;
    }
    const name = formIds.has(entry.id)
      ? formNames.get(entry.id)
      : ALIASES[entry.name] || entry.name;
    const base = name ? standard.species.get(toID(name)) : undefined;
    if (!base) {
      console.warn(`species ${entry.id} (${entry.name}): unsupported species/form; skipped.`);
      continue;
    }
    const types = entry.typeIds.map(id => {
      if (!TYPES[id]) {
        throw new Error(`species ${entry.id}: unknown type ${id}`);
      }
      return TYPES[id];
    }).filter((type, index, all) => all.indexOf(type) === index);
    const patch: SpeciesOverride = {
      engineId: entry.id, engineIds: [entry.id], name: base.name,
      baseStats: entry.baseStats, types, weight: entry.weight,
      abilityIds: entry.abilityIds, hiddenAbilityId: entry.hiddenAbilityId,
      abilities: {
        0: ability(entry.abilityIds[0]),
        1: ability(entry.abilityIds[1]),
        H: ability(entry.hiddenAbilityId),
      },
    };
    const previous = overrides[base.id];
    if (previous) {
      // allow cosmetic forms to share one calc entry
      const comparable = (data: SpeciesOverride) => JSON.stringify([
        data.baseStats, data.types, data.weight, data.abilityIds, data.hiddenAbilityId,
      ]);
      if (!formNames.has(entry.id)) {
        throw new Error(`species ${previous.engineId} and ${entry.id} conflict for ${base.name}`);
      }
      if (comparable(previous) !== comparable(patch)) {
        continue;
      }
      previous.engineIds.push(entry.id);
    } else {
      overrides[base.id] = patch;
    }
  }
  return overrides;
}

export async function readSpecies(enginePath: string) {
  const [species, forms, abilityText] = await Promise.all([
    readSpeciesRecords(enginePath),
    readFile(join(enginePath, 'build', 'PokeFormDataTbl.bin')),
    readFile(join(enginePath, 'data', 'text', '720.txt'), 'utf8'),
  ]);
  return makeSpeciesOverrides(species, forms, abilityText.split(/\r?\n/));
}
