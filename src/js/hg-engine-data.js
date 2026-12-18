function getHGEngineGeneration(base, data, speciesData) {
	var generation = Object.create(base);
	generation.moves = Object.create(base.moves);
	generation.moves.get = function (id) {
		var standard = base.moves.get(id);
		var patch = data.moves[id];
		if (!standard || !patch) {
			return standard;
		}
		var move = {};
		Object.keys(standard).forEach(function (key) { move[key] = standard[key]; });
		move.basePower = patch.basePower;
		move.type = patch.type;
		if (base.num >= 4) {
			move.category = patch.category;
		}
		return move;
	};
	generation.species = Object.create(base.species);
	generation.species.get = function (id) {
		var standard = base.species.get(id);
		var patch = speciesData && speciesData.species[id];
		if (!standard || !patch) {
			return standard;
		}
		var species = {};
		Object.keys(standard).forEach(function (key) { species[key] = standard[key]; });
		species.baseStats = {};
		Object.keys(patch.baseStats).forEach(function (stat) {
			species.baseStats[stat] = patch.baseStats[stat];
		});
		species.types = patch.types.slice();
		species.weightkg = patch.weight;
		species.abilities = {0: patch.abilities[0]};
		return species;
	};
	return generation;
}

function getHGEngineSpeciesTable(base, generation) {
	var species = {};
	Object.keys(base).forEach(function (name) {
		var entry = {};
		Object.keys(base[name]).forEach(function (key) { entry[key] = base[name][key]; });
		var data = generation.species.get(calc.toID(name));
		if (data) {
			entry.bs = {
				hp: data.baseStats.hp, at: data.baseStats.atk, df: data.baseStats.def,
				sa: data.baseStats.spa, sd: data.baseStats.spd, sp: data.baseStats.spe,
				sl: data.baseStats.spa
			};
			entry.types = data.types.slice();
			entry.weightkg = data.weightkg;
			entry.abilities = {0: data.abilities ? data.abilities[0] : ""};
		}
		species[name] = entry;
	});
	return species;
}

function getHGEngineMoveTable(base, generation) {
	var moves = {};
	Object.keys(base).forEach(function (name) {
		var move = {};
		Object.keys(base[name]).forEach(function (key) {
			move[key] = base[name][key];
		});
		var data = generation.moves.get(calc.toID(name));
		if (data) {
			move.bp = data.basePower;
			move.type = data.type;
			move.category = data.category;
		}
		moves[name] = move;
	});
	return moves;
}
