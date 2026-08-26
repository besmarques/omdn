import { enabledPostTypes, getPostTypeManifest, getPostTypeRouteDefault } from './postTypes.js';

export const contentLocalePattern = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/u;
export const contentRouteSegmentPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export const contentTypeRouteDefaults = Object.freeze(
	Object.fromEntries(enabledPostTypes.map((postType) => [postType.id, postType.defaultRouteSegment])),
);

export function normalizeContentLocale(value) {
	if (typeof value !== 'string') return null;
	const locale = value.trim().toLowerCase();
	return contentLocalePattern.test(locale) ? locale : null;
}

export function normalizeContentRouteSegment(value) {
	if (typeof value !== 'string') return null;
	const segment = value.trim().toLowerCase();
	return contentRouteSegmentPattern.test(segment) ? segment : null;
}

export function contentLocalePrefix(locale, defaultLocale) {
	return locale === defaultLocale ? '' : `/${locale}`;
}

export function localizeContentPath(path, locale, defaultLocale) {
	const normalizedPath = path === '/' ? '/' : `/${String(path).replace(/^\/+|\/+$/gu, '')}`;
	const prefix = contentLocalePrefix(locale, defaultLocale);
	if (!prefix) return normalizedPath;
	return normalizedPath === '/' ? `${prefix}/` : `${prefix}${normalizedPath}`;
}

export function contentRouteSegment(language, contentType, locale = language?.locale) {
	const configuredLanguage = language?.languages?.find((candidate) => candidate.locale === locale);
	if (configuredLanguage?.routes?.[contentType]) return configuredLanguage.routes[contentType];
	return getPostTypeRouteDefault(getPostTypeManifest(contentType), locale);
}

export function localizedContentTypePath(language, contentType, slug = null, locale = language?.locale) {
	const segment = contentRouteSegment(language, contentType, locale);
	if (!segment) throw new TypeError(`Unknown content type route: ${contentType}`);
	const prefix = contentLocalePrefix(locale, language?.defaultLocale);
	const base = `${prefix}/${segment}`;
	return slug ? `${base}/${String(slug).replace(/^\/+|\/+$/gu, '')}` : base;
}

export function firstPathSegment(pathname) {
	return String(pathname).split('/').filter(Boolean)[0]?.toLowerCase() ?? null;
}
