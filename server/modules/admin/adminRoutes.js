import express from 'express';
import multer from 'multer';

import requirePermission from '#server/modules/auth/shared/middleware/requirePermission';

export default function createAdminRoutes({
	adminAccessController,
	contentLanguageController,
	contentTypeController,
	editPostController,
	mediaController,
	postLifecycleController,
	postTypeControllers,
	testAdminAccessController,
}) {
	const router = express.Router();
	const enabledContentTypes = new Set(postTypeControllers.map(({ manifest }) => manifest.id));

	function requireEnabledPostType(req, res, next) {
		return enabledContentTypes.has(req.params.contentType)
			? next()
			: res.status(404).json({ status: false, message: 'Content type not found' });
	}

	const upload = multer({
		storage: multer.memoryStorage(),
		limits: {
			fileSize: 50 * 1024 * 1024,
			files: 1,
		},
	});

	router.get('/test', requirePermission('users.manage'), testAdminAccessController);
	router.get('/users', requirePermission('users.manage'), adminAccessController.listUsers);
	router.post('/users', requirePermission('users.manage'), adminAccessController.createUser);
	router.put('/users/:id', requirePermission('users.manage'), adminAccessController.updateUser);
	router.get('/roles', requirePermission('roles.manage'), adminAccessController.listRoles);
	router.post('/roles', requirePermission('roles.manage'), adminAccessController.createRole);
	router.put('/roles/:id', requirePermission('roles.manage'), adminAccessController.updateRole);

	router.get('/languages', requirePermission('settings.manage'), contentLanguageController.get);
	router.put('/languages', requirePermission('settings.manage'), contentLanguageController.update);

	for (const { controller, manifest } of postTypeControllers) {
		router.post(`/${manifest.apiSegment}`, requirePermission('posts.create'), controller);
	}

	router.get('/media', mediaController.list);
	router.post('/media', upload.single('image'), mediaController.upload);
	router.post('/media/bulk-delete', mediaController.bulkDelete);
	router.get('/media/settings', mediaController.settings);
	router.put('/media/settings', mediaController.updateSettings);
	router.put('/media/:id/image', upload.single('image'), mediaController.replaceImage);
	router.put('/media/:id', mediaController.updateMetadata);
	router.delete('/media/:id', mediaController.deleteOne);
	router.get('/media/:id/files/:variant', mediaController.file);

	router.use('/content-types/:contentType', requireEnabledPostType);
	router.get('/content-types/:contentType', contentTypeController.get);
	router.post('/content-types/:contentType/categories', contentTypeController.createCategory);
	router.post('/content-types/:contentType/tags', contentTypeController.createTag);
	router.get('/content-types/:contentType/posts/:id', editPostController.get);
	router.put('/content-types/:contentType/posts/:id', editPostController.update);
	router.post(
		'/content-types/:contentType/posts/:id/translations',
		requirePermission('posts.create'),
		editPostController.createTranslation,
	);
	router.post('/content-types/:contentType/posts/:id/actions/:action', postLifecycleController);
	router.put('/content-types/:contentType/:taxonomy/:id', contentTypeController.updateTaxonomy);
	router.delete('/content-types/:contentType/:taxonomy/:id', contentTypeController.deleteTaxonomy);
	router.patch('/content-types/:contentType/archive-seo', contentTypeController.updateArchiveSeo);

	return router;
}
