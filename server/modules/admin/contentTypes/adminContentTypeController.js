import { z } from 'zod';

import { getServerPostType } from '#post-types/serverRegistry.js';

const categorySchema = z
	.object({
		description: z.string().trim().max(2000).optional(),
		name: z.string().trim().min(1).max(120),
		slug: z
			.string()
			.trim()
			.max(200)
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
	})
	.strict();
const archiveSeoSchema = z.object({ description: z.string().trim().max(320), title: z.string().trim().max(255) }).strict();
const tagSchema = z.object({ name: z.string().trim().min(1).max(120) }).strict();

function resolveContentType(value) {
	return getServerPostType(value)?.manifest.id ?? null;
}

function canEditAll(req) {
	return req.auth.permissions.some((permission) => ['posts.edit_all', 'posts.review_all'].includes(permission));
}
function canView(req) {
	return canEditAll(req) || req.auth.permissions.includes('posts.edit_own');
}

export default function createAdminContentTypeController(repository) {
	async function get(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		if (!type) return res.status(404).json({ status: false, message: 'Content type not found' });
		if (!canView(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		try {
			const result = await repository.get(type, { ownerUserId: canEditAll(req) ? null : req.auth.user.id });
			return result ? res.json({ status: true, data: result }) : res.status(404).json({ status: false, message: 'Content type not found' });
		} catch (error) {
			return next(error);
		}
	}

	async function createCategory(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		const input = categorySchema.safeParse(req.body);
		if (!type) return res.status(404).json({ status: false, message: 'Content type not found' });
		if (!canEditAll(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		if (!input.success) {
			return res.status(400).json({ status: false, message: 'Invalid category', errors: input.error.flatten().fieldErrors });
		}
		try {
			return res.status(201).json({ status: true, data: await repository.createCategory(type, input.data) });
		} catch (error) {
			if (error.code === 'ER_DUP_ENTRY') {
				return res.status(409).json({ status: false, message: 'That category name or slug is already in use' });
			}
			return next(error);
		}
	}

	async function updateArchiveSeo(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		const input = archiveSeoSchema.safeParse(req.body);
		if (!type) return res.status(404).json({ status: false, message: 'Content type not found' });
		if (!canEditAll(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		if (!input.success) {
			return res.status(400).json({ status: false, message: 'Invalid archive SEO', errors: input.error.flatten().fieldErrors });
		}
		try {
			return (await repository.updateArchiveSeo(type, input.data))
				? res.json({ status: true, data: input.data })
				: res.status(404).json({ status: false, message: 'Content type not found' });
		} catch (error) {
			return next(error);
		}
	}

	async function createTag(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		const input = tagSchema.safeParse(req.body);
		if (!type) return res.status(404).json({ status: false, message: 'Content type not found' });
		if (!canEditAll(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		if (!input.success) return res.status(400).json({ status: false, message: 'Invalid tag', errors: input.error.flatten().fieldErrors });
		try {
			return res.status(201).json({ status: true, data: await repository.createTag(type, input.data) });
		} catch (error) {
			if (error.code === 'ER_DUP_ENTRY') {
				return res.status(409).json({ status: false, message: 'That tag already exists for this content type' });
			}
			return next(error);
		}
	}

	async function updateTaxonomy(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		const categories = req.params.taxonomy === 'categories';
		const input = (categories ? categorySchema : tagSchema).safeParse(req.body);
		if (!type || !['categories', 'tags'].includes(req.params.taxonomy)) {
			return res.status(404).json({ status: false, message: 'Taxonomy not found' });
		}
		if (!canEditAll(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		if (!input.success) {
			return res.status(400).json({ status: false, message: 'Invalid taxonomy data', errors: input.error.flatten().fieldErrors });
		}
		try {
			const result = await (categories
				? repository.updateCategory(type, Number(req.params.id), input.data)
				: repository.updateTag(type, Number(req.params.id), input.data));
			return result ? res.json({ status: true, data: result }) : res.status(404).json({ status: false, message: 'Taxonomy not found' });
		} catch (error) {
			if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ status: false, message: 'That name or slug is already in use' });
			return next(error);
		}
	}

	async function deleteTaxonomy(req, res, next) {
		const type = resolveContentType(req.params.contentType);
		if (!type || !['categories', 'tags'].includes(req.params.taxonomy)) {
			return res.status(404).json({ status: false, message: 'Taxonomy not found' });
		}
		if (!canEditAll(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
		try {
			const deleted = await repository.deleteTaxonomy(type, req.params.taxonomy, Number(req.params.id));
			return deleted ? res.status(204).end() : res.status(404).json({ status: false, message: 'Taxonomy not found' });
		} catch (error) {
			if (error.code === 'ER_ROW_IS_REFERENCED_2') {
				return res.status(409).json({ status: false, message: 'Remove this taxonomy from its posts before deleting it' });
			}
			return next(error);
		}
	}

	return { createCategory, createTag, deleteTaxonomy, get, updateArchiveSeo, updateTaxonomy };
}
