import { createHash } from 'node:crypto';

import { derivePostDescriptionText, sanitizePostDescriptionHtml } from '#content/posts/postDescriptionSanitizer.server.js';
import { normalizeSeoInput } from '#content/seo/seoSchema.js';
import createPostRepository from '#server/modules/admin/posts/createPostRepository';
import slugifyPostTitle from '#server/modules/admin/posts/slugifyPostTitle';
import createPublicPostRepository from '#server/modules/content/posts/publicPostRepository';
import createPublicPostService from '#server/modules/content/posts/publicPostService';
import { createEditorialPostSchema } from './createSchema.js';

function createController(manifest, createPost) {
	const singular = manifest.labels?.en?.singular ?? manifest.id;
	const plural = manifest.labels?.en?.plural ?? `${singular}s`;
	return async function create(req, res, next) {
		const validation = createEditorialPostSchema.safeParse(req.body);
		if (!validation.success) {
			return res.status(400).json({
				status: false,
				message: `Invalid ${singular.toLowerCase()} data`,
				errors: validation.error.flatten().fieldErrors,
			});
		}
		if (
			validation.data.publication !== 'draft' &&
			!req.auth.permissions.some((permission) => ['posts.publish_own', 'posts.publish_all'].includes(permission))
		) {
			return res.status(403).json({
				status: false,
				message: `You do not have permission to publish or schedule ${plural.toLowerCase()}`,
			});
		}
		try {
			const post = await createPost(validation.data, {
				displayName: req.auth.user.display_name,
				id: req.auth.user.id,
			});
			return res.status(201).json({ status: true, data: post });
		} catch (error) {
			if (error instanceof RangeError || error instanceof TypeError) {
				return res.status(400).json({ status: false, message: error.message });
			}
			if (error.code === 'ER_DUP_ENTRY') {
				return res.status(409).json({ status: false, message: `That ${singular.toLowerCase()} slug is already in use` });
			}
			return next(error);
		}
	};
}

function createService(manifest, sourceTools, repository, { languages = null, now = () => new Date() } = {}) {
	const singular = manifest.labels?.en?.singular ?? manifest.id;
	return async function createEditorialPost(input, actor) {
		const descriptionHtml = sanitizePostDescriptionHtml(input.descriptionHtml);
		const source = sourceTools.parseSource({
			description: derivePostDescriptionText(descriptionHtml),
			descriptionHtml,
			kind: manifest.id,
			schemaVersion: 1,
			title: input.title,
		});
		const slug = input.slug || slugifyPostTitle(source.title);
		const publishAt = input.publishAt ? new Date(input.publishAt) : null;
		if (!slug) throw new TypeError(`${singular} title must contain letters or numbers when no slug is provided`);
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
			plainText: sourceTools.derivePlainText(source),
			publication: input.publication,
			publishAt,
			slug,
			source,
			seo: normalizeSeoInput(input.seo, {
				description: source.description,
				title: `${source.title} | O Melhor do Natal`,
			}),
			sourceHash: createHash('sha256').update(sourceTools.serializeSource(source)).digest(),
		});
	};
}

export default function createEditorialServerDefinition(manifest, sourceTools) {
	return Object.freeze({
		manifest,
		createSchema: createEditorialPostSchema,
		createAdminController(db, { languages }) {
			const repository = createPostRepository(db, {
				contentType: manifest.id,
				templateKey: manifest.presentation.templateKey,
			});
			return createController(manifest, createService(manifest, sourceTools, repository, { languages }));
		},
		createEditNormalizer({ languages }) {
			return createService(manifest, sourceTools, async (record) => record, { languages });
		},
		createPublicService(db, { languages }) {
			return createPublicPostService(createPublicPostRepository(db, { contentType: manifest.id }), {
				languages,
				parseSource: sourceTools.parseSource,
			});
		},
	});
}
