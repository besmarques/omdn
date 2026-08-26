import { Link } from 'react-router';

export default function DefaultPostCard({ post, to }) {
	return (
		<article>
			<h2 className="text-2xl font-semibold">
				<Link to={to}>{post.title}</Link>
			</h2>
			{(post.excerpt || post.description) && <p>{post.excerpt || post.description}</p>}
			{post.author?.displayName && <p className="text-sm text-muted-foreground">{post.author.displayName}</p>}
		</article>
	);
}
