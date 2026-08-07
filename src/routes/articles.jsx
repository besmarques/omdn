import { data, Link, redirect } from 'react-router';
import { applicationServicesContext } from '#framework/contexts';
import { localizedContentTypePath } from '#shared/contentLanguages.js';
import { resolvePublicLanguage } from '../content/languages/resolvePublicLanguage.server';
import { useArticleArchive } from '../content/articles/queries/articleQueries';

const fallbackDescription = 'Artigos para inspirar e preparar um Natal especial.';
function path(page, language) {
	const base = localizedContentTypePath(language, 'article');
	return page === 1 ? base : `${base}?page=${page}`;
}
function parsePage(request) {
	const values = new URL(request.url).searchParams.getAll('page');
	if (values.length === 0) return 1;
	if (values.length !== 1 || !/^[1-9][0-9]*$/u.test(values[0])) throw data('Article archive page not found', { status: 404 });
	return Number(values[0]);
}
export async function loader({ context, params, request }) {
	const page = parsePage(request);
	const language = await resolvePublicLanguage({ context, locale: params.locale, unprefixedPath: '/' });
	if (page === 1 && new URL(request.url).searchParams.has('page')) throw redirect(path(1, language), 301);
	const { contentTypeSettings, publicArticles, publicBaseUrl } = context.get(applicationServicesContext);
	const [archive, archiveSeo] = await Promise.all([
		publicArticles.listArchivePage(page, { locale: language.locale }),
		contentTypeSettings?.getArchiveSeo ? contentTypeSettings.getArchiveSeo('article') : null,
	]);
	if (!archive) throw data('Article archive page not found', { status: 404 });
	return {
		...archive,
		archiveSeo: archiveSeo ?? { description: fallbackDescription, title: null },
		canonicalUrl: new URL(path(page, language), publicBaseUrl).href,
		language,
		nextUrl: page < archive.totalPages ? new URL(path(page + 1, language), publicBaseUrl).href : null,
		previousUrl: page > 1 ? new URL(path(page - 1, language), publicBaseUrl).href : null,
	};
}
export function headers() {
	return { 'Cache-Control': 'public, max-age=0, must-revalidate' };
}
export function meta({ loaderData }) {
	if (!loaderData) return [{ title: 'Articles not found | O Melhor do Natal' }];
	const title =
		loaderData.page === 1
			? loaderData.archiveSeo.title || 'Artigos de Natal | O Melhor do Natal'
			: `Artigos de Natal — Página ${loaderData.page}`;
	const description = loaderData.archiveSeo.description || fallbackDescription;
	return [
		{ title },
		{ name: 'description', content: description },
		{ tagName: 'link', rel: 'canonical', href: loaderData.canonicalUrl },
		...(loaderData.previousUrl ? [{ tagName: 'link', rel: 'prev', href: loaderData.previousUrl }] : []),
		...(loaderData.nextUrl ? [{ tagName: 'link', rel: 'next', href: loaderData.nextUrl }] : []),
		{ property: 'og:type', content: 'website' },
		{ property: 'og:title', content: title },
		{ property: 'og:description', content: description },
		{ property: 'og:url', content: loaderData.canonicalUrl },
	];
}
export default function ArticlesRoute({ loaderData }) {
	const { data: archive } = useArticleArchive(loaderData.language, loaderData.page, loaderData);
	return (
		<main className="mx-auto max-w-5xl p-6">
			<header className="mb-8">
				<h1 className="text-4xl font-bold">Artigos de Natal</h1>
				<p>{archive.archiveSeo?.description || fallbackDescription}</p>
			</header>
			{archive.items.length === 0 ? (
				<p>Ainda não existem artigos publicados.</p>
			) : (
				<ul className="grid gap-6 md:grid-cols-2">
					{archive.items.map((article) => (
						<li key={article.id}>
							<article>
								<h2 className="text-2xl font-semibold">
									<Link to={localizedContentTypePath(loaderData.language, 'article', article.slug)}>{article.title}</Link>
								</h2>
								<p>{article.excerpt || article.description}</p>
								<p>Por {article.author.displayName}</p>
							</article>
						</li>
					))}
				</ul>
			)}
			{archive.totalPages > 1 && (
				<nav aria-label="Paginação dos artigos" className="mt-10 flex gap-4">
					{archive.page > 1 && (
						<Link rel="prev" to={path(archive.page - 1, loaderData.language)}>
							Anterior
						</Link>
					)}
					{archive.page < archive.totalPages && (
						<Link rel="next" to={path(archive.page + 1, loaderData.language)}>
							Seguinte
						</Link>
					)}
				</nav>
			)}
		</main>
	);
}
