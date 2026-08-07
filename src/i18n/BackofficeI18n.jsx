import { createContext, useContext, useMemo } from 'react';

import en from './locales/en';
import pt from './locales/pt';

const dictionaries = Object.freeze({
	en,
	pt,
});

const supportedLocales = new Set(Object.keys(dictionaries));

const BackofficeI18nContext = createContext(
	Object.freeze({
		locale: 'en',
		t: (key) => en[key] ?? key,
	}),
);

// eslint-disable-next-line react-refresh/only-export-components
export function normalizeBackofficeLocale(locale) {
	return supportedLocales.has(locale) ? locale : 'en';
}

export function BackofficeI18nProvider({ children, locale }) {
	const normalizedLocale = normalizeBackofficeLocale(locale);

	const value = useMemo(() => {
		const dictionary = dictionaries[normalizedLocale];

		return Object.freeze({
			locale: normalizedLocale,

			t(key) {
				return dictionary[key] ?? en[key] ?? key;
			},
		});
	}, [normalizedLocale]);

	return <BackofficeI18nContext.Provider value={value}>{children}</BackofficeI18nContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBackofficeI18n() {
	return useContext(BackofficeI18nContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBackofficeTranslation() {
	return useBackofficeI18n().t;
}
