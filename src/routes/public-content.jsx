import { data, redirect } from 'react-router';

import { applicationServicesContext } from '#framework/contexts';
import {
	contentTypeRouteDefaults,
	localizedContentTypePath,
} from '#shared/contentLanguages.js';

import HomeRoute, {
	loader as homeLoader,
	meta as homeMeta,
} from './home';
import ArticlesRoute, {
	headers as articlesHeaders,
	loader as articlesLoader,
	meta as articlesMeta,
} from './articles';
import ArticleRoute, {
	headers as articleHeaders,
	loader as articleLoader,
	meta as articleMeta,
} from './article';
import RecipesRoute, {
	headers as recipesHeaders,
	loader as recipesLoader,
	meta as recipesMeta,
} from './recipes';
import RecipeRoute, {
	headers as recipeHeaders,
	loader as recipeLoader,
	meta as recipeMeta,
} from './recipe';
import NotFoundRoute from './not-found';

const routeModules = Object.freeze({
	'article-archive': {
		Component: ArticlesRoute,
		headers: articlesHeaders,
		loader: articlesLoader,
		meta: articlesMeta,
	},
	'article-detail': {
		Component: ArticleRoute,
		headers: articleHeaders,
		loader: articleLoader,
		meta: articleMeta,
	},
	'recipe-archive': {
		Component: RecipesRoute,
		headers: recipesHeaders,
		loader: recipesLoader,
		meta: recipesMeta,
	},
	'recipe-detail': {
		Component: RecipeRoute,
		headers: recipeHeaders,
		loader: recipeLoader,
		meta: recipeMeta,
	},
});

function pathnameSegments(request) {
	return new URL(request.url).pathname
		.split('/')
		.filter(Boolean)
		.map((segment) => {
			try {
				return decodeURIComponent(segment).toLowerCase();
			} catch {
				return null;
			}
		});
}

function configuredLanguage(config, locale) {
	return config.languages.find((language) => language.locale === locale) ?? null;
}

function contentTypeForSegment(config, segment, { allowForeignRoutes = false } = {}) {
	for (const [contentType, internalSegment] of Object.entries(contentTypeRouteDefaults)) {
		if (segment === internalSegment) return contentType;
	}

	if (!allowForeignRoutes) return null;

	for (const language of config.languages) {
		for (const [contentType, routeSegment] of Object.entries(language.routes ?? {})) {
			if (segment === routeSegment) return contentType;
		}
	}

	return null;
}

function canonicalRequestPath(language, contentType, slug, search = '') {
	return `${localizedContentTypePath(language, contentType, slug)}${search}`;
}

function notFound() {
	return data({ kind: 'not-found', routeData: null }, { status: 404 });
}

export async function loader({ context, request }) {
	const segments = pathnameSegments(request);
	if (segments.some((segment) => segment === null)) return notFound();

	const { contentLanguages } = context.get(applicationServicesContext);
	const config = await contentLanguages.getPublicConfig();
	const firstLanguage = configuredLanguage(config, segments[0]);
	const explicitLocale = firstLanguage?.locale ?? null;
	const locale = explicitLocale ?? config.defaultLocale;
	const language = { ...config, locale };
	const remaining = explicitLocale ? segments.slice(1) : segments;

	if (remaining.length === 0) {
		if (!explicitLocale) return notFound();
		if (locale === config.defaultLocale) throw redirect('/', 301);
		return {
			kind: 'home',
			routeData: await homeLoader({ context, params: { locale }, request }),
		};
	}

	if (remaining.length > 2) return notFound();

	const currentLanguage = configuredLanguage(config, locale);
	if (!currentLanguage) return notFound();

	const requestedCollection = remaining[0];
	let contentType = Object.entries(currentLanguage.routes ?? {})
		.find(([, routeSegment]) => routeSegment === requestedCollection)?.[0] ?? null;

	if (!contentType) {
		contentType = contentTypeForSegment(config, requestedCollection, {
			allowForeignRoutes: Boolean(explicitLocale),
		});
	}

	if (!contentType) return notFound();

	const expectedCollection = currentLanguage.routes?.[contentType];
	if (!expectedCollection) return notFound();

	const slug = remaining[1] ?? null;
	const search = slug ? '' : new URL(request.url).search;
	const canonicalPath = canonicalRequestPath(language, contentType, slug, search);

	if (locale === config.defaultLocale && explicitLocale) {
		throw redirect(canonicalPath, 301);
	}

	if (requestedCollection !== expectedCollection) {
		throw redirect(canonicalPath, 301);
	}

	const kind = `${contentType}-${slug ? 'detail' : 'archive'}`;
	const routeModule = routeModules[kind];
	if (!routeModule) return notFound();

	const routeData = await routeModule.loader({
		context,
		params: {
			locale: explicitLocale && locale !== config.defaultLocale ? locale : undefined,
			slug,
		},
		request,
	});

	return { kind, routeData };
}

export function headers({ loaderData }) {
	const routeModule = routeModules[loaderData?.kind];
	return routeModule?.headers ? routeModule.headers({ loaderData: loaderData.routeData }) : undefined;
}

export function meta({ loaderData }) {
	if (!loaderData) return [{ title: 'Page not found' }];
	if (loaderData.kind === 'home') return homeMeta({ loaderData: loaderData.routeData });
	if (loaderData.kind === 'not-found') return [{ title: 'Page not found' }];
	const routeModule = routeModules[loaderData.kind];
	return routeModule?.meta ? routeModule.meta({ loaderData: loaderData.routeData }) : [{ title: 'Page not found' }];
}

export default function PublicContentRoute({ loaderData }) {
	if (loaderData.kind === 'home') return <HomeRoute loaderData={loaderData.routeData} />;
	if (loaderData.kind === 'not-found') return <NotFoundRoute />;
	const RouteComponent = routeModules[loaderData.kind]?.Component;
	return RouteComponent ? <RouteComponent loaderData={loaderData.routeData} /> : <NotFoundRoute />;
}
