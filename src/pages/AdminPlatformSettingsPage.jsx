import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import {
	usePlatformSettings,
	useUpdatePlatformSettings,
} from '../query/platformSettingsQuery';

function PlatformSettingsForm({ initialSettings }) {
	const updateSettings = useUpdatePlatformSettings();
	const [backofficeLocale, setBackofficeLocale] = useState(
		initialSettings.backofficeLocale,
	);
	const [message, setMessage] = useState('');
	const [errors, setErrors] = useState({});

	useEffect(() => {
		setBackofficeLocale(
			initialSettings.backofficeLocale,
		);
	}, [initialSettings.backofficeLocale]);

	async function handleSubmit(event) {
		event.preventDefault();
		setMessage('');
		setErrors({});

		try {
			const result = await updateSettings.mutateAsync({
				backofficeLocale,
			});

			if (!result.ok) {
				setErrors(result.body?.errors ?? {});
				setMessage(
					result.body?.message ??
						'Unable to save platform settings',
				);
				return;
			}

			globalThis.location.reload();
		} catch (error) {
			setMessage(
				error.message ||
					'Unable to contact the server',
			);
		}
	}

	return (
		<form
			className="grid max-w-2xl gap-6"
			onSubmit={handleSubmit}
		>
			<fieldset className="grid gap-3 rounded-lg border p-4">
				<legend className="px-1 text-lg font-semibold">
					Backoffice
				</legend>

				<label
					className="grid gap-2"
					htmlFor="backofficeLocale"
				>
					<span className="font-medium">
						Default language
					</span>

					<select
						className="h-10 rounded-md border bg-background px-3"
						id="backofficeLocale"
						name="backofficeLocale"
						value={backofficeLocale}
						onChange={(event) =>
							setBackofficeLocale(
								event.target.value,
							)
						}
					>
						<option value="en">English</option>
						<option value="pt">
							Português
						</option>
					</select>

					<span className="text-sm text-muted-foreground">
						This is the default language used by
						the administration area.
					</span>

					{errors.backofficeLocale?.map(
						(error) => (
							<span
								className="text-sm text-destructive"
								key={error}
							>
								{error}
							</span>
						),
					)}
				</label>
			</fieldset>

			<button
				className="w-fit rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
				disabled={updateSettings.isPending}
				type="submit"
			>
				{updateSettings.isPending
					? 'Saving…'
					: 'Save settings'}
			</button>

			{message && (
				<p
					role={
						Object.keys(errors).length > 0
							? 'alert'
							: 'status'
					}
				>
					{message}
				</p>
			)}
		</form>
	);
}

export default function AdminPlatformSettingsPage({ initialSettings }) {
	const settings = usePlatformSettings({ initialData: initialSettings });

	if (settings.isPending) {
		return (
			<main className="grid gap-4 p-6">
				<h1 className="text-4xl font-bold">
					Settings
				</h1>

				<p>Loading…</p>
			</main>
		);
	}

	if (settings.error) {
		return (
			<main className="grid gap-4 p-6">
				<h1 className="text-4xl font-bold">
					Settings
				</h1>

				<p role="alert">
					{settings.error.message}
				</p>
			</main>
		);
	}

	return (
		<main className="grid gap-8 p-6">
			<div className="grid gap-2">
				<h1 className="text-4xl font-bold">
					Settings
				</h1>

				<p className="text-muted-foreground">
					Configure global platform and backoffice
					options.
				</p>
			</div>

			<PlatformSettingsForm
				initialSettings={settings.data}
			/>

			<section className="grid gap-2">
				<h2 className="text-2xl font-semibold">
					Other settings
				</h2>

				<Link
					className="w-fit underline"
					to="/admin/settings/media"
				>
					Media settings
				</Link>
			</section>
		</main>
	);
}
