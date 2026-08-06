import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';

import { describe, expect, it } from 'vitest';

import SiteHeader from './SiteHeader';
import createQueryClient from '../query/createQueryClient';

function renderHeader() {
	return renderToStaticMarkup(
		<QueryClientProvider client={createQueryClient()}>
			<MemoryRouter>
				<SiteHeader />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

describe('site header', () => {
	it('shows the public content navigation', () => {
		const html = renderHeader();

		expect(html).toContain('Home');
		expect(html).toContain('href="/recipes"');
		expect(html).toContain('Receitas');
		expect(html).toContain('href="/articles"');
		expect(html).toContain('Artigos');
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
