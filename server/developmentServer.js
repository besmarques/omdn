import process from 'node:process';

import { createRequestHandler } from '@react-router/express';
import { createServer as createViteServer } from 'vite';

import createApplication from '#server/application/createApplication';
import loadServerConfig from '#server/config/serverConfig';
import createFrameworkRequestContext from '#server/framework/createFrameworkRequestContext';
import createGracefulShutdown from '#server/shutdown';

const config = loadServerConfig(process.env);

if (config.appEnvironment !== 'development') {
	throw new Error('The Vite middleware server can run only with APP_ENV=development');
}

process.env.OMDN_COMBINED_DEV = 'true';

const hmrPort = process.env.OMDN_HMR_PORT ? Number(process.env.OMDN_HMR_PORT) : undefined;

if (hmrPort !== undefined && (!Number.isInteger(hmrPort) || hmrPort < 1 || hmrPort > 65_535)) {
	throw new Error('OMDN_HMR_PORT must be a valid port');
}

const vite = await createViteServer({
	appType: 'custom',
	server: {
		...(hmrPort === undefined ? {} : { ws: { port: hmrPort } }),
		middlewareMode: true,
	},
});

await Promise.all(
	['/src/entry.client.jsx', '/src/routes/admin-post-type-new.jsx', '/src/routes/public-content.jsx'].map((url) => vite.warmupRequest(url)),
);

const { app, db, services, workerLifecycle } = createApplication(config, {
	createFrontend: ({ services: frameworkServices }) => ({
		publicFiles: vite.middlewares,
		requestHandler: createRequestHandler({
			build: () => vite.ssrLoadModule('virtual:react-router/server-build'),
			getLoadContext: async (req, res) => {
				const contexts = await vite.ssrLoadModule('/src/framework/contexts.js');

				return createFrameworkRequestContext({
					contexts,
					services: frameworkServices.framework,
				})(req, res);
			},
			mode: config.appEnvironment,
		}),
	}),
});

await services.postTypes.sync();
workerLifecycle.start();

const server = app.listen(config.port, () => {
	console.log(`OMDN development server running on http://127.0.0.1:${config.port}`);
});

const shutdownApplication = createGracefulShutdown({
	server,
	authEventService: services.authEventService,
	workerLifecycle,
	sessionStore: services.session.store,
	db,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.once(signal, () => {
		void vite
			.close()
			.then(() => shutdownApplication(signal))
			.catch((error) => {
				console.error('Graceful development shutdown failed', error);
				process.exitCode = 1;
			});
	});
}
