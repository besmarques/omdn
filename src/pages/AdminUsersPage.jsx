import { Fragment, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';

import { Button } from '../components/ui/button';
import { useBackofficeTranslation } from '../i18n/BackofficeI18n';
import {
	useAdminUsers,
	useCreateAdminUser,
	useUpdateAdminUser,
} from '../query/adminAccessQuery';

function selectedIds(roles) {
	return roles.map(({ id }) => id);
}

function RoleChoices({ roles, value, onChange }) {
	return (
		<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{roles.map((role) => (
				<label
					className="flex items-center gap-2 rounded-md border p-3"
					key={role.id}
				>
					<input
						checked={value.includes(role.id)}
						type="checkbox"
						onChange={() =>
							onChange(
								value.includes(role.id)
									? value.filter(
											(id) => id !== role.id,
										)
									: [...value, role.id],
							)
						}
					/>

					<span>
						<strong>{role.label}</strong>
						<span className="block text-xs text-muted-foreground">
							{role.slug}
						</span>
					</span>
				</label>
			))}
		</div>
	);
}

function CreateUserForm({ roles, onClose }) {
	const t = useBackofficeTranslation();
	const createUser = useCreateAdminUser();
	const [displayName, setDisplayName] = useState('');
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [roleIds, setRoleIds] = useState(
		roles.length > 0 ? [roles[0].id] : [],
	);
	const [status, setStatus] = useState('active');
	const [message, setMessage] = useState('');

	async function submit(event) {
		event.preventDefault();
		setMessage('');

		try {
			const result = await createUser.mutateAsync({
				displayName,
				email,
				password,
				roleIds,
				status,
			});

			setMessage(
				result.body?.message ??
					(result.ok
						? t('users.created')
						: t('users.unableToSave')),
			);

			if (result.ok) {
				onClose();
			}
		} catch {
			setMessage(t('users.unableToContact'));
		}
	}

	return (
		<form
			className="grid gap-4 rounded-lg border bg-card p-5"
			onSubmit={submit}
		>
			<div className="flex items-center justify-between gap-4">
				<h2 className="text-xl font-semibold">
					{t('users.add')}
				</h2>

				<Button type="button" variant="outline" onClick={onClose}>
					{t('common.cancel')}
				</Button>
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<label className="grid gap-1">
					<span>{t('users.column.name')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="100"
						required
						value={displayName}
						onChange={(event) =>
							setDisplayName(event.target.value)
						}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('users.column.email')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="254"
						required
						type="email"
						value={email}
						onChange={(event) =>
							setEmail(event.target.value)
						}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('users.password')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						minLength="15"
						maxLength="128"
						required
						type="password"
						value={password}
						onChange={(event) =>
							setPassword(event.target.value)
						}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('users.column.status')}</span>
					<select
						className="min-h-10 rounded-md border bg-background px-3"
						value={status}
						onChange={(event) =>
							setStatus(event.target.value)
						}
					>
						<option value="active">
							{t('users.status.active')}
						</option>
						<option value="blocked">
							{t('users.status.blocked')}
						</option>
					</select>
				</label>
			</div>

			<fieldset className="grid gap-2">
				<legend className="font-medium">
					{t('users.column.roles')}
				</legend>
				<RoleChoices
					roles={roles}
					value={roleIds}
					onChange={setRoleIds}
				/>
			</fieldset>

			<div className="flex items-center gap-3">
				<Button
					disabled={createUser.isPending || roleIds.length === 0}
					type="submit"
				>
					{createUser.isPending
						? t('common.saving')
						: t('common.create')}
				</Button>

				{message && <p role="status">{message}</p>}
			</div>
		</form>
	);
}

function EditUserForm({ user, roles, onClose }) {
	const t = useBackofficeTranslation();
	const updateUser = useUpdateAdminUser();
	const [displayName, setDisplayName] = useState(user.displayName);
	const [roleIds, setRoleIds] = useState(selectedIds(user.roles));
	const [status, setStatus] = useState(user.status);
	const [message, setMessage] = useState('');

	async function submit(event) {
		event.preventDefault();
		setMessage('');

		try {
			const result = await updateUser.mutateAsync({
				displayName,
				id: user.id,
				roleIds,
				status,
			});

			setMessage(
				result.body?.message ??
					(result.ok
						? t('users.updated')
						: t('users.unableToSave')),
			);

			if (result.ok) {
				onClose();
			}
		} catch {
			setMessage(t('users.unableToContact'));
		}
	}

	return (
		<form className="grid gap-4 p-4" onSubmit={submit}>
			<div className="grid gap-4 md:grid-cols-2">
				<label className="grid gap-1">
					<span>{t('users.column.name')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="100"
						required
						value={displayName}
						onChange={(event) =>
							setDisplayName(event.target.value)
						}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('users.column.status')}</span>
					<select
						className="min-h-10 rounded-md border bg-background px-3"
						value={status}
						onChange={(event) =>
							setStatus(event.target.value)
						}
					>
						<option value="pending">
							{t('users.status.pending')}
						</option>
						<option value="active">
							{t('users.status.active')}
						</option>
						<option value="blocked">
							{t('users.status.blocked')}
						</option>
					</select>
				</label>
			</div>

			<fieldset className="grid gap-2">
				<legend className="font-medium">
					{t('users.column.roles')}
				</legend>
				<RoleChoices
					roles={roles}
					value={roleIds}
					onChange={setRoleIds}
				/>
			</fieldset>

			<div className="flex flex-wrap items-center gap-3">
				<Button
					disabled={updateUser.isPending || roleIds.length === 0}
					type="submit"
				>
					{updateUser.isPending
						? t('common.saving')
						: t('common.save')}
				</Button>

				<Button type="button" variant="outline" onClick={onClose}>
					{t('common.cancel')}
				</Button>

				{message && <p role="status">{message}</p>}
			</div>
		</form>
	);
}

function formatDate(value) {
	if (!value) {
		return '—';
	}

	return new Intl.DateTimeFormat(undefined, {
		dateStyle: 'medium',
		timeStyle: 'short',
	}).format(new Date(value));
}

export default function AdminUsersPage({
	currentUserId,
	initialDirectory,
}) {
	const t = useBackofficeTranslation();
	const usersQuery = useAdminUsers({
		initialData: initialDirectory,
	});
	const [search, setSearch] = useState('');
	const [creating, setCreating] = useState(false);
	const [editingId, setEditingId] = useState(null);

	const users = usersQuery.data?.users ?? [];
	const roles = usersQuery.data?.roles ?? [];

	const filteredUsers = useMemo(() => {
		const term = search.trim().toLowerCase();

		if (!term) {
			return users;
		}

		return users.filter((user) =>
			[
				user.displayName,
				user.email,
				user.status,
				...user.roles.flatMap((role) => [
					role.label,
					role.slug,
				]),
			].some((value) =>
				String(value).toLowerCase().includes(term),
			),
		);
	}, [search, users]);

	return (
		<main className="grid gap-6 p-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div className="grid gap-1">
					<h1 className="text-4xl font-bold">
						{t('users.title')}
					</h1>
					<p className="max-w-3xl text-muted-foreground">
						{t('users.description')}
					</p>
				</div>

				<Button
					type="button"
					onClick={() => {
						setCreating((value) => !value);
						setEditingId(null);
					}}
				>
					<Plus aria-hidden="true" className="size-4" />
					{t('users.add')}
				</Button>
			</header>

			{creating && (
				<CreateUserForm
					roles={roles}
					onClose={() => setCreating(false)}
				/>
			)}

			<section className="rounded-lg border bg-card p-4">
				<label className="relative block max-w-md">
					<span className="sr-only">
						{t('users.search')}
					</span>
					<Search
						aria-hidden="true"
						className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						className="min-h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm"
						placeholder={t('users.search')}
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
				</label>
			</section>

			{usersQuery.error && (
				<p role="alert">{usersQuery.error.message}</p>
			)}

			<section className="overflow-hidden rounded-lg border bg-card">
				<div className="overflow-x-auto">
					<table className="w-full min-w-[60rem] border-collapse text-left text-sm">
						<thead className="border-b bg-muted/50">
							<tr>
								<th className="px-4 py-3" scope="col">
									{t('users.column.name')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('users.column.email')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('users.column.roles')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('users.column.status')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('users.column.lastLogin')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('users.column.actions')}
								</th>
							</tr>
						</thead>

						<tbody>
							{filteredUsers.map((user) => {
								const isCurrent = user.id === currentUserId;

								return (
									<Fragment key={user.id}>
										<tr className="border-b last:border-0">
											<td className="px-4 py-3 font-medium">
												{user.displayName}
												{isCurrent && (
													<span className="ml-2 text-xs text-muted-foreground">
														{t('users.you')}
													</span>
												)}
											</td>
											<td className="px-4 py-3">{user.email}</td>
											<td className="px-4 py-3">
												{user.roles.length > 0
													? user.roles.map(({ label }) => label).join(', ')
													: '—'}
											</td>
											<td className="px-4 py-3">
												{t(`users.status.${user.status}`)}
											</td>
											<td className="px-4 py-3">
												{formatDate(user.lastLoginAt)}
											</td>
											<td className="px-4 py-3">
												<Button
													disabled={isCurrent}
													type="button"
													variant="outline"
													onClick={() => {
														setCreating(false);
														setEditingId(
															editingId === user.id ? null : user.id,
														);
													}}
												>
													{isCurrent
														? t('users.manageInProfile')
														: t('common.edit')}
												</Button>
											</td>
										</tr>

										{editingId === user.id && (
											<tr className="border-b bg-muted/20">
												<td colSpan="6">
													<EditUserForm
														roles={roles}
														user={user}
														onClose={() => setEditingId(null)}
													/>
												</td>
											</tr>
										)}
									</Fragment>
								);
							})}
						</tbody>
					</table>
				</div>

				{filteredUsers.length === 0 && (
					<p className="p-10 text-center text-muted-foreground">
						{t('users.empty')}
					</p>
				)}
			</section>
		</main>
	);
}
