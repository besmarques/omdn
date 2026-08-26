import { Link } from 'react-router';

import { getPostTypeLabel } from '#shared/postTypes.js';

export default function DefaultPostArchive({ archive, archivePath, Card, manifest, postPath }) {
	const label = getPostTypeLabel(manifest, archive.language?.locale, 'plural');

	return (
		<main className="mx-auto max-w-5xl p-6">
			<header className="mb-8">
				<h1 className="text-4xl font-bold">{label}</h1>
				{archive.archiveSeo?.description && <p>{archive.archiveSeo.description}</p>}
			</header>

			{archive.items.length === 0 ? (
				<p>No published content yet.</p>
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
				<nav aria-label="Pagination" className="mt-10 flex gap-4">
					{archive.page > 1 && (
						<Link rel="prev" to={archivePath(archive.page - 1)}>
							Previous
						</Link>
					)}
					{archive.page < archive.totalPages && (
						<Link rel="next" to={archivePath(archive.page + 1)}>
							Next
						</Link>
					)}
				</nav>
			)}
		</main>
	);
}
