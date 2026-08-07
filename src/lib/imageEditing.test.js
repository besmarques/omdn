import { describe, expect, it } from 'vitest';
import { getRotatedSize } from './imageEditing';

describe('image editing helpers', () => {
	it('swaps rectangular dimensions for a quarter turn', () => {
		expect(getRotatedSize(1200, 800, 90)).toEqual({
			height: 1200,
			width: 800,
		});
	});

	it('keeps dimensions for a half turn', () => {
		expect(getRotatedSize(1200, 800, 180)).toEqual({
			height: 800,
			width: 1200,
		});
	});
});

