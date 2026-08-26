export default Object.freeze({
	id: 'leisure',
	adminSegment: 'leisure',
	apiSegment: 'leisure',
	defaultRouteSegment: 'leisure',
	routeSegments: Object.freeze({
		en: 'leisure',
		fr: 'loisirs',
		pt: 'lazer',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add leisure post',
			all: 'All leisure posts',
			categories: 'Leisure categories',
			plural: 'Leisure',
			singular: 'Leisure post',
			tags: 'Leisure tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar conteúdo de lazer',
			all: 'Todo o conteúdo de lazer',
			categories: 'Categorias de lazer',
			plural: 'Lazer',
			singular: 'Conteúdo de lazer',
			tags: 'Etiquetas de lazer',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Leisure',
		fr: 'Loisirs',
		pt: 'Lazer',
	}),
	archiveDefaults: Object.freeze({
		description: 'Filmes, séries, música e outras sugestões de lazer para o Natal.',
		title: 'Lazer de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 200, openGraphType: 'article' }),
	presentation: Object.freeze({ templateKey: 'leisure' }),
});
