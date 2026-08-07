import { data, redirect } from 'react-router';
import { createPostStructuredData } from '../content/structuredData/structuredDataRegistry';
import { useRecipe } from '../content/recipes/queries/recipeQueries';
import { resolvePublicLanguage } from '../content/languages/resolvePublicLanguage.server';
import ContentLanguageSwitcher from '../content/languages/ContentLanguageSwitcher';
import PageRenderer from '../presentation/PageRenderer';
import { applicationServicesContext } from '#framework/contexts';
import { localizedContentTypePath } from '#shared/contentLanguages.js';

export async function loader({ context, params }) {
	const language = await resolvePublicLanguage({ context, locale: params.locale, unprefixedPath: '/' });
	const { publicBaseUrl, publicRecipes } = context.get(applicationServicesContext);
	const result = await publicRecipes.getBySlug(params.slug, { locale: language.locale });
	if (!result) throw data('Recipe not found', { status: 404 });
	const canonicalPath = localizedContentTypePath(language, 'recipe', result.canonicalSlug);
	if (result.redirect) throw redirect(canonicalPath, 301);
	const alternates = (result.translations ?? []).map((translation) => {
		const configuredLanguage = language.languages.find(({ locale }) => locale === translation.locale);
		return {
			href: new URL(localizedContentTypePath(language, 'recipe', translation.slug, translation.locale), publicBaseUrl).href,
			label: configuredLanguage?.label,
			locale: translation.locale,
			nativeName: configuredLanguage?.nativeName,
		};
	});
	const defaultAlternate = alternates.find(({ locale }) => locale === language.defaultLocale);
	return {
		alternates,
		canonicalUrl: new URL(canonicalPath, publicBaseUrl).href,
		defaultAlternate: defaultAlternate?.href ?? null,
		language,
		recipe: result.recipe,
	};
}
export function headers() {
	return { 'Cache-Control': 'public, max-age=0, must-revalidate' };
}
export function meta({ loaderData }) {
	if (!loaderData) return [{ title: 'Recipe not found | O Melhor do Natal' }];
	const { canonicalUrl: url, recipe } = loaderData;
	const title = recipe.seo.title || `${recipe.title} | O Melhor do Natal`;
	const description = recipe.seo.description || recipe.description;
	const images = [recipe.media.featured, ...recipe.media.gallery]
		.filter(Boolean)
		.map((image) => new URL(image.variants.at(-1).url, url).href);
	return [
		{ title },
		{ name: 'description', content: description },
		{ tagName: 'link', rel: 'canonical', href: url },
		...loaderData.alternates.map(({ href, locale }) => ({ tagName: 'link', rel: 'alternate', hrefLang: locale, href })),
		...(loaderData.defaultAlternate
			? [{ tagName: 'link', rel: 'alternate', hrefLang: 'x-default', href: loaderData.defaultAlternate }]
			: []),
		{ property: 'og:type', content: 'article' },
		{ property: 'og:title', content: title },
		{ property: 'og:description', content: description },
		{ property: 'og:url', content: url },
		...(images[0] ? [{ property: 'og:image', content: images[0] }] : []),
		{
			'script:ld+json': createPostStructuredData('recipe', recipe.source, {
				author: recipe.author.displayName,
				datePublished: recipe.publishedAt,
				images,
				url,
			}),
		},
	];
}
export default function RecipeRoute({ loaderData }) {
	const { data: recipe } = useRecipe(loaderData.language, loaderData.recipe.slug, loaderData.recipe);
	const { presentation, source } = recipe;
	return (
		<>
			<ContentLanguageSwitcher currentLocale={loaderData.language.locale} items={loaderData.alternates} />
			<PageRenderer
				page={{
					content: source,
					media: recipe.media,
					presentation: {
						footer: { type: presentation.footer },
						header: { type: presentation.header },
						layout: presentation.layout,
						sidebar: presentation.regions.sidebar ?? [],
						template: presentation.template,
					},
					structuredData: false,
				}}
			/>
		</>
	);
}
