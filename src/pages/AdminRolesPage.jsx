import { Fragment, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';

import { Button } from '../components/ui/button';
import { useBackofficeTranslation } from '../i18n/BackofficeI18n';
import {
	useAdminRoles,
	useCreateAdminRole,
	useUpdateAdminRole,
} from '../query/adminAccessQuery';

function selectedPermissionIds(permissions) {
	return permissions.map(({ id }) => id);
}

function PermissionChoices({ permissions, value, onChange }) {
	return (
		<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
			{permissions.map((permission) => (
				<label
					className="flex items-start gap-2 rounded-md border p-3"
					key={permission.id}
				>
					<input
						checked={value.includes(permission.id)}
						className="mt-1"
						type="checkbox"
						onChange={() =>
							onChange(
								value.includes(permission.id)
									? value.filter(
											(id) => id !== permission.id,
										)
									: [...value, permission.id],
							)
						}
					/>

					<span>
						<strong>{permission.code}</strong>
						{permission.description && (
							<span className="block text-xs text-muted-foreground">
								{permission.description}
							</span>
						)}
					</span>
				</label>
			))}
		</div>
	);
}

function CreateRoleForm({ permissions, onClose }) {
	const t = useBackofficeTranslation();
	const createRole = useCreateAdminRole();
	const [slug, setSlug] = useState('');
	const [label, setLabel] = useState('');
	const [permissionIds, setPermissionIds] = useState([]);
	const [message, setMessage] = useState('');

	async function submit(event) {
		event.preventDefault();
		setMessage('');

		try {
			const result = await createRole.mutateAsync({
				label,
				permissionIds,
				slug,
			});

			setMessage(
				result.body?.message ??
					(result.ok
						? t('roles.created')
						: t('roles.unableToSave')),
			);

			if (result.ok) {
				onClose();
			}
		} catch {
			setMessage(t('roles.unableToContact'));
		}
	}

	return (
		<form
			className="grid gap-4 rounded-lg border bg-card p-5"
			onSubmit={submit}
		>
			<div className="flex items-center justify-between gap-4">
				<h2 className="text-xl font-semibold">
					{t('roles.add')}
				</h2>

				<Button type="button" variant="outline" onClick={onClose}>
					{t('common.cancel')}
				</Button>
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<label className="grid gap-1">
					<span>{t('roles.column.name')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="100"
						required
						value={label}
						onChange={(event) => setLabel(event.target.value)}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('roles.slug')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="50"
						pattern="[a-z][a-z0-9-]{1,49}"
						required
						value={slug}
						onChange={(event) =>
							setSlug(
								event.target.value
									.toLowerCase()
									.replace(/[^a-z0-9-]/g, '-'),
							)
						}
					/>
				</label>
			</div>

			<fieldset className="grid gap-2">
				<legend className="font-medium">
					{t('roles.column.permissions')}
				</legend>
				<PermissionChoices
					permissions={permissions}
					value={permissionIds}
					onChange={setPermissionIds}
				/>
			</fieldset>

			<div className="flex flex-wrap items-center gap-3">
				<Button disabled={createRole.isPending} type="submit">
					{createRole.isPending
						? t('common.saving')
						: t('common.create')}
				</Button>

				{message && <p role="status">{message}</p>}
			</div>
		</form>
	);
}

function EditRoleForm({ role, permissions, onClose }) {
	const t = useBackofficeTranslation();
	const updateRole = useUpdateAdminRole();
	const [label, setLabel] = useState(role.label);
	const [permissionIds, setPermissionIds] = useState(
		selectedPermissionIds(role.permissions),
	);
	const [message, setMessage] = useState('');

	async function submit(event) {
		event.preventDefault();
		setMessage('');

		try {
			const result = await updateRole.mutateAsync({
				id: role.id,
				label,
				permissionIds,
			});

			setMessage(
				result.body?.message ??
					(result.ok
						? t('roles.updated')
						: t('roles.unableToSave')),
			);

			if (result.ok) {
				onClose();
			}
		} catch {
			setMessage(t('roles.unableToContact'));
		}
	}

	return (
		<form className="grid gap-4 p-4" onSubmit={submit}>
			<div className="grid gap-4 md:grid-cols-2">
				<label className="grid gap-1">
					<span>{t('roles.column.name')}</span>
					<input
						className="min-h-10 rounded-md border bg-background px-3"
						maxLength="100"
						required
						value={label}
						onChange={(event) => setLabel(event.target.value)}
					/>
				</label>

				<label className="grid gap-1">
					<span>{t('roles.slug')}</span>
					<input
						className="min-h-10 rounded-md border bg-muted px-3"
						disabled
						value={role.slug}
					/>
				</label>
			</div>

			<fieldset className="grid gap-2">
				<legend className="font-medium">
					{t('roles.column.permissions')}
				</legend>
				<PermissionChoices
					permissions={permissions}
					value={permissionIds}
					onChange={setPermissionIds}
				/>
			</fieldset>

			<div className="flex flex-wrap items-center gap-3">
				<Button disabled={updateRole.isPending} type="submit">
					{updateRole.isPending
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

export default function AdminRolesPage({ initialDirectory }) {
	const t = useBackofficeTranslation();
	const rolesQuery = useAdminRoles({
		initialData: initialDirectory,
	});
	const [search, setSearch] = useState('');
	const [creating, setCreating] = useState(false);
	const [editingId, setEditingId] = useState(null);

	const roles = rolesQuery.data?.roles ?? [];
	const permissions = rolesQuery.data?.permissions ?? [];

	const filteredRoles = useMemo(() => {
		const term = search.trim().toLowerCase();

		if (!term) {
			return roles;
		}

		return roles.filter((role) =>
			[
				role.label,
				role.slug,
				...role.permissions.flatMap((permission) => [
					permission.code,
					permission.description ?? '',
				]),
			].some((value) =>
				String(value).toLowerCase().includes(term),
			),
		);
	}, [roles, search]);

	return (
		<main className="grid gap-6 p-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div className="grid gap-1">
					<h1 className="text-4xl font-bold">
						{t('roles.title')}
					</h1>
					<p className="max-w-3xl text-muted-foreground">
						{t('roles.description')}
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
					{t('roles.add')}
				</Button>
			</header>

			{creating && (
				<CreateRoleForm
					permissions={permissions}
					onClose={() => setCreating(false)}
				/>
			)}

			<section className="rounded-lg border bg-card p-4">
				<label className="relative block max-w-md">
					<span className="sr-only">
						{t('roles.search')}
					</span>
					<Search
						aria-hidden="true"
						className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						className="min-h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm"
						placeholder={t('roles.search')}
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
				</label>
			</section>

			{rolesQuery.error && (
				<p role="alert">{rolesQuery.error.message}</p>
			)}

			<section className="overflow-hidden rounded-lg border bg-card">
				<div className="overflow-x-auto">
					<table className="w-full min-w-[56rem] border-collapse text-left text-sm">
						<thead className="border-b bg-muted/50">
							<tr>
								<th className="px-4 py-3" scope="col">
									{t('roles.column.name')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('roles.slug')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('roles.column.users')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('roles.column.permissions')}
								</th>
								<th className="px-4 py-3" scope="col">
									{t('roles.column.actions')}
								</th>
							</tr>
						</thead>

						<tbody>
							{filteredRoles.map((role) => (
								<Fragment key={role.id}>
									<tr className="border-b last:border-0">
										<td className="px-4 py-3 font-medium">
											{role.label}
										</td>
										<td className="px-4 py-3 font-mono text-xs">
											{role.slug}
										</td>
										<td className="px-4 py-3">
											{role.userCount}
										</td>
										<td className="px-4 py-3">
											{role.permissions.length}
										</td>
										<td className="px-4 py-3">
											<Button
												type="button"
												variant="outline"
												onClick={() => {
													setCreating(false);
													setEditingId(
														editingId === role.id ? null : role.id,
													);
												}}
											>
												{t('common.edit')}
											</Button>
										</td>
									</tr>

									{editingId === role.id && (
										<tr className="border-b bg-muted/20">
											<td colSpan="5">
												<EditRoleForm
													permissions={permissions}
													role={role}
													onClose={() => setEditingId(null)}
												/>
											</td>
										</tr>
									)}
								</Fragment>
							))}
						</tbody>
					</table>
				</div>

				{filteredRoles.length === 0 && (
					<p className="p-10 text-center text-muted-foreground">
						{t('roles.empty')}
					</p>
				)}
			</section>
		</main>
	);
}
