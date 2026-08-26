import { resolvePublicLanguage } from '../content/languages/resolvePublicLanguage.server';
import HomeRoute, { meta } from './home.shared';

export { meta };

export async function loader({ context, params }) {
	const language = await resolvePublicLanguage({ context, locale: params.locale, unprefixedPath: '/' });
	return { language };
}

export default HomeRoute;
