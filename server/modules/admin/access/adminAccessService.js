import argon2 from 'argon2';

const argonOptions = {
	memoryCost: 19456,
	parallelism: 1,
	timeCost: 2,
	type: argon2.argon2id,
};

export default function createAdminAccessService(repository) {
	async function createUser(input, actorUserId) {
		const passwordHash = await argon2.hash(
			input.password,
			argonOptions,
		);

		return repository.createUser(
			{
				...input,
				passwordHash,
			},
			actorUserId,
		);
	}

	return Object.freeze({
		createRole: repository.createRole,
		createUser,
		listRoles: repository.listRoles,
		listUsers: repository.listUsers,
		updateRole: repository.updateRole,
		updateUser: repository.updateUser,
	});
}
