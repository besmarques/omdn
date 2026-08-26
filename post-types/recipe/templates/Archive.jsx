import { Link } from 'react-router';

function paginationItems(currentPage, totalPages) {
	const pages = new Set([1, totalPages]);
	for (let page = currentPage - 2; page <= currentPage + 2; page += 1) {
		if (page >= 1 && page <= totalPages) pages.add(page);
	}
	const ordered = [...pages].sort((left, right) => left - right);
	const items = [];
	for (const page of ordered) {
		if (items.length > 0 && page - items.at(-1) > 1) items.push('ellipsis');
		items.push(page);
	}
	return items;
}

export default function RecipeArchive({ archive, archivePath, Card, postPath }) {
	return (
		<main className="mx-auto max-w-5xl p-6">
			<header className="mb-8">
				<h1 className="text-4xl font-bold">Receitas de Natal</h1>
				<p>{archive.archiveSeo?.description}</p>
			</header>
			{archive.items.length === 0 ? (
				<p>Ainda não existem receitas publicadas.</p>
			) : (
				<ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
					{archive.items.map((post) => (
						<li key={post.id}>
							<Card post={post} to={postPath(post)} />
						</li>
					))}
				</ul>
			)}
			{archive.totalPages > 1 && (
				<nav aria-label="Paginação das receitas" className="mt-10">
					<ul className="flex flex-wrap gap-3">
						{archive.page > 1 && (
							<li>
								<Link rel="prev" to={archivePath(archive.page - 1)}>
									Anterior
								</Link>
							</li>
						)}
						{paginationItems(archive.page, archive.totalPages).map((item, index) =>
							item === 'ellipsis' ? (
								<li aria-hidden="true" key={`ellipsis-${index}`}>
									…
								</li>
							) : (
								<li key={item}>
									<Link aria-current={item === archive.page ? 'page' : undefined} to={archivePath(item)}>
										{item}
									</Link>
								</li>
							),
						)}
						{archive.page < archive.totalPages && (
							<li>
								<Link rel="next" to={archivePath(archive.page + 1)}>
									Seguinte
								</Link>
							</li>
						)}
					</ul>
				</nav>
			)}
		</main>
	);
}
