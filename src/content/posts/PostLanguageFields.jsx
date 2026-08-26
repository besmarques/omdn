import { useNavigate } from 'react-router';

import { getPostTypeManifest } from '#shared/postTypes.js';
import { Button } from '../../components/ui/button';
import { NativeSelect, NativeSelectOption } from '../../components/ui/native-select';
import { useBackofficeTranslation } from '../../i18n/BackofficeI18n';
import { useCreatePostTranslation } from '../../query/adminContentTypeQuery';

export function NewPostLanguageField({ languageConfig, locale, onLocaleChange }) {
	const t = useBackofficeTranslation();
	const languages = languageConfig?.languages ?? [];
	return (
		<fieldset className="grid gap-3 rounded-lg border p-4">
			<legend className="px-2 text-lg font-semibold">{t('post.language')}</legend>
			<label className="grid gap-2 text-sm font-medium" htmlFor="locale">
				{t('post.contentLanguage')}
				<NativeSelect id="locale" name="locale" value={locale} onChange={onLocaleChange}>
					{languages.map((language) => (
						<NativeSelectOption key={language.locale} value={language.locale}>
							{language.nativeName} ({language.locale})
						</NativeSelectOption>
					))}
				</NativeSelect>
			</label>
		</fieldset>
	);
}

export function PostTranslationsField({ contentType, post }) {
	const t = useBackofficeTranslation();
	const navigate = useNavigate();
	const mutation = useCreatePostTranslation(contentType, post.id);
	const languages = post.languageConfig?.languages ?? [];
	const translationsByLocale = new Map((post.translations ?? []).map((translation) => [translation.locale, translation]));
	const currentLanguage = languages.find((language) => language.locale === post.locale);

	async function createTranslation(locale) {
		const result = await mutation.mutateAsync(locale);
		if (result.ok) navigate(`/admin/${getPostTypeManifest(contentType).adminSegment}/${result.body.data.id}/edit`);
	}

	return (
		<fieldset className="grid gap-3 rounded-lg border p-4">
			<legend className="px-2 text-lg font-semibold">{t('post.translations')}</legend>
			<p className="text-sm">
				{t('post.currentLanguage')}: <strong>{currentLanguage?.nativeName ?? post.locale}</strong> ({post.locale})
			</p>
			<div className="grid gap-2">
				{languages.map((language) => {
					const translation = translationsByLocale.get(language.locale);
					if (translation) {
						return (
							<div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm" key={language.locale}>
								<div>
									<p className="font-medium">
										{language.nativeName} ({language.locale})
									</p>
									<p className="text-muted-foreground">
										{translation.trashed ? t('post.translationTrashed') : translation.status}
										{language.active ? '' : ` · ${t('post.languageInactive')}`} · {translation.title}
									</p>
								</div>
								{translation.id !== post.id && (
									<Button
										size="sm"
										type="button"
										variant="outline"
										onClick={() => navigate(`/admin/${getPostTypeManifest(contentType).adminSegment}/${translation.id}/edit`)}
									>
										{t('common.open')}
									</Button>
								)}
							</div>
						);
					}
					return (
						<div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm" key={language.locale}>
							<span>
								{language.nativeName} ({language.locale}){language.active ? '' : ` · ${t('post.languageInactive')}`}
							</span>
							{language.active && (
								<Button
									disabled={mutation.isPending}
									size="sm"
									type="button"
									variant="outline"
									onClick={() => createTranslation(language.locale)}
								>
									{t('post.createTranslation')}
								</Button>
							)}
						</div>
					);
				})}
			</div>
			{mutation.data && !mutation.data.ok && (
				<p className="text-sm text-destructive" role="alert">
					{mutation.data.body?.message ?? t('post.unableToCreateTranslation')}
				</p>
			)}
		</fieldset>
	);
}
