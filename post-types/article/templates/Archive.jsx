import { Link } from 'react-router';

export default function ArticleArchive({ archive, archivePath, Card, postPath }) {
	return (
		<main className="mx-auto max-w-5xl p-6">
			<header className="mb-8">
				<h1 className="text-4xl font-bold">Artigos de Natal</h1>
				<p>{archive.archiveSeo?.description}</p>
			</header>
			{archive.items.length === 0 ? (
				<p>Ainda não existem artigos publicados.</p>
			) : (
				<ul className="grid gap-6 md:grid-cols-2">
					{archive.items.map((post) => (
						<li key={post.id}>
							<Card post={post} to={postPath(post)} />
						</li>
					))}
				</ul>
			)}
			{archive.totalPages > 1 && (
				<nav aria-label="Paginação dos artigos" className="mt-10 flex gap-4">
					{archive.page > 1 && (
						<Link rel="prev" to={archivePath(archive.page - 1)}>
							Anterior
						</Link>
					)}
					{archive.page < archive.totalPages && (
						<Link rel="next" to={archivePath(archive.page + 1)}>
							Seguinte
						</Link>
					)}
				</nav>
			)}
		</main>
	);
}
