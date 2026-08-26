import { contentTypeRouteDefaults, normalizeContentLocale, normalizeContentRouteSegment } from '#shared/contentLanguages.js';
import { enabledPostTypes, getPostTypeRouteDefault } from '#shared/postTypes.js';

const routeTypes = Object.freeze(Object.keys(contentTypeRouteDefaults));
const reservedRouteSegments = new Set(['account', 'admin', 'api', 'assets', 'dev', 'media', 'omdn-admin', 'omdn-register', 'verify-email']);

function routesForLanguage(language) {
	return Object.fromEntries(
		enabledPostTypes.map((postType) => [
			postType.id,
			language.routes?.[postType.id] ?? getPostTypeRouteDefault(postType, language.locale),
		]),
	);
}

function normalizeStoredLanguage(language) {
	return { ...language, routes: routesForLanguage(language) };
}

function normalizeLanguage(language, index) {
	const locale = normalizeContentLocale(language?.locale);
	const label = String(language?.label ?? '').trim();
	const nativeName = String(language?.nativeName ?? '').trim();

	if (!locale) throw new TypeError(`Invalid locale at position ${index + 1}`);
	if (!label || label.length > 100) throw new TypeError(`Invalid language label for ${locale}`);
	if (!nativeName || nativeName.length > 100) throw new TypeError(`Invalid native language name for ${locale}`);

	const routes = {};
	for (const contentType of routeTypes) {
		const segment = normalizeContentRouteSegment(language?.routes?.[contentType]);
		if (!segment || segment.length > 120) throw new TypeError(`Invalid ${contentType} URL segment for ${locale}`);
		routes[contentType] = segment;
	}

	if (new Set(Object.values(routes)).size !== Object.values(routes).length) {
		throw new TypeError(`Content URL segments must be unique for ${locale}`);
	}

	return {
		active: Boolean(language.active),
		label,
		locale,
		nativeName,
		routes,
	};
}

export default function createContentLanguageService(repository) {
	async function list() {
		return (await repository.list()).map(normalizeStoredLanguage);
	}

	async function getPublicConfig() {
		const languages = await list();
		const defaultLanguage = languages.find((language) => language.default);
		if (!defaultLanguage) throw new Error('Content language configuration has no default language');
		return {
			defaultLocale: defaultLanguage.locale,
			languages: languages.filter((language) => language.active),
		};
	}

	async function resolvePublicLocale(requestedLocale = null) {
		const config = await getPublicConfig();
		if (requestedLocale === null || requestedLocale === undefined || requestedLocale === '') {
			return { ...config, locale: config.defaultLocale, prefixed: false };
		}
		const locale = normalizeContentLocale(requestedLocale);
		if (!locale) return null;
		const language = config.languages.find((candidate) => candidate.locale === locale);
		if (!language) return null;
		return {
			...config,
			locale,
			prefixed: locale !== config.defaultLocale,
			redirectToDefault: locale === config.defaultLocale,
		};
	}

	async function resolveCreationLocale(requestedLocale = null) {
		const config = await getPublicConfig();
		if (!requestedLocale) return config.defaultLocale;
		const locale = normalizeContentLocale(requestedLocale);
		if (!locale || !config.languages.some((language) => language.locale === locale)) {
			throw new RangeError('The selected content language is not active');
		}
		return locale;
	}

	async function update(settings, actorId) {
		if (!settings || !Array.isArray(settings.languages) || settings.languages.length === 0) {
			throw new TypeError('At least one content language is required');
		}
		const defaultLocale = normalizeContentLocale(settings.defaultLocale);
		if (!defaultLocale) throw new TypeError('Choose a valid default content language');
		const languages = settings.languages.map(normalizeLanguage);
		if (new Set(languages.map(({ locale }) => locale)).size !== languages.length) {
			throw new TypeError('Each content language can only appear once');
		}

		const locales = new Set(languages.map(({ locale }) => locale));
		for (const language of languages) {
			for (const segment of Object.values(language.routes)) {
				if (locales.has(segment) || reservedRouteSegments.has(segment)) {
					throw new TypeError(`Reserved content URL segment for ${language.locale}: ${segment}`);
				}
			}
		}

		const defaultLanguage = languages.find(({ locale }) => locale === defaultLocale);
		if (!defaultLanguage) throw new TypeError('The default language must be in the language list');
		if (!defaultLanguage.active) throw new TypeError('The default language must be active');
		if (!languages.some(({ active }) => active)) throw new TypeError('At least one content language must be active');

		return (await repository.update({ defaultLocale, languages }, actorId)).map(normalizeStoredLanguage);
	}

	return { getPublicConfig, list, resolveCreationLocale, resolvePublicLocale, update };
}
