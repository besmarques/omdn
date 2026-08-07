import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';

import { describe, expect, it } from 'vitest';

import SiteHeader from './SiteHeader';
import createQueryClient from '../query/createQueryClient';

const language = {
	defaultLocale: 'pt',
	languages: [
		{ locale: 'pt', routes: { article: 'artigos', recipe: 'receitas' } },
		{ locale: 'en', routes: { article: 'articles', recipe: 'recipes' } },
	],
	locale: 'pt',
};

function renderHeader(currentLanguage = language) {
	return renderToStaticMarkup(
		<QueryClientProvider client={createQueryClient()}>
			<MemoryRouter>
				<SiteHeader language={currentLanguage} />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

describe('site header', () => {
	it('uses localized public content routes', () => {
		const html = renderHeader();

		expect(html).toContain('Home');
		expect(html).toContain('href="/receitas"');
		expect(html).toContain('Receitas');
		expect(html).toContain('href="/artigos"');
		expect(html).toContain('Artigos');
	});

	it('adds the locale folder and translated route segment outside the default language', () => {
		const html = renderHeader({ ...language, locale: 'en' });

		expect(html).toContain('href="/en/recipes"');
		expect(html).toContain('href="/en/articles"');
	});

	it('keeps authentication and account controls out of the public header', () => {
		const html = renderHeader();

		expect(html).not.toContain('Login');
		expect(html).not.toContain('Register');
		expect(html).not.toContain('/omdn-admin');
		expect(html).not.toContain('/omdn-register');
		expect(html).not.toContain('Account security');
		expect(html).not.toContain('Logout');
	});
});
