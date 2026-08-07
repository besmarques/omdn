export default function createJobRegistry(handlers = {}) {
	const registered = new Map(Object.entries(handlers));

	return Object.freeze({
		get(type) {
			return registered.get(type) ?? null;
		},
	});
}
