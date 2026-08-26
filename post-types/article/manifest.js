export default Object.freeze({
	id: 'article',
	adminSegment: 'articles',
	apiSegment: 'articles',
	defaultRouteSegment: 'articles',
	routeSegments: Object.freeze({
		en: 'articles',
		fr: 'articles',
		pt: 'artigos',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add article',
			all: 'All articles',
			categories: 'Article categories',
			plural: 'Articles',
			singular: 'Article',
			tags: 'Article tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar artigo',
			all: 'Todos os artigos',
			categories: 'Categorias de artigos',
			plural: 'Artigos',
			singular: 'Artigo',
			tags: 'Etiquetas de artigos',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Articles',
		fr: 'Articles',
		pt: 'Artigos',
	}),
	archiveDefaults: Object.freeze({
		description: 'Artigos para inspirar e preparar um Natal especial.',
		title: 'Artigos de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 300, openGraphType: 'article' }),
	presentation: Object.freeze({
		templateKey: 'article',
	}),
});
