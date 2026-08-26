import { createHash } from 'node:crypto';
import { deriveArticlePlainText, parseArticleSource, serializeArticleSource } from '#post-types/article/schema.js';
import { derivePostDescriptionText, sanitizePostDescriptionHtml } from '#content/posts/postDescriptionSanitizer.server.js';
import { normalizeSeoInput } from '#content/seo/seoSchema.js';
import slugifyPostTitle from '#server/modules/admin/posts/slugifyPostTitle';

export default function createArticleService(repository, { languages = null, now = () => new Date() } = {}) {
	return async function createArticle(input, actor) {
		const descriptionHtml = sanitizePostDescriptionHtml(input.descriptionHtml);
		const source = parseArticleSource({
			description: derivePostDescriptionText(descriptionHtml),
			descriptionHtml,
			kind: 'article',
			schemaVersion: 1,
			title: input.title,
		});
		const slug = input.slug || slugifyPostTitle(source.title);
		const publishAt = input.publishAt ? new Date(input.publishAt) : null;
		if (!slug) throw new TypeError('Article title must contain letters or numbers when no slug is provided');
		if (publishAt && publishAt <= now()) throw new RangeError('Scheduled publication must be in the future');
		const locale = languages ? await languages.resolveCreationLocale(input.locale) : (input.locale ?? 'pt');
		return repository({
			actor,
			categoryId: input.categoryId,
			tagIds: input.tagIds,
			createdAt: now(),
			excerpt: input.excerpt || source.description,
			isPillar: input.isPillar,
			locale,
			media: input.media,
			plainText: deriveArticlePlainText(source),
			publication: input.publication,
			publishAt,
			slug,
			source,
			seo: normalizeSeoInput(input.seo, { description: source.description, title: `${source.title} | O Melhor do Natal` }),
			sourceHash: createHash('sha256').update(serializeArticleSource(source)).digest(),
		});
	};
}
