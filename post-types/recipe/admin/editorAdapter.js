export function linesFromIngredients(items = []) {
	return items.map((item) => [item.quantity, item.unit, item.name].filter(Boolean).join(' | ')).join('\n');
}

export function parseIngredients(value) {
	return value
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line, index) => {
			const [quantity, unit, ...name] = line.split('|').map((part) => part.trim());
			return {
				id: `ingredient-${index + 1}`,
				name: name.join(' | '),
				...(quantity ? { quantity } : {}),
				...(unit ? { unit } : {}),
			};
		});
}

export function parseInstructions(value) {
	return value
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((text, index) => ({
			id: `step-${index + 1}`,
			text,
		}));
}

export function createEditorState(source = {}) {
	return {
		ingredients: linesFromIngredients(source.ingredients),
		instructions: (source.instructions ?? []).map(({ text }) => text).join('\n'),
	};
}

export function editorFieldProps({ setState, source, state }) {
	return {
		ingredients: state.ingredients,
		instructions: state.instructions,
		onIngredientsChange: (event) => setState((current) => ({ ...current, ingredients: event.target.value })),
		onInstructionsChange: (event) => setState((current) => ({ ...current, instructions: event.target.value })),
		values: source,
	};
}

export function buildEditPayload({ common, form, state }) {
	return {
		...common,
		cookMinutes: Number(form.get('cookMinutes')),
		difficulty: form.get('difficulty'),
		ingredients: parseIngredients(state.ingredients),
		instructions: parseInstructions(state.instructions),
		prepMinutes: Number(form.get('prepMinutes')),
		yield: {
			quantity: Number(form.get('yieldQuantity')),
			unit: form.get('yieldUnit'),
		},
	};
}

export function seoContent({ state }) {
	return `${state.ingredients}\n${state.instructions}`;
}
