import createContentRoutes from '#server/modules/content/contentRoutes';

export default function createContentModule({ publicContent }) {
	return createContentRoutes({ publicContent });
}
