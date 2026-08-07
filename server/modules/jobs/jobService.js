export default function createJobService(repository, notifications) {
	async function enqueue(input) {
		const job = await repository.create({
			createdByUserId: input.createdByUserId ?? null,
			groupKey: input.groupKey ?? null,
			maxAttempts: input.maxAttempts ?? 5,
			payload: input.payload ?? {},
			progressTotal: input.progressTotal ?? null,
			state: input.state ?? {},
			type: input.type,
		});

		if (input.notification) {
			const notification = await notifications.create({
				...input.notification,
				metadata: { ...(input.notification.metadata ?? {}), jobId: job.id },
				userId: input.notification.userId ?? input.createdByUserId ?? null,
			});
			await repository.attachNotification(job.id, notification.id);
			job.notificationId = notification.id;
		}

		return job;
	}

	return { enqueue };
}
