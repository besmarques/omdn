function canEdit(req, post) {
	return (
		req.auth.permissions.includes('posts.edit_all') ||
		(req.auth.permissions.includes('posts.edit_own') && post.owner_user_id === req.auth.user.id)
	);
}

export default function createEditPostController(repository, postTypes, { languages = null } = {}) {
	function getPostType(contentType) {
		return postTypes.get(contentType) ?? null;
	}

	async function get(req, res, next) {
		if (!getPostType(req.params.contentType)) return res.status(404).json({ status: false, message: 'Content type not found' });
		try {
			const post = await repository.findById(req.params.contentType, Number(req.params.id));
			if (!post) return res.status(404).json({ status: false, message: 'Post not found' });
			if (!canEdit(req, post)) return res.status(403).json({ status: false, message: 'Forbidden' });
			let languageConfig = null;
			if (languages) {
				const configuredLanguages = await languages.list();
				languageConfig = {
					defaultLocale: configuredLanguages.find((language) => language.default)?.locale ?? null,
					languages: configuredLanguages,
				};
			}
			return res.json({ status: true, data: { ...post, languageConfig } });
		} catch (error) {
			return next(error);
		}
	}

	async function createTranslation(req, res, next) {
		if (!getPostType(req.params.contentType)) return res.status(404).json({ status: false, message: 'Content type not found' });
		try {
			const existing = await repository.findById(req.params.contentType, Number(req.params.id));
			if (!existing) return res.status(404).json({ status: false, message: 'Post not found' });
			if (!canEdit(req, existing)) return res.status(403).json({ status: false, message: 'Forbidden' });
			if (!languages) return res.status(503).json({ status: false, message: 'Content languages are unavailable' });
			const targetLocale = await languages.resolveCreationLocale(req.body?.locale);
			if (targetLocale === existing.locale) {
				return res.status(409).json({ status: false, message: 'That translation already exists' });
			}
			const translation = await repository.createTranslation({
				actor: { displayName: req.auth.user.display_name, id: req.auth.user.id },
				contentType: req.params.contentType,
				sourcePostId: existing.id,
				targetLocale,
			});
			return res.status(201).json({ status: true, data: translation });
		} catch (error) {
			if (error.code === 'TRANSLATION_EXISTS' || error.code === 'ER_DUP_ENTRY') {
				return res.status(409).json({ status: false, message: 'A translation already exists for that language' });
			}
			if (error instanceof TypeError || error instanceof RangeError) {
				return res.status(400).json({ status: false, message: error.message });
			}
			return next(error);
		}
	}

	async function update(req, res, next) {
		const postType = getPostType(req.params.contentType);
		if (!postType) return res.status(404).json({ status: false, message: 'Content type not found' });
		const { expectedLockVersion, ...body } = req.body ?? {};
		delete body.locale;
		const validation = postType.schema.safeParse(body);
		if (!validation.success || !Number.isSafeInteger(expectedLockVersion) || expectedLockVersion < 1) {
			return res.status(400).json({
				status: false,
				message: 'Invalid post data',
				errors: validation.success ? { expectedLockVersion: ['Invalid version'] } : validation.error.flatten().fieldErrors,
			});
		}
		try {
			const existing = await repository.findById(req.params.contentType, Number(req.params.id));
			if (!existing) return res.status(404).json({ status: false, message: 'Post not found' });
			if (!canEdit(req, existing)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const record = await postType.normalize(validation.data, {
				displayName: req.auth.user.display_name,
				id: req.auth.user.id,
			});
			const result = await repository.update({
				...record,
				contentType: req.params.contentType,
				expectedLockVersion,
				id: existing.id,
			});
			return res.json({ status: true, data: result });
		} catch (error) {
			if (error.code === 'EDIT_CONFLICT') return res.status(409).json({ status: false, message: error.message });
			if (error.code === 'ER_DUP_ENTRY') {
				return res.status(409).json({ status: false, message: 'That slug is already in use in this language' });
			}
			if (error instanceof RangeError || error instanceof TypeError) {
				return res.status(400).json({ status: false, message: error.message });
			}
			return next(error);
		}
	}

	return { createTranslation, get, update };
}
