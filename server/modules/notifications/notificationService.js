const audiences = new Set(['public', 'authenticated', 'admin', 'user']);
const severities = new Set(['info', 'success', 'warning', 'error']);

function cleanText(value, maximum, field) {
	const text = String(value ?? '').trim();
	if (!text || text.length > maximum) {
		throw new RangeError(`Invalid notification ${field}`);
	}
	return text;
}

export default function createNotificationService(repository) {
	async function create(input) {
		if (!audiences.has(input.audience)) throw new RangeError('Invalid notification audience');
		if (!severities.has(input.severity ?? 'info')) throw new RangeError('Invalid notification severity');
		if (input.audience === 'user' && !input.userId) throw new RangeError('User notifications require a user');

		return repository.create({
			actionUrl: input.actionUrl ?? null,
			audience: input.audience,
			dismissible: input.dismissible !== false,
			expiresAt: input.expiresAt ?? null,
			message: cleanText(input.message, 10_000, 'message'),
			metadata: input.metadata ?? null,
			severity: input.severity ?? 'info',
			title: cleanText(input.title, 255, 'title'),
			userId: input.userId ?? null,
		});
	}

	async function update(id, changes) {
		const { reopen = false, ...storedChanges } = changes;
		const updated = await repository.update(id, storedChanges);
		if (updated && reopen) await repository.resetState(id);
		return updated;
	}

	return {
		create,
		list: (userId = null) => repository.listVisible(userId),
		mark: (notificationId, userId, state) => repository.mark(notificationId, userId, state),
		markAllRead: (userId) => repository.markAllRead(userId),
		update,
	};
}
