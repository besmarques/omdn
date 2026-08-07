import { describe, expect, it } from 'vitest';
import { sanitizeFilename, sanitizeName } from './naming';

describe('shared naming utilities', () => {
	it('creates reusable safe names without accents, spaces, or special characters', () => {
		expect(sanitizeName('  Olá, São João & Café!!!  ')).toBe('ola-sao-joao-cafe');
	});

	it('sanitizes filenames while preserving their extension', () => {
		expect(sanitizeFilename('Bolo de Natal (Versão Final) 01.JPG')).toBe('bolo-de-natal-versao-final-01.jpg');
	});

	it('can force the real extension instead of trusting a supplied filename', () => {
		expect(sanitizeFilename('photo.exe', { extension: 'png' })).toBe('photo.png');
	});
});

