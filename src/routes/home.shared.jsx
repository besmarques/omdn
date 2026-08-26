import HomePage from '@/pages/HomePage';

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
	return <HomePage language={loaderData?.language} />;
}
