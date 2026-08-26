export default Object.freeze({
	id: 'event',
	adminSegment: 'events',
	apiSegment: 'events',
	defaultRouteSegment: 'events',
	routeSegments: Object.freeze({
		en: 'events',
		fr: 'evenements',
		pt: 'eventos',
	}),
	labels: Object.freeze({
		en: Object.freeze({
			add: 'Add event',
			all: 'All events',
			categories: 'Event categories',
			plural: 'Events',
			singular: 'Event',
			tags: 'Event tags',
		}),
		pt: Object.freeze({
			add: 'Adicionar evento',
			all: 'Todos os eventos',
			categories: 'Categorias de eventos',
			plural: 'Eventos',
			singular: 'Evento',
			tags: 'Etiquetas de eventos',
		}),
	}),
	publicNavigationLabels: Object.freeze({
		en: 'Events',
		fr: 'Événements',
		pt: 'Eventos',
	}),
	archiveDefaults: Object.freeze({
		description: 'Eventos de Natal, mercados, espetáculos e experiências para celebrar a época.',
		title: 'Eventos de Natal | O Melhor do Natal',
	}),
	seo: Object.freeze({ minimumWords: 150, openGraphType: 'article' }),
	presentation: Object.freeze({ templateKey: 'event' }),
});
