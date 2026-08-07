function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeName(
	value,
	{
		fallback = 'item',
		lowercase = true,
		maxLength = 120,
		separator = '-',
	} = {},
) {
	const safeSeparator = String(separator || '-').slice(0, 1) || '-';
	const escapedSeparator = escapeRegExp(safeSeparator);

	let normalized = String(value ?? '')
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/ß/gu, 'ss')
		.replace(/æ/gu, 'ae')
		.replace(/œ/gu, 'oe')
		.replace(/ø/gu, 'o')
		.replace(/đ/gu, 'd')
		.replace(/ł/gu, 'l');

	if (lowercase) {
		normalized = normalized.toLowerCase();
	}

	normalized = normalized
		.replace(/[^a-zA-Z0-9]+/g, safeSeparator)
		.replace(new RegExp(`${escapedSeparator}+`, 'g'), safeSeparator)
		.replace(new RegExp(`^${escapedSeparator}|${escapedSeparator}$`, 'g'), '');

	const limit = Math.max(1, Number(maxLength) || 120);
	normalized = normalized.slice(0, limit).replace(new RegExp(`${escapedSeparator}$`), '');

	if (normalized) {
		return normalized;
	}

	const safeFallback = String(fallback ?? 'item')
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/[^a-zA-Z0-9]+/g, safeSeparator)
		.replace(new RegExp(`${escapedSeparator}+`, 'g'), safeSeparator)
		.replace(new RegExp(`^${escapedSeparator}|${escapedSeparator}$`, 'g'), '')
		.slice(0, limit);

	return lowercase ? (safeFallback || 'item').toLowerCase() : safeFallback || 'item';
}

export function sanitizeFilename(
	value,
	{
		extension,
		fallback = 'file',
		maxLength = 255,
		separator = '-',
	} = {},
) {
	const source = String(value ?? '').trim();
	const dotIndex = source.lastIndexOf('.');
	const sourceBase = dotIndex > 0 ? source.slice(0, dotIndex) : source;
	const sourceExtension = dotIndex > 0 ? source.slice(dotIndex + 1) : '';
	const cleanedExtension = sanitizeName(extension ?? sourceExtension, {
		fallback: '',
		maxLength: 16,
		separator: '',
	});

	const extensionLength = cleanedExtension ? cleanedExtension.length + 1 : 0;
	const baseMaxLength = Math.max(1, maxLength - extensionLength);
	const cleanedBase = sanitizeName(sourceBase, {
		fallback,
		maxLength: baseMaxLength,
		separator,
	});

	return cleanedExtension ? `${cleanedBase}.${cleanedExtension}` : cleanedBase;
}

