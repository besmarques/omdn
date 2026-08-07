import { RouterContextProvider } from 'react-router';

import { describe, expect, it } from 'vitest';

import { applicationServicesContext, principalContext } from '#framework/contexts';

import { loader } from './admin-recipe-new';

const languageConfig = {
	defaultLocale: 'pt',
	languages: [{ active: true, locale: 'pt', nativeName: 'Português' }],
};

function contextWithPermissions(permissions) {
	const context = new RouterContextProvider();
	context.set(principalContext, { authenticated: true, permissions });
	context.set(applicationServicesContext, {
		contentLanguages: { getPublicConfig: async () => languageConfig },
	});
	return context;
}

describe('admin recipe creation route', () => {
	it('allows creators and exposes their publish capability and languages', async () => {
		await expect(loader({ context: contextWithPermissions(['posts.create']) })).resolves.toEqual({
			canPublish: false,
			languageConfig,
		});
		await expect(loader({ context: contextWithPermissions(['posts.create', 'posts.publish_all']) })).resolves.toEqual({
			canPublish: true,
			languageConfig,
		});
	});

	it('redirects an account without recipe creation permission to the dashboard', async () => {
		for (const permissions of [[], ['users.manage']]) {
			await expect(loader({ context: contextWithPermissions(permissions) })).rejects.toSatisfy(
				(error) => error instanceof Response && error.status === 302 && error.headers.get('Location') === '/admin',
			);
		}
	});
});
