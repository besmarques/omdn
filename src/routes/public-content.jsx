import { createElement } from 'react';
import { data, redirect } from 'react-router';

import { getPublicPostType } from '#post-types/publicRegistry.js';
import { resolvePostTypeTemplate } from '#content/templates/templateResolver.js';
import ContentLanguageSwitcher from '#content/languages/ContentLanguageSwitcher';
import { applicationServicesContext } from '#framework/contexts';
import {
	contentTypeRouteDefaults,
	localizedContentTypePath,
} from '#shared/contentLanguages.js';
import { getPostTypeManifest } from '#shared/postTypes.js';

import PageRenderer from '../presentation/PageRenderer';
import HomeRoute, { meta as homeMeta } from './home.shared';
import NotFoundRoute from './not-found';

function pathnameSegments(url) {
	return url.pathname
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
			if (getPostTypeManifest(contentType) && segment === routeSegment) return contentType;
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

function parseArchivePage(url, label) {
	const values = url.searchParams.getAll('page');
	if (values.length === 0) return 1;
	if (values.length !== 1 || !/^[1-9][0-9]*$/u.test(values[0])) {
		throw data(`${label} archive page not found`, { status: 404 });
	}
	const page = Number(values[0]);
	if (!Number.isSafeInteger(page)) throw data(`${label} archive page not found`, { status: 404 });
	return page;
}

function archivePath(page, language, contentType) {
	const base = localizedContentTypePath(language, contentType);
	return page === 1 ? base : `${base}?page=${page}`;
}

async function loadArchive({ context, contentType, language, url }) {
	const services = context.get(applicationServicesContext);
	const definition = getPublicPostType(contentType);
	const service = services.publicContent.get(contentType);
	if (!definition || !service) return null;

	const label = definition.manifest.labels?.en?.singular ?? contentType;
	const page = parseArchivePage(url, label);
	if (page === 1 && url.searchParams.has('page')) {
		throw redirect(archivePath(1, language, contentType), 301);
	}

	const [archive, archiveSeo] = await Promise.all([
		service.listArchivePage(page, { locale: language.locale }),
		services.contentTypeSettings?.getArchiveSeo ? services.contentTypeSettings.getArchiveSeo(contentType) : null,
	]);
	if (!archive) throw data(`${label} archive page not found`, { status: 404 });

	const fallbackSeo = definition.manifest.archiveDefaults ?? {};
	return {
		...archive,
		archiveSeo: {
			description: archiveSeo?.description || fallbackSeo.description || '',
			title: archiveSeo?.title || fallbackSeo.title || null,
		},
		canonicalUrl: new URL(archivePath(page, language, contentType), services.publicBaseUrl).href,
		language,
		nextUrl:
			page < archive.totalPages
				? new URL(archivePath(page + 1, language, contentType), services.publicBaseUrl).href
				: null,
		previousUrl:
			page > 1
				? new URL(archivePath(page - 1, language, contentType), services.publicBaseUrl).href
				: null,
	};
}

async function loadDetail({ context, contentType, language, slug }) {
	const services = context.get(applicationServicesContext);
	const definition = getPublicPostType(contentType);
	const service = services.publicContent.get(contentType);
	if (!definition || !service) return null;

	const result = await service.getBySlug(slug, { locale: language.locale });
	if (!result) throw data(`${definition.manifest.labels?.en?.singular ?? 'Post'} not found`, { status: 404 });
	const canonicalPath = localizedContentTypePath(language, contentType, result.canonicalSlug);
	if (result.redirect) throw redirect(canonicalPath, 301);

	const alternates = (result.translations ?? []).map((translation) => {
		const configured = language.languages.find(({ locale }) => locale === translation.locale);
		return {
			href: new URL(
				localizedContentTypePath(language, contentType, translation.slug, translation.locale),
				services.publicBaseUrl,
			).href,
			label: configured?.label,
			locale: translation.locale,
			nativeName: configured?.nativeName,
		};
	});
	const defaultAlternate = alternates.find(({ locale }) => locale === language.defaultLocale);

	return {
		alternates,
		canonicalUrl: new URL(canonicalPath, services.publicBaseUrl).href,
		defaultAlternate: defaultAlternate?.href ?? null,
		language,
		post: result.post,
	};
}

export async function loader({ context, request, url }) {
	const applicationUrl = url ?? new URL(request.url);
	const segments = pathnameSegments(applicationUrl);
	if (segments.some((segment) => segment === null)) return notFound();

	const services = context.get(applicationServicesContext);
	const config = await services.contentLanguages.getPublicConfig();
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
			routeData: {
				language: { ...language, prefixed: true, redirectToDefault: false },
			},
		};
	}

	if (remaining.length > 2) return notFound();
	const currentLanguage = configuredLanguage(config, locale);
	if (!currentLanguage) return notFound();

	const requestedCollection = remaining[0];
	let contentType = Object.entries(currentLanguage.routes ?? {}).find(
		([candidate, routeSegment]) => getPostTypeManifest(candidate) && routeSegment === requestedCollection,
	)?.[0];

	if (!contentType) {
		contentType = contentTypeForSegment(config, requestedCollection, {
			allowForeignRoutes: Boolean(explicitLocale),
		});
	}
	if (!contentType || !getPublicPostType(contentType)) return notFound();

	const expectedCollection = currentLanguage.routes?.[contentType] ?? getPostTypeManifest(contentType)?.defaultRouteSegment;
	if (!expectedCollection) return notFound();

	const slug = remaining[1] ?? null;
	const search = slug ? '' : applicationUrl.search;
	const canonicalPath = canonicalRequestPath(language, contentType, slug, search);

	if (locale === config.defaultLocale && explicitLocale) throw redirect(canonicalPath, 301);
	if (requestedCollection !== expectedCollection) throw redirect(canonicalPath, 301);

	const routeData = slug
		? await loadDetail({ context, contentType, language, slug })
		: await loadArchive({ context, contentType, language, url: applicationUrl });
	if (!routeData) return notFound();

	return {
		contentType,
		kind: slug ? 'detail' : 'archive',
		routeData,
	};
}

export function headers({ loaderData }) {
	if (loaderData?.kind === 'archive' || loaderData?.kind === 'detail') {
		return { 'Cache-Control': 'public, max-age=0, must-revalidate' };
	}
	return undefined;
}

export function meta({ loaderData }) {
	if (!loaderData) return [{ title: 'Page not found' }];
	if (loaderData.kind === 'home') return homeMeta({ loaderData: loaderData.routeData });
	if (loaderData.kind === 'not-found') return [{ title: 'Page not found' }];

	const definition = getPublicPostType(loaderData.contentType);
	if (!definition) return [{ title: 'Page not found' }];

	if (loaderData.kind === 'archive') {
		const archive = loaderData.routeData;
		const baseTitle = archive.archiveSeo.title || definition.manifest.archiveDefaults?.title || definition.manifest.labels?.en?.plural;
		const title = archive.page === 1 ? baseTitle : `${definition.manifest.labels?.en?.plural} — Page ${archive.page}`;
		const description = archive.archiveSeo.description || definition.manifest.archiveDefaults?.description || '';
		return [
			{ title },
			{ name: 'description', content: description },
			{ tagName: 'link', rel: 'canonical', href: archive.canonicalUrl },
			...(archive.previousUrl ? [{ tagName: 'link', rel: 'prev', href: archive.previousUrl }] : []),
			...(archive.nextUrl ? [{ tagName: 'link', rel: 'next', href: archive.nextUrl }] : []),
			{ property: 'og:type', content: 'website' },
			{ property: 'og:title', content: title },
			{ property: 'og:description', content: description },
			{ property: 'og:url', content: archive.canonicalUrl },
		];
	}

	const detail = loaderData.routeData;
	const post = detail.post;
	const title = post.seo.title || `${post.title} | O Melhor do Natal`;
	const description = post.seo.description || post.description;
	const images = [post.media.featured, ...post.media.gallery]
		.filter(Boolean)
		.map((image) => new URL(image.variants.at(-1).url, detail.canonicalUrl).href);
	const structuredData = definition.public.structuredData?.(post.source, {
		author: post.author.displayName,
		datePublished: post.publishedAt,
		images,
		url: detail.canonicalUrl,
	});

	return [
		{ title },
		{ name: 'description', content: description },
		{ tagName: 'link', rel: 'canonical', href: detail.canonicalUrl },
		...detail.alternates.map(({ href, locale }) => ({ tagName: 'link', rel: 'alternate', hrefLang: locale, href })),
		...(detail.defaultAlternate
			? [{ tagName: 'link', rel: 'alternate', hrefLang: 'x-default', href: detail.defaultAlternate }]
			: []),
		{ property: 'og:type', content: definition.manifest.seo?.openGraphType ?? 'article' },
		{ property: 'og:title', content: title },
		{ property: 'og:description', content: description },
		{ property: 'og:url', content: detail.canonicalUrl },
		...(images[0] ? [{ property: 'og:image', content: images[0] }] : []),
		...(structuredData ? [{ 'script:ld+json': structuredData }] : []),
	];
}

function ArchiveRoute({ contentType, loaderData }) {
	const definition = getPublicPostType(contentType);
	const Archive = resolvePostTypeTemplate(contentType, 'archive');
	const Card = resolvePostTypeTemplate(contentType, 'card');
	const manifest = definition.manifest;
	const language = loaderData.language;
	const buildArchivePath = (page) => archivePath(page, language, contentType);
	const postPath = (post) => localizedContentTypePath(language, contentType, post.slug);

	return createElement(Archive, {
		archive: loaderData,
		archivePath: buildArchivePath,
		Card,
		manifest,
		postPath,
	});
}

function DetailRoute({ contentType, loaderData }) {
	const post = loaderData.post;
	return (
		<>
			<ContentLanguageSwitcher currentLocale={loaderData.language.locale} items={loaderData.alternates} />
			<PageRenderer
				page={{
					content: post.source,
					media: post.media,
					postType: contentType,
					presentation: {
						footer: { type: post.presentation.footer },
						header: { type: post.presentation.header },
						layout: post.presentation.layout,
						sidebar: post.presentation.regions.sidebar ?? [],
						template: post.presentation.template,
					},
					structuredData: false,
				}}
			/>
		</>
	);
}

export default function PublicContentRoute({ loaderData }) {
	if (loaderData.kind === 'home') return <HomeRoute loaderData={loaderData.routeData} />;
	if (loaderData.kind === 'not-found') return <NotFoundRoute />;
	if (loaderData.kind === 'archive') return <ArchiveRoute contentType={loaderData.contentType} loaderData={loaderData.routeData} />;
	if (loaderData.kind === 'detail') return <DetailRoute contentType={loaderData.contentType} loaderData={loaderData.routeData} />;
	return <NotFoundRoute />;
}
