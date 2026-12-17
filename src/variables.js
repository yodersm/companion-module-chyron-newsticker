export function getVariableDefinitions(self) {
	const definitions = {}
	for (const { number, name } of self.controller?.cgs ?? []) {
		definitions[`cg_${number}_name`] = { name: `CG ${number}: name` }
		definitions[`cg_${number}_state`] = { name: `${name}: playing, paused, stopping, idle or unknown` }
		definitions[`cg_${number}_runlevel`] = { name: `${name}: runlevel last started from Companion` }
	}
	return definitions
}

export function getVariableValues(self) {
	const values = {}
	for (const { number, name } of self.controller?.cgs ?? []) {
		const { state, runlevel } = self.controller.status.get(number)
		values[`cg_${number}_name`] = name
		values[`cg_${number}_state`] = state
		values[`cg_${number}_runlevel`] = runlevel === null ? '' : (self.controller.runlevelName(runlevel) ?? runlevel)
	}
	return values
}
