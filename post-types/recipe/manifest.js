export default Object.freeze({
	id: 'recipe',
	adminSegment: 'recipes',
	apiSegment: 'recipes',
	defaultRouteSegment: 'recipes',
	routeSegments: Object.freeze({
		en: 'recipes',
		fr: 'recettes',
		pt: 'receitas',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add recipe',
			all: 'All recipes',
			categories: 'Recipe categories',
			plural: 'Recipes',
			singular: 'Recipe',
			tags: 'Recipe tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar receita',
			all: 'Todas as receitas',
			categories: 'Categorias de receitas',
			plural: 'Receitas',
			singular: 'Receita',
			tags: 'Etiquetas de receitas',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Recipes',
		fr: 'Recettes',
		pt: 'Receitas',
	}),
	archiveDefaults: Object.freeze({
		description: 'Receitas de Natal para preparar, partilhar e celebrar.',
		title: 'Receitas de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 150, openGraphType: 'article' }),
	presentation: Object.freeze({
		templateKey: 'recipe',
	}),
});
