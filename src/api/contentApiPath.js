export default function contentApiPath(path, language) {
	const normalizedPath =
		path === '/'
			? '/'
			: `/${String(path).replace(/^\/+|\/+$/gu, '')}`;

	const locale = language?.locale;
	const defaultLocale = language?.defaultLocale;

	const prefix =
		locale &&
		defaultLocale &&
		locale !== defaultLocale
			? `/${encodeURIComponent(locale)}`
			: '';

	return `/api${prefix}${normalizedPath}`;
}
