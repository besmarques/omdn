import { describe, expect, it } from 'vitest';

import { headers as authHeaders } from './auth-layout';
import { headers as publicHeaders } from './public-layout';

describe('route layout cache policies', () => {
	it('forwards the public loader cache headers', () => {
		const loaderHeaders = new Headers({
			'Cache-Control':
				'public, max-age=0, must-revalidate',
			Vary: 'Cookie',
		});

		const result = publicHeaders({ loaderHeaders });

		expect(result.get('Cache-Control')).toBe(
			'public, max-age=0, must-revalidate',
		);
		expect(result.get('Vary')).toBe('Cookie');
	});

	it('prevents authentication pages from being stored', () => {
		expect(authHeaders()).toEqual({
			'Cache-Control': 'private, no-store',
		});
	});
});
