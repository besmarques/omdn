import { useMemo, useState } from 'react';

import { enabledPostTypes, getPostTypeLabel, getPostTypeRouteDefault } from '#shared/postTypes.js';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { NativeSelect, NativeSelectOption } from '../components/ui/native-select';
import { useBackofficeI18n } from '../i18n/BackofficeI18n';
import { useContentLanguages, useUpdateContentLanguages } from '../query/contentLanguageQuery';

function routesForLocale(locale, routes = {}) {
	return Object.fromEntries(
		enabledPostTypes.map((postType) => [postType.id, routes[postType.id] ?? getPostTypeRouteDefault(postType, locale) ?? '']),
	);
}

function emptyLanguage() {
	return {
		active: false,
		label: '',
		locale: '',
		nativeName: '',
		routes: routesForLocale(''),
	};
}

function editableLanguage(language) {
	return {
		active: Boolean(language.active),
		label: language.label ?? '',
		locale: language.locale ?? '',
		nativeName: language.nativeName ?? '',
		routes: routesForLocale(language.locale, language.routes),
	};
}

function languageDraft(data) {
	return {
		defaultLocale: data?.defaultLocale ?? '',
		languages: data?.languages?.map(editableLanguage) ?? [],
	};
}

export default function AdminLanguagesPage() {
	const { locale: backofficeLocale, t } = useBackofficeI18n();
	const query = useContentLanguages();
	const mutation = useUpdateContentLanguages();
	const serverDraft = useMemo(() => languageDraft(query.data), [query.data]);
	const [draft, setDraft] = useState(null);
	const [message, setMessage] = useState('');
	const languages = draft?.languages ?? serverDraft.languages;
	const defaultLocale = draft?.defaultLocale ?? serverDraft.defaultLocale;
	const activeLanguages = useMemo(() => languages.filter((language) => language.active && language.locale), [languages]);

	function updateDraft(update) {
		setDraft((current) => update(current ?? serverDraft));
	}

	function setLanguages(update) {
		updateDraft((current) => ({
			...current,
			languages: typeof update === 'function' ? update(current.languages) : update,
		}));
	}

	function setDefaultLocale(value) {
		updateDraft((current) => ({ ...current, defaultLocale: value }));
	}

	function updateLanguage(index, field, value) {
		setLanguages((current) =>
			current.map((language, languageIndex) => (languageIndex === index ? { ...language, [field]: value } : language)),
		);
	}

	function updateLocale(index, value) {
		const normalized = value.toLowerCase();
		setLanguages((current) =>
			current.map((language, languageIndex) =>
				languageIndex === index
					? {
							...language,
							locale: normalized,
							routes: Object.fromEntries(
								enabledPostTypes.map((postType) => [
									postType.id,
									language.routes?.[postType.id] || getPostTypeRouteDefault(postType, normalized) || '',
								]),
							),
						}
					: language,
			),
		);
	}

	function updateRoute(index, contentType, value) {
		setLanguages((current) =>
			current.map((language, languageIndex) =>
				languageIndex === index
					? { ...language, routes: { ...language.routes, [contentType]: value.toLowerCase() } }
					: language,
			),
		);
	}

	async function save(event) {
		event.preventDefault();
		setMessage('');
		const result = await mutation.mutateAsync({ defaultLocale, languages });
		setMessage(result.ok ? t('languages.saved') : (result.body?.message ?? t('languages.unableToSave')));
	}

	if (query.isPending)
		return (
			<main className="p-6">
				<p>{t('languages.loading')}</p>
			</main>
		);
	if (query.error)
		return (
			<main className="p-6">
				<p role="alert">{query.error.message}</p>
			</main>
		);

	return (
		<main className="mx-auto max-w-5xl p-6">
			<h1 className="text-4xl font-bold">{t('languages.title')}</h1>
			<p className="mt-2 text-muted-foreground">{t('languages.description')}</p>

			<form className="mt-8 grid gap-6" onSubmit={save}>
				<section className="grid gap-3 rounded-lg border p-4">
					<label className="grid gap-2 text-sm font-medium" htmlFor="defaultLocale">
						{t('languages.default')}
						<NativeSelect id="defaultLocale" value={defaultLocale} onChange={(event) => setDefaultLocale(event.target.value)}>
							{activeLanguages.map((language) => (
								<NativeSelectOption key={language.locale} value={language.locale}>
									{language.nativeName || language.label} ({language.locale})
								</NativeSelectOption>
							))}
						</NativeSelect>
					</label>
					<p className="text-sm text-muted-foreground">{t('languages.defaultHelp')}</p>
				</section>

				<section className="grid gap-3 rounded-lg border p-4">
					<div className="flex items-center justify-between gap-4">
						<h2 className="text-lg font-semibold">{t('languages.available')}</h2>
						<Button type="button" variant="outline" onClick={() => setLanguages((current) => [...current, emptyLanguage()])}>
							{t('languages.add')}
						</Button>
					</div>

					<div className="grid gap-4">
						{languages.map((language, index) => (
							<div className="grid gap-4 rounded-md border p-4" key={`${language.locale || 'new'}-${index}`}>
								<div className="grid gap-3 md:grid-cols-[8rem_1fr_1fr_auto] md:items-end">
									<label className="grid gap-1 text-sm">
										{t('languages.code')}
										<Input
											value={language.locale}
											placeholder="en"
											disabled={Boolean(query.data?.languages?.some((saved) => saved.locale === language.locale))}
											onChange={(event) => updateLocale(index, event.target.value)}
										/>
									</label>
									<label className="grid gap-1 text-sm">
										{t('languages.label')}
										<Input value={language.label} onChange={(event) => updateLanguage(index, 'label', event.target.value)} />
									</label>
									<label className="grid gap-1 text-sm">
										{t('languages.nativeName')}
										<Input value={language.nativeName} onChange={(event) => updateLanguage(index, 'nativeName', event.target.value)} />
									</label>
									<label className="flex min-h-8 items-center gap-2 text-sm">
										<input
											type="checkbox"
											checked={language.active}
											disabled={language.locale === defaultLocale}
											onChange={(event) => updateLanguage(index, 'active', event.target.checked)}
										/>
										{t('languages.active')}
									</label>
								</div>

								<div className="grid gap-3 rounded-md bg-muted/40 p-3 md:grid-cols-2">
									{enabledPostTypes.map((postType) => (
										<label className="grid gap-1 text-sm" key={postType.id}>
											{getPostTypeLabel(postType, backofficeLocale, 'singular')} URL segment
											<div className="flex items-center gap-2">
												<span className="text-muted-foreground">/</span>
												<Input
													value={language.routes?.[postType.id] ?? ''}
													placeholder={getPostTypeRouteDefault(postType, language.locale) ?? postType.defaultRouteSegment}
													onChange={(event) => updateRoute(index, postType.id, event.target.value)}
												/>
											</div>
										</label>
									))}
								</div>
							</div>
						))}
					</div>
				</section>

				<div className="flex items-center gap-3">
					<Button disabled={mutation.isPending || !defaultLocale} type="submit">
						{mutation.isPending ? t('common.saving') : t('common.save')}
					</Button>
					{message && <p role="status" className="text-sm">{message}</p>}
				</div>
			</form>
		</main>
	);
}
