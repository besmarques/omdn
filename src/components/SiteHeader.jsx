import { Link } from 'react-router';
import {
	localizeContentPath,
	localizedContentTypePath,
} from '#shared/contentLanguages.js';

export default function SiteHeader({ language }) {
	const { defaultLocale, locale } = language;

	return (
		<header className="border-b">
			<nav className="mx-auto flex max-w-5xl gap-4 p-4" aria-label="Primary">
				<Link to={localizeContentPath('/', locale, defaultLocale)}>Home</Link>
				<Link to={localizedContentTypePath(language, 'recipe')}>Receitas</Link>
				<Link to={localizedContentTypePath(language, 'article')}>Artigos</Link>
			</nav>
		</header>
	);
}
