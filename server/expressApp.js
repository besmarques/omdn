import express from 'express';

import createFrontendHandlers from '#server/frontend/createFrontendHandlers';
import createFrameworkRequestContext from '#server/framework/createFrameworkRequestContext';
import {
	apiErrorHandler,
	requestContext,
} from '#server/middleware/apiErrorMiddleware';
import { requireCsrfProtection } from '#server/middleware/csrfMiddleware';
import createSecurityHeaders from '#server/middleware/securityHeaders';

import createAccountModule from '#server/modules/account/accountModule';
import createAdminModule from '#server/modules/admin/adminModule';
import createAuthModule from '#server/modules/auth/authModule';
import createContentModule from '#server/modules/content/contentModule';
import createLocalMediaStorage from '#server/modules/media/localMediaStorage';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createPublicMediaController from '#server/modules/media/publicMediaController';

import createNotificationModule from '#server/modules/notifications/notificationModule';

import createApiRoutes from '#server/routes/apiRoutes';

export default function createApp(
	db,
	config,
	services,
	{ frontend: providedFrontend } = {},
) {
	const app = express();

	const {
		authenticated,
		authEventService,
		createRateLimitStore,
		mail,
		resolvePrincipal,
		session,
	} = services;

	const frontend =
		providedFrontend ??
		createFrontendHandlers(config, {
			getLoadContext: createFrameworkRequestContext({
				services: services.framework,
			}),
		});

	if (config.appEnvironment === 'production') {
		app.set('trust proxy', 1);
	}

	app.use(requestContext);

	app.use(
		createSecurityHeaders({
			production:
				config.appEnvironment === 'production',
		}),
	);

	if (frontend.assets) {
		app.use('/assets', frontend.assets);
	}

	if (frontend.publicFiles) {
		app.use(frontend.publicFiles);
	}

	app.locals.applicationServices = services;

	app.get(
		'/media/:uuid/:variant',
		createPublicMediaController(
			createMediaRepository(db),
			createLocalMediaStorage(
				config.mediaStoragePath ?? 'storage/media',
			),
		),
	);

	app.use('/api', express.json());
	app.use('/api', session.middleware);
	app.use('/api', requireCsrfProtection);

	app.use('/api/notifications', createNotificationModule(services.notifications));

	app.use(
		'/api/auth',
		createAuthModule(
			db,
			createRateLimitStore,
			authEventService,
			config,
			mail,
		),
	);

	app.use(
		'/api/admin',
		authenticated,
		createAdminModule(db, config, { jobs: services.jobs }),
	);

	app.use(
		'/api/account',
		authenticated,
		createAccountModule(
			db,
			createRateLimitStore,
			authEventService,
			config,
		),
	);

	app.use(
		'/api',
		createContentModule({
			publicArticles: services.publicArticles,
			publicRecipes: services.publicRecipes,
		}),
	);

	// Generic API routes and API 404 handling
	// must stay last.
	app.use('/api', createApiRoutes(db));

	if (frontend.requestHandler) {
		app.use(
			/^\/(?:admin(?:$|\/.*|\.data$)|account\/security(?:$|\.data$))/u,
			(_req, res, next) => {
				res.set(
					'Cache-Control',
					'private, no-store',
				);

				return next();
			},
		);

		/*
		 * Requests reaching this point belong to the React frontend.
		 * Assets, public files, media and API requests were handled
		 * above. Resolve the principal for public pages too so an
		 * existing login session survives a browser or tab restart.
		 */
		app.use(session.middleware, resolvePrincipal);

		app.all('/{*splat}', frontend.requestHandler);
	}

	app.use('/api', apiErrorHandler);
	app.use('/media', apiErrorHandler);

	return app;
}
