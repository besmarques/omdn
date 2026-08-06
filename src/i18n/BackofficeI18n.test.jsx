import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
	BackofficeI18nProvider,
	normalizeBackofficeLocale,
	useBackofficeI18n,
} from './BackofficeI18n';

function Example() {
	const { locale, t } = useBackofficeI18n();

	return (
		<p>
			{locale}:{t('admin.dashboard')}
		</p>
	);
}

describe('backoffice i18n', () => {
	it('renders Portuguese translations', () => {
		const html = renderToStaticMarkup(
			<BackofficeI18nProvider locale="pt">
				<Example />
			</BackofficeI18nProvider>,
		);

		expect(html).toContain('pt:Painel');
	});

	it('falls back to English', () => {
		const html = renderToStaticMarkup(
			<BackofficeI18nProvider locale="unknown">
				<Example />
			</BackofficeI18nProvider>,
		);

		expect(html).toContain('en:Dashboard');
	});

	it('normalizes unsupported locales', () => {
		expect(normalizeBackofficeLocale('pt')).toBe('pt');
		expect(normalizeBackofficeLocale('fr')).toBe('en');
	});
});
