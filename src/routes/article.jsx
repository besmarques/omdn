import { data, redirect } from 'react-router';
import { applicationServicesContext } from '#framework/contexts';
import { localizedContentTypePath } from '#shared/contentLanguages.js';
import { resolvePublicLanguage } from '../content/languages/resolvePublicLanguage.server';
import { useArticle } from '../content/articles/queries/articleQueries';
import ContentLanguageSwitcher from '../content/languages/ContentLanguageSwitcher';
import { createPostStructuredData } from '../content/structuredData/structuredDataRegistry';
import PageRenderer from '../presentation/PageRenderer';

export async function loader({ context, params }) {
	const language = await resolvePublicLanguage({
		context,
		locale: params.locale,
		unprefixedPath: '/',
	});
	const { publicArticles, publicBaseUrl } = context.get(applicationServicesContext);
	const result = await publicArticles.getBySlug(params.slug, { locale: language.locale });
	if (!result) throw data('Article not found', { status: 404 });
	const canonicalPath = localizedContentTypePath(language, 'article', result.canonicalSlug);
	if (result.redirect) throw redirect(canonicalPath, 301);
	const alternates = (result.translations ?? []).map((translation) => {
		const configuredLanguage = language.languages.find(({ locale }) => locale === translation.locale);
		return {
			href: new URL(localizedContentTypePath(language, 'article', translation.slug, translation.locale), publicBaseUrl).href,
			label: configuredLanguage?.label,
			locale: translation.locale,
			nativeName: configuredLanguage?.nativeName,
		};
	});
	const defaultAlternate = alternates.find(({ locale }) => locale === language.defaultLocale);
	return {
		alternates,
		article: result.article,
		canonicalUrl: new URL(canonicalPath, publicBaseUrl).href,
		defaultAlternate: defaultAlternate?.href ?? null,
		language,
	};
}
export function headers() {
	return { 'Cache-Control': 'public, max-age=0, must-revalidate' };
}
export function meta({ loaderData }) {
	if (!loaderData) return [{ title: 'Article not found | O Melhor do Natal' }];
	const { article, canonicalUrl } = loaderData;
	const title = article.seo.title || `${article.title} | O Melhor do Natal`;
	const description = article.seo.description || article.description;
	const images = [article.media.featured, ...article.media.gallery]
		.filter(Boolean)
		.map((image) => new URL(image.variants.at(-1).url, canonicalUrl).href);
	return [
		{ title },
		{ name: 'description', content: description },
		{ tagName: 'link', rel: 'canonical', href: canonicalUrl },
		...loaderData.alternates.map(({ href, locale }) => ({ tagName: 'link', rel: 'alternate', hrefLang: locale, href })),
		...(loaderData.defaultAlternate
			? [{ tagName: 'link', rel: 'alternate', hrefLang: 'x-default', href: loaderData.defaultAlternate }]
			: []),
		{ property: 'og:type', content: 'article' },
		{ property: 'og:title', content: title },
		{ property: 'og:description', content: description },
		{ property: 'og:url', content: canonicalUrl },
		...(images[0] ? [{ property: 'og:image', content: images[0] }] : []),
		{
			'script:ld+json': createPostStructuredData(article.contentType, article.source, {
				author: article.author.displayName,
				datePublished: article.publishedAt,
				url: canonicalUrl,
				images,
			}),
		},
	];
}
export default function ArticleRoute({ loaderData }) {
	const { data: article } = useArticle(loaderData.language, loaderData.article.slug, loaderData.article);
	return (
		<>
			<ContentLanguageSwitcher currentLocale={loaderData.language.locale} items={loaderData.alternates} />
			<PageRenderer
				page={{
					content: article.source,
					media: article.media,
					presentation: {
						footer: { type: article.presentation.footer },
						header: { type: article.presentation.header },
						layout: article.presentation.layout,
						sidebar: article.presentation.regions.sidebar ?? [],
						template: article.presentation.template,
					},
					structuredData: false,
				}}
			/>
		</>
	);
}
