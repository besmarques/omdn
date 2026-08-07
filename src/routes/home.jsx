import HomePage from '@/pages/HomePage';
import { resolvePublicLanguage } from '../content/languages/resolvePublicLanguage.server';

export async function loader({ context, params }) {
	const language = await resolvePublicLanguage({ context, locale: params.locale, unprefixedPath: '/' });
	return { language };
}

export function meta() {
	return [
		{ title: 'O Melhor do Natal' },
		{
			name: 'description',
			content: 'O Melhor do Natal reúne conteúdo e inspiração para celebrar o Natal.',
		},
	];
}

export default function HomeRoute({ loaderData }) {
	return <HomePage language={loaderData.language} />;
}
