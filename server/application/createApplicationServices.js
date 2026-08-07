import createMailService from '#server/mail/createMailService';
import createSessionMiddleware from '#server/middleware/sessionMiddleware';
import createDeletedAccountCleanupRepository from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupRepository';
import createDeletedAccountCleanupWorker from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupWorker';
import createAdminAccessRepository from '#server/modules/admin/access/adminAccessRepository';
import createAuthEventOutboxRepository from '#server/modules/auth/shared/events/authEventOutboxRepository';
import createAuthEventOutboxWorker from '#server/modules/auth/shared/events/authEventOutboxWorker';
import createAuthEventRepository from '#server/modules/auth/shared/events/authEventRepository';
import createAuthEventService from '#server/modules/auth/shared/events/authEventService';
import requireAuth from '#server/modules/auth/shared/middleware/requireAuth';
import createMySqlRateLimitStore from '#server/modules/auth/shared/middleware/mySqlRateLimitStore';
import resolvePrincipal from '#server/modules/auth/shared/middleware/resolvePrincipal';
import createContentTypeSettingsRepository from '#server/modules/content/contentTypeSettingsRepository';
import createContentLanguageRepository from '#server/modules/content/languages/contentLanguageRepository';
import createContentLanguageService from '#server/modules/content/languages/contentLanguageService';
import createPublicArticleRepository from '#server/modules/content/articles/publicArticleRepository';
import createPublicArticleService from '#server/modules/content/articles/publicArticleService';
import createPublicationScheduleRepository from '#server/modules/content/publication/publicationScheduleRepository';
import createPublicationScheduleWorker from '#server/modules/content/publication/publicationScheduleWorker';
import createPublicRecipeRepository from '#server/modules/content/recipes/publicRecipeRepository';
import createPublicRecipeService from '#server/modules/content/recipes/publicRecipeService';
import createJobRegistry from '#server/modules/jobs/jobRegistry';
import createJobRepository from '#server/modules/jobs/jobRepository';
import createJobService from '#server/modules/jobs/jobService';
import createJobWorker from '#server/modules/jobs/jobWorker';
import createMediaVariantSyncJob from '#server/modules/jobs/handlers/mediaVariantSyncJob';
import createLocalMediaStorage from '#server/modules/media/localMediaStorage';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createMediaService from '#server/modules/media/mediaService';
import createNotificationRepository from '#server/modules/notifications/notificationRepository';
import createNotificationService from '#server/modules/notifications/notificationService';

export default function createApplicationServices(db, config) {
	const session = createSessionMiddleware(db, config.session);
	const authEventRepository = createAuthEventRepository(db);
	const authEventOutboxRepository = createAuthEventOutboxRepository(db);
	const authEventService = createAuthEventService(authEventOutboxRepository);
	const authEventOutboxWorker = createAuthEventOutboxWorker({
		authEventRepository,
		outboxRepository: authEventOutboxRepository,
	});
	const deletedAccountCleanupRepository = createDeletedAccountCleanupRepository(db);
	const deletedAccountCleanupWorker = createDeletedAccountCleanupWorker({ repository: deletedAccountCleanupRepository });
	const contentLanguages = createContentLanguageService(createContentLanguageRepository(db));
	const mail = createMailService(config);
	const publicRecipes = createPublicRecipeService(createPublicRecipeRepository(db), { languages: contentLanguages });
	const publicArticles = createPublicArticleService(createPublicArticleRepository(db), { languages: contentLanguages });
	const contentTypeSettings = createContentTypeSettingsRepository(db);
	const adminAccessRepository = createAdminAccessRepository(db);
	const mediaRepository = createMediaRepository(db);
	const mediaStorage = createLocalMediaStorage(config?.mediaStoragePath ?? 'storage/media');
	const mediaService = createMediaService(mediaRepository, mediaStorage);
	const notificationRepository = createNotificationRepository(db);
	const notifications = createNotificationService(notificationRepository);
	const jobRepository = createJobRepository(db);
	const jobs = createJobService(jobRepository, notifications);
	const jobRegistry = createJobRegistry({
		'media.variant-sync': createMediaVariantSyncJob(mediaService),
	});
	const backgroundJobWorker = createJobWorker({
		notifications,
		registry: jobRegistry,
		repository: jobRepository,
	});
	const publicationScheduleWorker = createPublicationScheduleWorker({
		repository: createPublicationScheduleRepository(db),
	});

	const framework = Object.freeze({
		adminAccess: Object.freeze({
			listRoles: adminAccessRepository.listRoles,
			listUsers: adminAccessRepository.listUsers,
		}),
		contentTypeSettings,
		contentLanguages,
		media: Object.freeze({ list: mediaRepository.list }),
		publicArticles,
		publicBaseUrl: config.publicBaseUrl,
		publicRecipes,
	});

	return Object.freeze({
		authenticated: requireAuth(db),
		authEventService,
		createRateLimitStore: (namespace) => createMySqlRateLimitStore(db, namespace),
		framework,
		jobs,
		mail,
		notifications,
		publicArticles,
		publicRecipes,
		resolvePrincipal: resolvePrincipal(db),
		session,
		workers: Object.freeze([
			authEventOutboxWorker,
			deletedAccountCleanupWorker,
			publicationScheduleWorker,
			backgroundJobWorker,
		]),
	});
}
