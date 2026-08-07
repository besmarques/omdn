import { data, redirect } from 'react-router';
import { localizeContentPath } from '#shared/contentLanguages.js';
import { applicationServicesContext } from '#framework/contexts';

export async function resolvePublicLanguage({ context, locale, unprefixedPath }) {
	const { contentLanguages } = context.get(applicationServicesContext);
	const resolved = await contentLanguages.resolvePublicLocale(locale ?? null);
	if (!resolved) throw data('Language not found', { status: 404 });
	if (resolved.redirectToDefault) throw redirect(unprefixedPath, 301);
	return resolved;
}

export function localizedPath(path, language) {
	return localizeContentPath(path, language.locale, language.defaultLocale);
}
