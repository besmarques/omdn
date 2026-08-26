export default Object.freeze({
	id: 'gift-list',
	adminSegment: 'gift-lists',
	apiSegment: 'gift-lists',
	defaultRouteSegment: 'gift-lists',
	routeSegments: Object.freeze({
		en: 'gift-lists',
		fr: 'listes-de-cadeaux',
		pt: 'listas-de-presentes',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add gift list',
			all: 'All gift lists',
			categories: 'Gift list categories',
			plural: 'Gift lists',
			singular: 'Gift list',
			tags: 'Gift list tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar lista de presentes',
			all: 'Todas as listas de presentes',
			categories: 'Categorias de listas de presentes',
			plural: 'Listas de presentes',
			singular: 'Lista de presentes',
			tags: 'Etiquetas de listas de presentes',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Gift lists',
		fr: 'Listes de cadeaux',
		pt: 'Presentes',
	}),
	archiveDefaults: Object.freeze({
		description: 'Listas e ideias de presentes de Natal para família, amigos e todas as idades.',
		title: 'Listas de Presentes de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 250, openGraphType: 'article' }),
	presentation: Object.freeze({ templateKey: 'gift-list' }),
});
