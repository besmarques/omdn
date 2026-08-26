import createAdminAccessController from '#server/modules/admin/access/adminAccessController';
import createAdminAccessRepository from '#server/modules/admin/access/adminAccessRepository';
import createAdminAccessService from '#server/modules/admin/access/adminAccessService';
import createAdminRoutes from '#server/modules/admin/adminRoutes';
import createAdminContentTypeController from '#server/modules/admin/contentTypes/adminContentTypeController';
import createAdminContentTypeRepository from '#server/modules/admin/contentTypes/adminContentTypeRepository';
import createEditPostController from '#server/modules/admin/posts/editPostController';
import createEditPostRepository from '#server/modules/admin/posts/editPostRepository';
import createPostLifecycleController from '#server/modules/admin/posts/postLifecycleController';
import createPostLifecycleRepository from '#server/modules/admin/posts/postLifecycleRepository';
import createTestAdminAccessController from '#server/modules/admin/testAccess/testAdminAccessController';
import createTestAdminAccessService from '#server/modules/admin/testAccess/testAdminAccessService';
import createContentLanguageController from '#server/modules/content/languages/contentLanguageController';
import createContentLanguageRepository from '#server/modules/content/languages/contentLanguageRepository';
import createContentLanguageService from '#server/modules/content/languages/contentLanguageService';
import createLocalMediaStorage from '#server/modules/media/localMediaStorage';
import createMediaController from '#server/modules/media/mediaController';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createMediaService from '#server/modules/media/mediaService';
import { enabledServerPostTypes } from '#post-types/serverRegistry.js';

export default function createAdminModule(db, config, { jobs = null } = {}) {
	const testAdminAccessService = createTestAdminAccessService();
	const contentLanguages = createContentLanguageService(createContentLanguageRepository(db));
	const contentLanguageController = createContentLanguageController(contentLanguages);
	const testAdminAccessController = createTestAdminAccessController(testAdminAccessService);
	const adminAccessController = createAdminAccessController(createAdminAccessService(createAdminAccessRepository(db)));
	const postTypeControllers = enabledServerPostTypes.map((definition) => ({
		controller: definition.createAdminController(db, { languages: contentLanguages }),
		manifest: definition.manifest,
	}));
	const editPostTypes = new Map(
		enabledServerPostTypes.map((definition) => [
			definition.manifest.id,
			{
				normalize: definition.createEditNormalizer({ languages: contentLanguages }),
				schema: definition.createSchema,
			},
		]),
	);
	const contentTypeController = createAdminContentTypeController(createAdminContentTypeRepository(db));
	const editPostRepository = createEditPostRepository(db);
	const editPostController = createEditPostController(editPostRepository, editPostTypes, { languages: contentLanguages });
	const postLifecycleController = createPostLifecycleController(editPostRepository, createPostLifecycleRepository(db));
	const mediaRepository = createMediaRepository(db);
	const mediaStorage = createLocalMediaStorage(config?.mediaStoragePath ?? 'storage/media');
	const mediaController = createMediaController(mediaRepository, createMediaService(mediaRepository, mediaStorage), mediaStorage, { jobs });

	return createAdminRoutes({
		adminAccessController,
		contentLanguageController,
		contentTypeController,
		editPostController,
		mediaController,
		postLifecycleController,
		postTypeControllers,
		testAdminAccessController,
	});
}
