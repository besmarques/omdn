import { z } from 'zod';

export function createEditorialSourceTools(kind, { structuredDataType = 'Article' } = {}) {
	const sourceSchema = z
		.object({
			description: z.string().trim().min(1).max(5000),
			descriptionHtml: z.string().trim().min(1).max(20000).optional(),
			kind: z.literal(kind),
			schemaVersion: z.literal(1),
			title: z.string().trim().min(1).max(200),
		})
		.strict();

	function parseSource(source) {
		return sourceSchema.parse(source);
	}

	function serializeSource(source) {
		return JSON.stringify(parseSource(source));
	}

	function derivePlainText(source) {
		const post = parseSource(source);
		return `${post.title}\n${post.description}`;
	}

	function createStructuredData(source, metadata = {}) {
		const post = parseSource(source);
		return {
			'@context': 'https://schema.org',
			'@type': structuredDataType,
			...(metadata.author ? { author: { '@type': 'Person', name: metadata.author } } : {}),
			...(metadata.datePublished ? { datePublished: metadata.datePublished } : {}),
			description: post.description,
			headline: post.title,
			...(metadata.images?.length ? { image: metadata.images } : {}),
			...(metadata.url ? { mainEntityOfPage: metadata.url, url: metadata.url } : {}),
		};
	}

	return Object.freeze({
		createStructuredData,
		derivePlainText,
		parseSource,
		serializeSource,
		sourceSchema,
	});
}
