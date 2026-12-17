export function cgOption(self) {
	const choices = (self.controller?.cgs ?? []).map((cg) => ({
		id: String(cg.number),
		label: `${cg.number}: ${cg.name}`,
	}))
	return { id: 'cg', type: 'dropdown', label: 'CG', choices, default: choices[0]?.id ?? '1' }
}

export function runlevelOption(self) {
	const choices = (self.controller?.runlevels ?? []).map((r) => ({ id: r.id, label: `${r.name} (${r.id})` }))
	return {
		id: 'runlevel',
		type: 'dropdown',
		label: 'Runlevel',
		// No real runlevel by default, so a new button can't air something nobody picked
		choices: [{ id: '', label: 'Choose a runlevel' }, ...choices],
		default: '',
		minChoicesForSearch: 5,
	}
}
