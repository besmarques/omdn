export default Object.freeze({
	id: 'travel',
	adminSegment: 'travel',
	apiSegment: 'travel',
	defaultRouteSegment: 'travel',
	routeSegments: Object.freeze({
		en: 'travel',
		fr: 'voyages',
		pt: 'viagens',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add travel post',
			all: 'All travel posts',
			categories: 'Travel categories',
			plural: 'Travel',
			singular: 'Travel post',
			tags: 'Travel tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar viagem',
			all: 'Todas as viagens',
			categories: 'Categorias de viagens',
			plural: 'Viagens',
			singular: 'Viagem',
			tags: 'Etiquetas de viagens',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Travel',
		fr: 'Voyages',
		pt: 'Viagens',
	}),
	archiveDefaults: Object.freeze({
		description: 'Destinos, escapadinhas e viagens para viver o Natal em Portugal e no mundo.',
		title: 'Viagens de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 300, openGraphType: 'article' }),
	presentation: Object.freeze({ templateKey: 'travel' }),
});
