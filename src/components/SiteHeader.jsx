import { Link } from 'react-router';

import { localizeContentPath, localizedContentTypePath } from '#shared/contentLanguages.js';
import { enabledPostTypes, getPostTypeLabel } from '#shared/postTypes.js';

function navigationLabel(postType, locale) {
	return postType.publicNavigationLabels?.[locale] ?? getPostTypeLabel(postType, locale, 'plural');
}

export default function SiteHeader({ language }) {
	const { defaultLocale, locale } = language;

	return (
		<header className="border-b">
			<nav className="mx-auto flex max-w-5xl gap-4 p-4" aria-label="Primary">
				<Link to={localizeContentPath('/', locale, defaultLocale)}>Home</Link>
				{enabledPostTypes.map((postType) => (
					<Link key={postType.id} to={localizedContentTypePath(language, postType.id)}>
						{navigationLabel(postType, locale)}
					</Link>
				))}
			</nav>
		</header>
	);
}
