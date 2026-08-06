import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { useBackofficeTranslation } from '../i18n/BackofficeI18n';
import {
	useCurrentAccount,
	useUpdateCurrentAccountProfile,
} from '../query/currentAccountQuery';

export default function AdminProfilePage() {
	const t = useBackofficeTranslation();
	const { data: account } = useCurrentAccount();
	const updateProfile =
		useUpdateCurrentAccountProfile();

	const [displayName, setDisplayName] = useState(
		account.user.displayName ?? '',
	);

	const [backofficeLocale, setBackofficeLocale] =
		useState(account.backofficeLocale);

	const [errors, setErrors] = useState({});
	const [message, setMessage] = useState('');

	useEffect(() => {
		setDisplayName(account.user.displayName ?? '');
		setBackofficeLocale(account.backofficeLocale);
	}, [account]);

	async function handleSubmit(event) {
		event.preventDefault();
		setErrors({});
		setMessage('');

		const previousLocale = account.backofficeLocale;

		try {
			const result = await updateProfile.mutateAsync({
				backofficeLocale,
				displayName,
			});

			if (!result.ok) {
				setErrors(result.body?.errors ?? {});
				setMessage(
					result.body?.message ??
						t('profile.unableToSave'),
				);
				return;
			}

			if (
				result.body.data.backofficeLocale !==
				previousLocale
			) {
				globalThis.location.reload();
				return;
			}

			setMessage(
				result.body?.message ??
					t('profile.saved'),
			);
		} catch (error) {
			setMessage(
				error.message ||
					t('profile.unableToContact'),
			);
		}
	}

	return (
		<main className="grid gap-8 p-6">
			<header className="grid gap-2">
				<h1 className="text-4xl font-bold">
					{t('profile.title')}
				</h1>

				<p className="text-muted-foreground">
					{t('profile.description')}
				</p>
			</header>

			<form
				className="grid max-w-2xl gap-6"
				onSubmit={handleSubmit}
			>
				<fieldset className="grid gap-4 rounded-lg border p-4">
					<legend className="px-1 text-lg font-semibold">
						{t('profile.personalDetails')}
					</legend>

					<label className="grid gap-2">
						<span className="font-medium">
							{t('profile.displayName')}
						</span>

						<input
							className="h-10 rounded-md border bg-background px-3"
							maxLength="100"
							required
							value={displayName}
							onChange={(event) =>
								setDisplayName(
									event.target.value,
								)
							}
						/>

						{errors.displayName?.map((error) => (
							<span
								className="text-sm text-destructive"
								key={error}
							>
								{error}
							</span>
						))}
					</label>

					<label className="grid gap-2">
						<span className="font-medium">
							{t('profile.email')}
						</span>

						<input
							className="h-10 rounded-md border bg-muted px-3"
							disabled
							value={account.user.email}
						/>
					</label>

					<label className="grid gap-2">
						<span className="font-medium">
							{t('profile.language')}
						</span>

						<select
							className="h-10 rounded-md border bg-background px-3"
							value={backofficeLocale}
							onChange={(event) =>
								setBackofficeLocale(
									event.target.value,
								)
							}
						>
							<option value="en">English</option>
							<option value="pt">Português</option>
						</select>

						<span className="text-sm text-muted-foreground">
							{t('profile.languageHelp')}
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
					disabled={updateProfile.isPending}
					type="submit"
				>
					{updateProfile.isPending
						? t('profile.saving')
						: t('profile.save')}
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

			<section className="grid max-w-2xl gap-3 rounded-lg border p-4">
				<h2 className="text-2xl font-semibold">
					{t('profile.securityTitle')}
				</h2>

				<p className="text-muted-foreground">
					{t('profile.securityDescription')}
				</p>

				<Link
					className="w-fit underline"
					to="/admin/profile/security"
				>
					{t('profile.manageSecurity')}
				</Link>
			</section>
		</main>
	);
}
